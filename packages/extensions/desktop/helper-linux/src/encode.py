"""One encoder: a GStreamer pipeline that crops, scales and compresses the frames handed to it.

A new region, size or codec gets a new pipeline instead of re-steering the old one. So everything one
pipeline puts out is of one region, its first frame is always a key, and nothing late can be mistaken
for the new view (PROTOCOL.md, "Regions")."""

import collections

from gi.repository import GLib, Gst

from params import crop_pixels
from pipe import listen, take_down
from records import H264, JPEG, now_us, say

# Best picture per bit first. The two `va` ones are the graphics chip's: a fresh Ubuntu has them without
# another package, but whether they work depends on the driver, so a failure moves on to the next.
# {k}: the cap in kbit/s. Keys come only when asked for (key-int-max), as on the Mac.
VIDEO = (
    ("x264enc", "tune=zerolatency speed-preset=veryfast threads=4 aud=false key-int-max=1073741824 vbv-buf-capacity=1000 "
                "option-string=scenecut=0 bitrate={k}", 1),
    ("vah264enc", "rate-control=cbr b-frames=0 ref-frames=1 aud=false key-int-max=1024 bitrate={k}", 1),
    ("vah264lpenc", "rate-control=cbr b-frames=0 ref-frames=1 aud=false key-int-max=1024 bitrate={k}", 1),
    ("openh264enc", "rate-control=bitrate complexity=low gop-size=0 bitrate={k}", 1000),
)
MAX_IN_FLIGHT = 2
bad = set()  # encoders that failed in this process


def video_encoders():
    return [e for e in VIDEO if e[0] not in bad and Gst.ElementFactory.find(e[0])]


def nals(data):
    """(type, start, end) of each NAL unit in an Annex-B access unit, start codes included."""
    marks, i = [], data.find(b"\0\0\1")
    while i >= 0:
        marks.append(i)
        i = data.find(b"\0\0\1", i + 3)
    starts = [m - 1 if m and data[m - 1] == 0 else m for m in marks]
    return [(data[m + 3] & 31, starts[n], starts[n + 1] if n + 1 < len(marks) else len(data))
            for n, m in enumerate(marks) if m + 3 < len(data)]


class Encoder:
    def __init__(self, p, codec, region, src, size, on_output, on_failure):
        """`src` and `size` are (width, height) in and out. `on_output(self, key, pts, data, micros)` and
        `on_failure(self, message)` run on the main thread."""
        self.region, self.size, self.src = region, size, src
        self.kind = JPEG if codec == "jpeg" else H264
        self.on_output, self.on_failure = on_output, on_failure
        self.sent = collections.deque()  # (pts, submitted at), oldest first
        self.headers, self.avc, self.last_key, self.dead, self.made = b"", None, 0, False, None
        left, top, w, h = crop_pixels(src[0], src[1], region[1])
        if self.kind == JPEG:
            self.name, self.unit = "jpegenc", 1
            fmt = "GRAY8" if p.gray else "I420"
            tail = "jpegenc name=enc quality=%d" % p.quality
        else:
            self.name, opts, self.unit = video_encoders()[0]
            fmt = "NV12" if self.name.startswith("va") else "I420"
            tail = "%s name=enc %s ! video/x-h264,stream-format=byte-stream,alignment=au,profile=main" % (
                self.name, opts.format(k=p.kbps * self.unit))
            if self.name == "openh264enc":
                tail = tail.replace("profile=main", "profile=constrained-baseline")
        color = "" if p.gray and self.kind == JPEG else ",colorimetry=bt709"
        self.pipe = Gst.parse_launch(
            "appsrc name=in is-live=true do-timestamp=true format=time block=false "
            "caps=video/x-raw,format=BGRx,width=%d,height=%d,framerate=%d/1,colorimetry=sRGB "
            "! videocrop left=%d top=%d right=%d bottom=%d ! videoconvertscale n-threads=2 "
            "! video/x-raw,format=%s,width=%d,height=%d,pixel-aspect-ratio=1/1%s ! %s "
            "! appsink name=out emit-signals=true sync=false enable-last-sample=false"
            % (src[0], src[1], p.fps, left, top, src[0] - left - w, src[1] - top - h, fmt, size[0], size[1], color, tail))
        self.enc, self.input, self.output = (self.pipe.get_by_name(n) for n in ("enc", "in", "out"))
        listen(self.pipe, self._arrived, self._failed)

    def busy(self):
        return len(self.sent) >= MAX_IN_FLIGHT

    def bitrate(self, kbps):
        if self.kind == H264:
            self.enc.set_property("bitrate", kbps * self.unit)

    def submit(self, buf, key):
        if key and self.kind == H264 and self.last_key:
            s = Gst.Structure.new_from_string("GstForceKeyUnit, all-headers=(boolean)true, count=(uint)0")
            self.enc.get_static_pad("src").send_event(Gst.Event.new_custom(Gst.EventType.CUSTOM_UPSTREAM, s))
        now = now_us()
        self.sent.append((now, now))
        # The same memory under a new header: the frame is kept for a later keyframe on a still screen.
        flags = Gst.BufferCopyFlags.FLAGS | Gst.BufferCopyFlags.META | Gst.BufferCopyFlags.MEMORY
        self.input.emit("push-buffer", buf.copy_region(flags, 0, buf.get_size()))

    def _arrived(self, _sink):
        GLib.idle_add(self._drain, priority=GLib.PRIORITY_HIGH)
        return Gst.FlowReturn.OK

    def _drain(self):
        while not self.dead:
            sample = self.output.emit("try-pull-sample", 0)
            if sample is None:
                break
            buf = sample.get_buffer()
            data = buf.extract_dup(0, buf.get_size())
            pts, at = self.sent.popleft() if self.sent else (now_us(), now_us())
            key = True
            if self.kind == H264:
                units = nals(data)
                kinds = [u[0] for u in units]
                key = 5 in kinds
                if 7 in kinds:
                    self.headers = b"".join(data[a:b] for t, a, b in units if t in (7, 8))
                    sps = next(a for t, a, b in units if t == 7)
                    at_sps = data.index(b"\1", sps) + 2
                    self.avc = "avc1." + data[at_sps:at_sps + 3].hex()
                elif key:
                    data = self.headers + data  # a key is a complete entry point
                if key:
                    self.last_key = now_us()
            self.on_output(self, key, pts, data, now_us() - at)
        return False

    def _failed(self, _bus, msg):
        if self.dead:
            return
        text = msg.parse_error()[0].message
        say("encoder %s: %s" % (self.name, text))
        self.on_failure(self, text)

    def close(self):
        if self.dead:
            return
        self.dead = True
        take_down(self.pipe, self._arrived, self._failed)
