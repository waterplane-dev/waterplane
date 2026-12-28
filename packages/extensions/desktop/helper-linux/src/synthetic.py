"""The test pattern (`--source synthetic`, or a `synthetic` source in a config): a 2560×1600 picture that
moves, never the screen. `idle` stands still 3 s of every 6 s, the way a real still screen sends
nothing."""

import time

from gi.repository import GLib, Gst

SIZE = (2560, 1600)


class Synthetic:
    name = "synthetic"
    keyboard = None

    def __init__(self, idle, on_frame, on_lost):
        self.idle, self.on_frame, self.on_lost = idle, on_frame, on_lost
        self.size, self.device, self.pipe, self.t0 = SIZE, None, None, time.monotonic()

    def start(self, p):
        self.pipe = Gst.parse_launch(
            "videotestsrc is-live=true pattern=ball motion=sweep background-color=0xff1e1e1e ! "
            "video/x-raw,format=BGRx,width=%d,height=%d,framerate=30/1 "
            "! appsink name=out emit-signals=true sync=false max-buffers=2 drop=true enable-last-sample=false" % SIZE)
        self.pipe.get_by_name("out").connect("new-sample", self._arrived)
        self.pipe.set_state(Gst.State.PLAYING)

    def _arrived(self, sink):
        sample = sink.emit("pull-sample")
        still = self.idle and (time.monotonic() - self.t0) % 6.0 >= 3.0
        if sample is not None and not still:
            GLib.idle_add(self._hand, sample.get_buffer(), priority=GLib.PRIORITY_HIGH)
        return Gst.FlowReturn.OK

    def _hand(self, buf):
        if self.pipe:
            self.on_frame(buf, SIZE)
        return False

    def rate(self, fps):
        pass

    def stop(self):
        pipe, self.pipe = self.pipe, None
        if pipe:
            pipe.set_state(Gst.State.NULL)
