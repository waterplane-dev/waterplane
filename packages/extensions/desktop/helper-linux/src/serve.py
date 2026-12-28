"""`serve`: one live view. Everything runs on the main thread; GStreamer's own threads only announce that a
picture is ready (helper/PROTOCOL.md, "serve")."""

import json
import os
import time

from gi.repository import GLib

import desktop
from encode import Encoder, bad, video_encoders
from hand import Hand
from keys import read
from params import FULL, Params, bitrate, crop_pixels, output_size
from records import H264, JPEG, Out, now_us, say
from synthetic import Synthetic
from words import CUT_OFF, NO_CAPTURE, NO_VIDEO, NOBODY, NOT_TYPED, WHOLE, Trouble, unanswered, video

LINE_MAX = 1 << 20
NOTICE_MS = 8000  # how long a sentence about one key or text stays in the status
REST_S = 0.3  # the parts of one text arrive together


class Serve:
    def __init__(self, dry, only_synthetic, no_capture):
        self.only_synthetic, self.no_capture = only_synthetic, no_capture
        self.out, self.hand, self.loop = Out(), Hand(dry, self._say_for_a_while), GLib.MainLoop()
        self.p = self.source = self.enc = self.found = self.trouble = self.avc = None
        self.state, self.wanted, self.layout, self.keyboard = "stopped", None, read("us"), None
        self.src, self.size, self.shown_src, self.latest = (0, 0), (0, 0), None, None
        self.seq, self.region, self.shown = 0, (0, FULL), None  # `shown`: the region of the frames going out
        self.dirty = self.force = self.held = False
        self.waited, self.gone_at = None, float("-inf")  # the trouble `_back` tries to end; when GNOME ended
        self.refused, self.lacking = float("-inf"), None  # until when a refused text's rest is ignored; what was said of it
        self.timer, self.next_at, self.line, self.notice, self.noticed = None, 0.0, b"", None, None
        self.count, self.since = self._zero(), time.monotonic()

    def run(self):
        os.set_blocking(0, False)
        GLib.unix_fd_add_full(GLib.PRIORITY_DEFAULT, 0, GLib.IOCondition.IN | GLib.IOCondition.HUP | GLib.IOCondition.ERR, self._read)
        GLib.timeout_add(2000, self._stats)
        GLib.timeout_add(2000, self._look)
        parent = os.getppid()
        GLib.timeout_add(500, lambda: os.getppid() == parent or self._exit("the host is gone"))
        say("serve: ready (%s%s source)" % ("dry input, " if self.hand.dry else "", "synthetic" if self.only_synthetic else "screen"))
        self.loop.run()

    def _exit(self, why):
        say(why + ", exiting")
        self._teardown()
        os._exit(0)

    # ── commands ──

    def _read(self, _fd, _cond):
        try:
            data = os.read(0, 65536)
        except BlockingIOError:
            return True
        except OSError:
            data = b""
        if not data:
            self._exit("stdin closed")
        *lines, self.line = (self.line + data).split(b"\n")
        for line in lines:
            if line.strip():
                self._line(line)
        if len(self.line) > LINE_MAX:
            say("ignored: a line over 1 MB")
            self.line = b""
        return True

    def _line(self, line):
        try:
            m = json.loads(line) if len(line) <= LINE_MAX else None
        except ValueError:
            m = None
        if not isinstance(m, dict):
            say("ignored: not a JSON object")
            return
        do = {"config": self._config, "keyframe": self._keyframe, "bitrate": self._bitrate, "input": self._input,
              "stop": self._stop, "drop": self._control_off, "probe": self._probe}.get(m.get("t"))
        if do is None:
            say("ignored: unknown command %s" % m.get("t"))
            return
        try:
            do(m)
        except Exception as e:  # one bad command is one line, never the end of the view
            say("command %s failed: %s: %s" % (m.get("t"), type(e).__name__, e))

    def _config(self, m):
        old, p = self.p, Params(m)
        if self.only_synthetic and p.source[0] != "synthetic":
            p.source = ("synthetic", False)
        self.p = p
        if self.state == "error" and self.trouble.ended:  # decided at the desktop: only a view opened anew shows it again
            self._status()
            return
        wanted = (p.source if p.source[0] == "synthetic" else ("display", p.source[1] if p.source[0] == "display" else None), p.cursor)
        restart = self.source is None or self.state == "error" or wanted != self.wanted
        if restart or old.crop != p.crop:
            self.seq += 1
            self.region = (self.seq, p.crop)
        if restart and self.source and self.source.device and wanted[0][0] == "display" and self.source.aim(wanted[0][1], p.cursor):
            self.wanted = wanted
        elif restart:
            self._start(wanted)
            return
        self.source.rate(p.fps)
        if old.kbps != p.kbps and self.enc:
            self.enc.bitrate(p.kbps)
        self._status()
        if self.enc and self.enc.made != self._recipe():
            self._again()

    def _probe(self, _m):
        self.out.json({"t": "probe", **desktop.probe(self.no_capture)})

    def _keyframe(self, _m):
        self._again()

    def _bitrate(self, m):
        n = bitrate(m.get("kbps"))
        if n is None or not self.p:
            raise ValueError("needs kbps")
        self.p.kbps = n
        if self.enc:
            self.enc.bitrate(n)
        self._status()

    def _input(self, m):
        ev = m.get("ev")
        if not isinstance(ev, dict):
            raise ValueError("needs ev")
        if self.source is None:
            if ev.get("k") == "text" and self.state == "error":  # sent before the phone had heard of the error
                self._say_for_a_while(NOT_TYPED)
            raise ValueError("no source is running")
        text, device = ev.get("k") == "text", self.source.device
        whole = text and isinstance(ev.get("s"), str) and len(ev["s"]) > 1  # one character is a hardware keyboard's press
        if time.monotonic() < self.refused and (text or ev.get("key") == "Return"):
            self.refused = time.monotonic() + REST_S  # the rest of a text that was refused: no Return after half a password
            return
        if text and device and self._keyboard():
            self._status()
        try:
            self.hand.take(ev, device, self.layout, self.src if self.src[0] else (1280, 800))
            if whole and self.notice and self.notice == self.lacking:  # put right and sent again
                self._say_for_a_while(None)
        except ValueError as e:
            say("input ignored: %s" % e)
        except Trouble as t:
            if whole:
                self.refused = time.monotonic() + REST_S
            self.lacking = t.sentence
            self._say_for_a_while(t.sentence)

    def _closed(self):
        """GNOME ended the session, so the last keys may have gone nowhere. A text goes on only from where it
        surely was: rather half of it, said, than one with a hole in the middle."""
        if self.hand.drop():
            self._say_for_a_while(CUT_OFF)

    def _control_off(self, _m):
        if self.hand.let_go(self.source and self.source.device):
            self._say_for_a_while(CUT_OFF)

    def _say_for_a_while(self, sentence):
        """None: nothing any more."""
        def over():
            self.noticed = None
            self._say_for_a_while(None)
            return False
        if self.noticed:
            GLib.source_remove(self.noticed)
        self.notice, self.noticed = sentence, GLib.timeout_add(NOTICE_MS, over) if sentence else None
        self._status()

    def _stop(self, _m):
        self._teardown()
        self.state = "stopped"
        self._status()

    # ── the source ──

    def _start(self, wanted):
        cut = self._teardown()
        self.wanted, self.state, self.trouble = wanted, "starting", None
        (kind, which), cursor = wanted
        try:
            if kind == "synthetic":
                self.source = Synthetic(which, self._frame, self._lost)
            else:
                if self.no_capture:
                    raise Trouble(NO_CAPTURE)
                if self.found is None:
                    self.found = desktop.find()
                    self.found.on_unlock(self._unlocked)
                    self.found.on_gone(self._gone)
                self.source = self.found.screen(which, cursor, self._frame, self._lost, self._closed)
            self.source.start(self.p)
            if self.found and self.source.device:
                self._keyboard()
            self._hold(True)
            self.waited = None  # the phone hears "starting": the next trouble is news again, whatever it is
            if cut:
                self._say_for_a_while(CUT_OFF)
            else:
                self._status()
        except Trouble as t:
            self._lost(t, cut)
        except GLib.Error as e:
            self._lost(unanswered(e), cut)

    def _lost(self, trouble, cut=False):
        cut = self._teardown() or cut
        said = self.trouble or self.waited  # looked again, and it is still the same
        self.state, self.trouble, self.waited = "error", trouble, None
        if said and said.sentence == trouble.sentence and not cut:
            return
        say("error: " + trouble.sentence)
        if cut:
            self._say_for_a_while(CUT_OFF)
        else:
            self._status()

    def _unlocked(self):
        """Somebody unlocked the desktop while the view was waiting for that: the picture comes back."""
        if self.state == "error" and self.trouble.locked:
            self._back()

    def _gone(self):
        self.found = self.keyboard = None
        self.gone_at = time.monotonic()
        if self.state in ("starting", "running") or self.state == "error" and self.trouble.locked:
            self._lost(Trouble(NOBODY, waits=True))

    def _look(self):
        """Every two seconds: a view that found nobody signed in goes on once somebody is, and a running one
        reads the layout again (GSettings hears of a change on the bus that a sign-out ends)."""
        try:
            if self.state == "running" and self.source.device and self._keyboard():
                self._status()
            if self.state == "error" and self.trouble.waits and not self.trouble.locked:
                desktop.find()
                self._back()
        except Trouble as t:
            if time.monotonic() - self.gone_at > desktop.STARTING_S:  # until then GNOME is on its way out
                self._lost(t)
        except Exception as e:  # GLib forgets a timer whose function raised, and nobody would look again
            say("look: %s: %s" % (type(e).__name__, e))
        return True

    def _back(self):
        self.waited = self.trouble
        self.seq += 1
        self.region = (self.seq, self.p.crop)
        self._start(self.wanted)

    def _keyboard(self):
        """True: the layout is another one than before."""
        now = self.found.layout(self.source.device.called())
        if self.keyboard and now is self.layout:
            return False
        self.layout, self.keyboard = now, {"name": now.name, "chars": now.typeable}
        return True

    def _hold(self, on):
        if on == self.held:
            return
        self.held = on
        if self.found:
            (self.found.hold if on else self.found.release)()
        say("activity: " + ("held" if on else "released"))

    def _teardown(self):
        """True: a text that was being typed was cut off by this."""
        self._hold(False)
        cut = self.hand.drop()
        if self.timer:
            GLib.source_remove(self.timer)
        source, enc = self.source, self.enc
        self.source = self.enc = self.latest = self.timer = self.avc = None
        self.dirty = self.force = False
        for x in (enc and enc.close, source and source.stop):
            if x:
                x()
        return cut

    # ── frames ──

    def _frame(self, buf, src):
        self.latest, self.dirty = buf, True
        self.count["captured"] += 1
        if src != self.src or self.state != "running":
            self.src, self.state = src, "running"
        self._soon()

    def _again(self):
        """The last frame once more, as a key: on a still screen no new one would come."""
        self.force = True
        self.next_at = 0.0
        if self.timer:  # it may be spacing out stills, for seconds
            GLib.source_remove(self.timer)
            self.timer = None
        self._soon()

    def _soon(self):
        if self.timer is None and self.latest is not None:
            wait = max(0, int((self.next_at - time.monotonic()) * 1000))
            self.timer = GLib.timeout_add(wait, self._tick) if wait else GLib.idle_add(self._tick, priority=GLib.PRIORITY_HIGH_IDLE)

    def _codec(self):
        """What is really sent: stills when video was asked for and this desktop has no encoder."""
        return "h264" if self.p.codec == "h264" and video_encoders() else "jpeg"

    def _recipe(self):
        """What an encoder is made for; anything else about it can be changed while it runs."""
        p, codec = self.p, self._codec()
        _l, _t, w, h = crop_pixels(self.src[0], self.src[1], p.crop)
        return (self.region, self.src, output_size(w, h, p.max_width, codec), codec, p.fps, (p.quality, p.gray) if codec == "jpeg" else None)

    def _tick(self):
        self.timer = None
        if self.latest is None or not (self.dirty or self.force):
            return False
        recipe = self._recipe()
        if self.enc is None or self.enc.made != recipe:
            if self.enc:
                self.enc.close()
                self.enc = None
            try:
                self.enc = Encoder(self.p, recipe[3], self.region, self.src, recipe[2], self._encoded, self._encoder_failed)
            except GLib.Error as e:
                self._encoder_failed(None, e.message)
                return False
            self.enc.made = recipe
        if self.enc.busy():
            self.count["dropped"] += 1
            return False  # `_encoded` comes back for it
        now = time.monotonic()
        due = self.p.key_every and self.enc.last_key and now_us() - self.enc.last_key > self.p.key_every * 1e6
        key, self.force, self.dirty = self.force or bool(due), False, False
        self.next_at = max(self.next_at, now - 1.0 / self.p.fps) + 1.0 / self.p.fps
        self.enc.submit(self.latest, key)
        return False

    def _encoded(self, enc, key, pts, data, micros):
        if enc is not self.enc:
            return
        if (enc.region, enc.avc, enc.size, enc.src) != (self.shown, self.avc, self.size, self.shown_src):
            # Said right before the first frame it is true of.
            self.shown, self.avc, self.size, self.shown_src = enc.region, enc.avc, enc.size, enc.src
            self._status()
        self.out.frame(enc.kind, key, pts, data)
        c = self.count
        c["frames"] += 1
        c["keys"] += 1 if key else 0
        c["bytes"] += len(data)
        c["micros"] += micros
        c["worst"] = max(c["worst"], micros)
        if enc.kind == JPEG and self.p.codec == "h264":  # stills in place of video keep the video's limit
            self.next_at = max(self.next_at, time.monotonic() + len(data) * 8 / 1000.0 / self.p.kbps)
        if self.dirty or self.force:
            self._soon()

    def _encoder_failed(self, enc, message):
        """The next encoder down the list, and stills after the last one."""
        if enc is not None and enc is not self.enc:
            return
        if self._codec() == "jpeg":
            self._lost(Trouble("The desktop could not make stills: %s." % message.rstrip(".")))
            return
        name = enc.name if enc else video_encoders()[0][0]
        say("encoder %s does not work here: %s" % (name, message))
        bad.add(name)
        if enc:
            enc.close()
            self.enc = None
        self._again()

    # ── what the host is told ──

    def _reason(self, codec):
        p = self.p
        if self.state == "error":
            return self.trouble.sentence
        if not p or not self.source:
            return None
        whole = p.source[0] in ("window", "front") and self.source.name == "display"
        return WHOLE if whole else NO_VIDEO if codec != p.codec else None

    def _status(self):
        p, running = self.p, self.state == "running"
        codec = self._codec() if p else "h264"
        if running and p:
            size = self._recipe()[2]
        else:
            size = self.size if self.state != "stopped" else (0, 0)
        o = {"t": "status", "state": self.state, "width": size[0], "height": size[1], "srcWidth": self.src[0], "srcHeight": self.src[1],
             "fps": p.fps if p else 0, "codec": codec, "bitrateKbps": p.kbps if p else 0,
             "source": self.source.name if self.source else "none", "screenRecording": self.found is not None,
             "accessibility": True, "responsibleSelf": True, "helperVersion": desktop.VERSION}
        reason = self._reason(codec)
        if reason:
            o["reason"] = reason
        run = self.trouble.run if self.state == "error" else video() if reason == NO_VIDEO else None
        if run:
            o["run"] = run
        if self.notice:
            o["notice"] = self.notice
        if self.state == "error":  # no picture and no input come from one session with the desktop
            o["noInput"] = True
            if self.trouble.locked:
                o["locked"] = True
            if self.trouble.waits:
                o["waits"] = True
            if self.trouble.ended:
                o["ended"] = True
        if self.keyboard:
            o["keyboard"] = self.keyboard
        if self.avc and codec == "h264":
            o["avc"] = self.avc
        if self.shown:
            seq, (x, y, w, h) = self.shown
            o["crop"], o["regionSeq"] = {"x": x, "y": y, "w": w, "h": h}, seq
        self.out.json(o)
        say(" ".join(["status %s %dx%d %s %dfps" % (self.state, size[0], size[1], o["codec"], o["fps"]),
                      *("— " + x for x in (reason, self.notice) if x)]))

    def _zero(self):
        return dict.fromkeys(("frames", "keys", "bytes", "captured", "dropped", "micros", "worst"), 0)

    def _stats(self):
        c, now = self.count, time.monotonic()
        span, self.count, self.since = now - self.since, self._zero(), now
        if self.state == "running":
            n = c["frames"]
            o = {"t": "stats", "fps": round(n / span, 1), "kbps": round(c["bytes"] * 8 / 1000 / span), "keys": c["keys"],
                 "encodeMsAvg": round(c["micros"] / n / 1000, 2) if n else 0, "encodeMsMax": round(c["worst"] / 1000, 2),
                 "captured": c["captured"], "dropped": c["dropped"], "periodMs": round(span * 1000), "idle": c["captured"] == 0}
            if n or c["captured"]:
                say("stats fps={fps} kbps={kbps} keys={keys} enc={encodeMsAvg}ms max={encodeMsMax}ms captured={captured} dropped={dropped}".format(**o))
                self.out.json(o)
        return True
