"""GNOME: the signed-in session's screen, mouse and keyboard, straight from Mutter over D-Bus.

Not through the desktop portal: that asks for a click at the machine's own screen, and forgets the
answer when a monitor changes, on a box that may have none (docs/decisions). Mutter promises nobody that
this API stays, so every answer is checked and a refusal becomes a sentence."""

import time
import zlib

from gi.repository import Gio, GLib, Gst

import keys
import logind
from pipe import listen, take_down
from records import say
from words import ENDED, GONE, LOCKED, NO_PIPEWIRE, SILENT, Trouble, install, unanswered

SC, RD, DC = "org.gnome.Mutter.ScreenCast", "org.gnome.Mutter.RemoteDesktop", "org.gnome.Mutter.DisplayConfig"
SAVER, MANAGER, INPUTS = "org.gnome.ScreenSaver", "org.gnome.SessionManager", "org.gnome.desktop.input-sources"
PROPS = "org.freedesktop.DBus.Properties"
# The monitor GNOME is given when the machine has none.
VIRTUAL = {"id": 0, "connector": None, "width": 1920, "height": 1080, "scale": 1.0, "hz": 60.0, "main": True,
           "bounds": {"x": 0, "y": 0, "w": 1920, "h": 1080}}
AWAKE = 4 | 8  # SessionManager.Inhibit: no suspend, not idle (idle blanks the screen, then locks it)


def _path(name):
    return "/" + name.replace(".", "/")


class Gnome:
    def __init__(self, bus, shared):
        self.bus, self.shared, self.cookie, self.inputs = bus, shared, None, None  # GSettings uses `shared`

    def call(self, name, path, iface, method, sig=None, *args):
        body = GLib.Variant(sig, args) if sig else None
        return self.bus.call_sync(name, path, iface, method, body, None, Gio.DBusCallFlags.NONE, 4000, None).unpack()

    def tell(self, name, path, iface, method, sig=None, *args):
        """Send and go on; the order of calls is kept."""
        body = GLib.Variant(sig, args) if sig else None
        self.bus.call(name, path, iface, method, body, None, Gio.DBusCallFlags.NONE, 4000, None, None)

    def on(self, name, iface, signal, path, fn):
        return self.bus.signal_subscribe(name, iface, signal, path, None, Gio.DBusSignalFlags.NONE,
                                         lambda _c, _s, _p, _i, _m, args: fn(*args.unpack()))

    def displays(self):
        _serial, monitors, logical, props = self.call(DC, _path(DC), DC, "GetCurrentState")
        current = {m[0][0]: next((x for x in m[1] if x[6].get("is-current")), None) for m in monitors}
        out = []
        for x, y, scale, transform, primary, mons, _ in logical:
            con = mons[0][0]
            mode = current.get(con)
            if not mode:
                continue
            w, h = (mode[2], mode[1]) if transform % 2 else (mode[1], mode[2])
            by = 1.0 if props.get("layout-mode") == 2 else scale
            # The connector's name is what survives a restart and a replug; the phone wants a number.
            # Meta-N: the monitor another view was given on a machine without one.
            number = 0 if con.startswith("Meta-") else zlib.crc32(con.encode()) & 0x7FFFFFFF
            out.append({"id": number, "connector": con, "width": w, "height": h,
                        "scale": scale, "hz": mode[3], "main": primary,
                        "bounds": {"x": x, "y": y, "w": round(w / by), "h": round(h / by)}})
        return out or [VIRTUAL]

    def lock_state(self):
        """"open", "blank" (the screen went dark, no password asked) or "locked"."""
        try:
            if not self.call(SAVER, _path(SAVER), SAVER, "GetActive")[0]:
                return "open"
        except GLib.Error:
            return "open"
        return "locked" if (logind.session() or {}).get("LockedHint", True) else "blank"

    def layout(self, called):
        """The keyboard layout in use. `called`: Mutter's own name for it (GNOME 50), which decides. Without one,
        the rule by which GNOME reads its settings: the layout used last, but the first of the list where only
        one of those used is still on it. `mru-sources` alone is no answer: it is written when a person switches,
        not when the list changes."""
        source = Gio.SettingsSchemaSource.get_default()
        if self.inputs is None and source and source.lookup(INPUTS, True):
            self.inputs = Gio.Settings.new(INPUTS)
        if self.inputs is None:
            return keys.read("us")
        used, offered, options = (self.inputs.get_value(k).unpack() for k in ("mru-sources", "sources", "xkb-options"))
        left = [s for s in used if s in offered]
        likely = left[0] if len(left) > 1 else offered[0] if offered else ("xkb", "us")
        made = [keys.read(*(name if kind == "xkb" else "us").partition("+")[::2], ",".join(options)) for kind, name in [likely, *offered]]
        return next((layout for layout in made if layout.name == called), made[0])

    def on_unlock(self, fn):
        self.on(SAVER, SAVER, "ActiveChanged", _path(SAVER), lambda active: None if active else fn())

    def on_gone(self, fn):
        """GNOME Shell ended: somebody signed out, or it crashed. The next sign-in is another desktop."""
        def gone(*_):
            Gio.bus_unwatch_name(watch)
            fn()
        watch = Gio.bus_watch_name_on_connection(self.bus, SC, Gio.BusNameWatcherFlags.NONE, None, gone)

    def hold(self):
        """Awake and unlocked while somebody watches: a screen that locks itself ends the view."""
        try:
            self.cookie = self.call(MANAGER, _path(MANAGER), MANAGER, "Inhibit", "(susu)",
                                    "wp-desktop", 0, "live desktop view", AWAKE)[0]
        except GLib.Error as e:
            say("activity: GNOME did not take the request to stay awake: " + e.message)

    def release(self):
        cookie, self.cookie = self.cookie, None
        if cookie is not None:
            self.tell(MANAGER, _path(MANAGER), MANAGER, "Uninhibit", "(u)", cookie)

    def screen(self, which, cursor, on_frame, on_lost, on_closed):
        return Screen(self, which, cursor, on_frame, on_lost, on_closed)


class Screen:
    """One display, recorded and steered. Recording and control are one Mutter session: a click is placed
    on the stream it was seen in."""

    name = "display"

    def __init__(self, gnome, which, cursor, on_frame, on_lost, on_closed):
        self.g, self.which, self.cursor = gnome, which, cursor
        self.on_frame, self.on_lost, self.on_closed = on_frame, on_lost, on_closed
        self.subs, self.timers, self.pipe, self.rd, self.stream, self.node = [], {}, None, None, None, None
        self.display, self.fps, self.device, self.tries, self.sure, self.changed = None, 15, self, 0, False, False
        self.moved = self.shut = 0.0  # when the monitors last changed, and when GNOME last ended the session
        self.painted = 0.0  # when the last picture came

    # ── the picture ──

    def start(self, p):
        self.fps = p.fps
        self.subs.append(self.g.on(DC, DC, "MonitorsChanged", _path(DC), self._monitors))
        self._open()

    def _open(self):
        state = self.g.lock_state()
        if state == "locked":
            raise Trouble(LOCKED, locked=True)
        if state == "blank":  # dark, not locked: wake it, as moving the mouse would
            self.g.tell(SAVER, _path(SAVER), SAVER, "SetActive", "(b)", False)
        displays = self.g.displays()
        self.display = next((d for d in displays if d["id"] == self.which), None)
        if self.display is None:
            if self.which:
                raise Trouble(GONE)
            # None was asked for, or the one GNOME makes where there is no monitor, and now there is one.
            self.display = next((d for d in displays if d["main"]), displays[0])
        try:
            self._session()
        except GLib.Error as e:
            # Waking takes GNOME a moment, and until then it refuses.
            self.tries += 1
            if self.tries > 12 or "inhibited" not in e.message:
                raise Trouble("GNOME did not hand over its screen: %s." % e.message.split(": ")[-1].rstrip("."))
            self._drop()
            self._later(250, self._reopen)

    def _reopen(self):
        self._drop()
        try:
            self._open()
        except Trouble as t:
            self.on_lost(t)
        except GLib.Error as e:
            self.on_lost(unanswered(e))

    def _session(self):
        g = self.g
        self.rd = g.call(RD, _path(RD), RD, "CreateSession")[0]
        sid = g.call(RD, self.rd, PROPS, "Get", "(ss)", RD + ".Session", "SessionId")[0]
        cast = g.call(SC, _path(SC), SC, "CreateSession", "(a{sv})", {"remote-desktop-session-id": GLib.Variant("s", sid)})[0]
        look = {"cursor-mode": GLib.Variant("u", 1 if self.cursor else 0)}
        con, at = self.display["connector"], self.display["bounds"]
        if not con:
            self.stream = g.call(SC, cast, SC + ".Session", "RecordVirtual", "(a{sv})", look)[0]
        elif self.display["id"]:
            self.stream = g.call(SC, cast, SC + ".Session", "RecordMonitor", "(sa{sv})", con, look)[0]
        else:
            # Another view's virtual monitor, by its place and never by its name: recorded by name, GNOME 50.1
            # crashes when it goes while another monitor stays, and takes every open program with it.
            self.stream = g.call(SC, cast, SC + ".Session", "RecordArea", "(iiiia{sv})", at["x"], at["y"], at["w"], at["h"], look)[0]
        self.subs += [g.on(SC, SC + ".Stream", "PipeWireStreamAdded", self.stream, self._added),
                      g.on(RD, RD + ".Session", "Closed", self.rd, self._closed)]
        g.call(RD, self.rd, RD + ".Session", "Start")
        self._later(6000, self._silent)

    def _added(self, node):
        self.node, self.tries = node, 0
        self._pipeline()

    def _pipeline(self):
        self._unpipe()
        caps = "video/x-raw,format=BGRx,framerate=0/1"
        if self.fps < self.display["hz"] - 1:  # asking for the display's own rate or more is refused
            caps += ",max-framerate=%d/1" % self.fps
        if not self.display["connector"]:
            caps += ",width=%d,height=%d" % (self.display["width"], self.display["height"])
        try:
            self.pipe = Gst.parse_launch("pipewiresrc path=%d do-timestamp=true always-copy=true ! %s ! appsink name=out "
                                         "emit-signals=true sync=false max-buffers=2 drop=true enable-last-sample=false"
                                         % (self.node, caps))
        except GLib.Error as e:
            say("capture: " + e.message)
            self.on_lost(Trouble(NO_PIPEWIRE, run=install("gstreamer1.0-pipewire")))
            return
        listen(self.pipe, self._arrived, self._broken, self.pipe)

    def _arrived(self, sink):
        sample = sink.emit("pull-sample")
        if sample is not None:
            s = sample.get_caps().get_structure(0)
            GLib.idle_add(self._hand, sample.get_buffer(), (s.get_int("width")[1], s.get_int("height")[1]),
                          priority=GLib.PRIORITY_HIGH)
        return Gst.FlowReturn.OK

    def _hand(self, buf, size):
        if self.pipe:
            self.painted = time.monotonic()
            self._forget(self._silent)
            self.on_frame(buf, size)
        return False

    def _broken(self, _bus, msg, pipe):
        if pipe is not self.pipe:
            return
        say("capture: " + msg.parse_error()[0].message)
        self._unpipe()
        self.tries += 1
        if self.tries > 10:
            self.on_lost(Trouble(SILENT))
        else:  # the stream's node is announced a moment before PipeWire can find it
            self._later(120, self._pipeline)

    def aim(self, which, cursor):
        """Another display or pointer while it is being found out why GNOME ended the session: opened if that was
        no decision. False: nothing is being found out."""
        if self._why not in self.timers:
            return False
        self.which, self.cursor = which, cursor
        return True

    def rate(self, fps):
        if fps != self.fps:
            self.fps = fps
            if self.pipe:
                self._pipeline()

    # ── what ends it ──

    def _later(self, ms, fn):
        def run():
            self.timers.pop(fn, None)
            fn()
            return False
        self._forget(fn)
        self.timers[fn] = GLib.timeout_add(ms, run)

    def _forget(self, fn):
        source = self.timers.pop(fn, None)
        if source:
            GLib.source_remove(source)

    def _silent(self):
        self.on_lost(Trouble(SILENT))

    def _monitors(self):
        self.moved = time.monotonic()
        if self.pipe:
            self.changed = self.changed or self._another()
            self._later(400, self._moved)

    def _moved(self):
        """After a new scale or resolution Mutter leaves the stream open and sends nothing on it, also when the
        old one is back a moment later."""
        if self.changed or self._another():
            self._reopen()

    def _another(self):
        """The display in view is not as it was. The monitor made for this view is an empty one as soon as there
        is a real one beside it."""
        try:
            now = self.g.displays()
        except GLib.Error:
            return True  # `_reopen` asks again, and says it
        return self.display not in now if self.display["connector"] else any(d["id"] for d in now)

    def _closed(self):
        """Mutter ended the session: the screen locked, a monitor came or went, or a person at the machine
        stopped it in the top bar. That last one is a decision, so it is never undone from here."""
        self.on_closed()
        self._drop()
        self.sure, self.shut = False, time.monotonic()
        self._later(500, self._why)

    def _why(self):
        # logind hears of a lock at once. GetActive, all there is for a dark screen, turns true only when
        # GNOME's animation is over, most of a second later: hence a second look before it is called a decision.
        # A lock seen only then came after the end, from somebody who stopped the view and left.
        state = "locked" if (logind.session() or {}).get("LockedHint") else self.g.lock_state()
        if state == "locked" and not self.sure:
            self.on_lost(Trouble(LOCKED, locked=True))
        elif state == "blank" or abs(self.moved - self.shut) < 1:
            self._reopen()
        elif not self.sure:
            self.sure = True
            self._later(1000, self._why)
        else:
            self.on_lost(Trouble(ENDED, ended=True))

    def _unpipe(self):
        pipe, self.pipe = self.pipe, None
        if pipe:
            take_down(pipe, self._arrived, self._broken)

    def _drop(self):
        self._unpipe()
        for fn in list(self.timers):
            self._forget(fn)
        for s in self.subs[1:]:
            self.g.bus.signal_unsubscribe(s)
        del self.subs[1:]
        rd, self.rd, self.stream, self.changed = self.rd, None, None, False
        if rd:
            self.g.tell(RD, rd, RD + ".Session", "Stop")

    def stop(self):
        self._drop()
        for s in self.subs:
            self.g.bus.signal_unsubscribe(s)
        self.subs = []

    # ── the hand ──

    def ready(self):
        """There is a session to press keys in: not while the screen wakes, locks or changes. After a change of
        the monitors another one may stand where a display recorded by its place was, so there `_moved` looks first."""
        placed = self.display and self.display["connector"] and not self.display["id"]
        return self.stream is not None and not (placed and self._moved in self.timers)

    def _ask(self, what):
        """A property of the session, or None: there is no session, or this GNOME does not have it yet."""
        try:
            return self.g.call(RD, self.rd, PROPS, "Get", "(ss)", RD + ".Session", what)[0] if self.rd else None
        except GLib.Error:
            return None

    def caps(self):
        """Caps Lock is on at the desktop."""
        return bool(self._ask("CapsLockState"))

    def called(self):
        """What Mutter calls the keyboard layout in use, or None."""
        return (self._ask("CurrentKeymap") or {}).get("name")

    def _note(self, method, sig, *args):
        if self.rd:
            self.g.tell(RD, self.rd, RD + ".Session", method, sig, *args)

    def motion(self, x, y):
        d = self.display  # in the stream's pixels: Mutter divides by the scale itself
        if self.stream:
            self._note("NotifyPointerMotionAbsolute", "(sdd)", self.stream, x * (d["width"] - 1), y * (d["height"] - 1))

    def button(self, code, down):
        self._note("NotifyPointerButton", "(ib)", code, down)

    def scroll(self, dx, dy, last):
        # 4: from fingers, 1: they were lifted. Programs make more pixels of a unit than one (measured:
        # Firefox 4, a GTK list 2.5), so a quarter keeps the page under the finger.
        self._note("NotifyPointerAxis", "(ddu)", dx / 4, dy / 4, 4 | (1 if last else 0))

    def keysym(self, sym, down):
        self._note("NotifyKeyboardKeysym", "(ub)", sym, down)

    def keycode(self, code, down):
        self._note("NotifyKeyboardKeycode", "(ub)", code, down)
