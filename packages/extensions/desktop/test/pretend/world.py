"""A pretended GNOME around the real helper sources. The functions down to `sign_in` are the machine and whoever is at
it; from `view` on, the helper as the host drives it. When sessions close, when streams are announced and which of them
fall silent was read in GNOME 50.1 (screenShield.js, Mutter) and measured on a real one."""

import json
import os
import re
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "..", "helper-linux", "src"), HERE]

from gi.repository import Answer, GLib, Gst, advance, clock

import desktop
import gnome
import hand
import keys
import logind
import records
import serve

MONITOR = ("DP-1", 1920, 1080)
ANIMATION = 850  # ms until GetActive says that a lock is there; logind knows at once
BUSY = 0.05  # s a key can wait in the queue of the program that has the window
ACCENTS = {0xFE50: "\u0300", 0xFE51: "\u0301", 0xFE52: "\u0302"}  # dead keys


class Desk:
    def __init__(self):
        self.signed, self.locked, self.dark, self.active, self.caps = True, False, False, False, False
        self.refuses = False  # new sessions: "inhibited" while it is locked, dark or waking
        self.monitors = [MONITOR]
        self.buses, self.sessions = [], []
        self.slow, self.fail = {}, set()  # by method or property: seconds it takes; no answer
        self.keys, self.down, self.clicks = [], set(), 0
        self.dead = None  # the dead key that waits for its letter
        self.stuck = 0  # until when the program that has the window takes and paints nothing
        self.turn = 0  # one more with every change of lock and dark, so a late step of an old one is dropped


    def press(self, c):
        """A letter with an accent comes from the input method and is there at once, before the keys that still wait."""
        at, taken = len(self.keys), max(clock.now + BUSY, self.stuck)
        if self.dead:
            c, self.dead, taken = unicodedata.normalize("NFC", c + self.dead), None, 0
            while at and self.keys[at - 1][0] > clock.now:
                at -= 1
        self.keys.insert(at, (taken, c))


desk = Desk()


class Session:
    def __init__(self, bus, what):
        self.bus, self.n, self.connector, self.open, self.silent = bus, len(desk.sessions) + 1, None, True, False
        desk.sessions.append(self)

    def close(self, told=True):
        if self.open:
            self.open = False
            desk.down.clear()  # Mutter lets go of what the session still held
            if told:
                self.bus.emit("Closed", "/session/%d" % self.n)
            if self.connector == "Meta-%d" % self.n:
                plug([m for m in desk.monitors if m[0] != self.connector])


class Bus:
    def __init__(self):
        self.subs, self.gone = {}, None
        desk.buses.append(self)

    def signal_subscribe(self, _name, _iface, signal, path, _arg, _flags, fn):
        n = next(GLib.ids)
        self.subs[n] = (signal, path, fn)
        return n

    def signal_unsubscribe(self, n):
        self.subs.pop(n, None)

    def emit(self, signal, path, *args):
        for name, at, fn in list(self.subs.values()):
            if name == signal and at == path:
                fn(None, None, None, None, None, Answer(*args))

    def call_sync(self, _name, path, iface, method, body, *_):
        args = body.unpack() if body else ()
        what = args[1] if method == "Get" else method
        clock.now += desk.slow.get(what, 0)  # it blocks: time goes by, and no timer runs
        if what in desk.fail or not desk.signed:
            raise GLib.Error("Timeout was reached")
        if what == "CreateSession" and iface == gnome.RD:
            if desk.refuses:
                raise GLib.Error("GDBus.Error: Session creation inhibited")
            return Answer("/session/%d" % Session(self, None).n)
        now = desk.sessions[-1] if desk.sessions else None
        if what == "RecordMonitor":
            now.connector = args[0]
            if args[0].startswith("Meta-"):
                GLib.wrong.append("a virtual monitor recorded by its name: GNOME crashes when it goes")
        elif what == "RecordArea":
            now.connector = next(name for name, x, y, *_ in placed() if (x, y) == args[:2])
        elif what == "RecordVirtual":
            now.connector = "Meta-%d" % now.n
        elif what == "Start":
            if now.connector == "Meta-%d" % now.n:
                plug(desk.monitors + [(now.connector, 1920, 1080)])
            GLib.timeout_add(30, lambda: now.open and self.emit("PipeWireStreamAdded", "/stream/%d" % now.n, now.n))
        elif method == "Get":
            session = desk.sessions[int(path.rsplit("/", 1)[1]) - 1]
            if not session.open:
                raise GLib.Error("Object does not exist")
            return Answer({"SessionId": "sid", "CapsLockState": desk.caps, "CurrentKeymap": {}}[what])
        elif what == "GetActive":
            return Answer(desk.active)
        elif what == "GetCurrentState":
            modes = {name: [("mode", w, h, 60.0, 1.0, [], {"is-current": True})] for name, w, h in desk.monitors}
            return Answer(1, [((name,), m, {}) for name, m in modes.items()],
                          [(x, y, 1.0, 0, i == 0, [(name,)], {}) for i, (name, x, y, *_) in enumerate(placed())], {})
        elif what == "Inhibit":
            return Answer(7)
        return Answer("/stream/%d" % now.n if what.startswith("Record") else "/cast")

    def call(self, _name, path, _iface, method, body, *_):
        args = body.unpack() if body else ()
        if method == "SetActive":
            wake()
        if not path.startswith("/session/"):
            return
        session = desk.sessions[int(path.rsplit("/", 1)[1]) - 1]
        if method == "Stop":
            session.close(told=False)
        elif not session.open:
            return
        elif method == "NotifyPointerButton":
            (desk.down.add if args[1] else desk.down.discard)(args[0])
            desk.clicks += args[1]
        elif method == "NotifyKeyboardKeysym":
            sym, down = args
            if down and sym == 0xFFE5:
                desk.caps = not desk.caps
            elif down and sym in ACCENTS:
                desk.dead = ACCENTS[sym]
            elif down and (0x20 <= sym < 0x100 or sym == 0xFF0D):
                c = "⏎" if sym == 0xFF0D else chr(sym)
                desk.press(c.swapcase() if desk.caps else c)


class Pipe:
    """What records a stream: a picture every 40 ms while its session is open and its display as it was."""

    def __init__(self, text):
        self.session, self.arrived, self.on = desk.sessions[int(re.search(r"path=(\d+)", text)[1]) - 1], None, False

    def get_by_name(self, _name):
        return self

    def get_bus(self):
        return Quiet()

    def connect(self, _signal, fn):
        self.arrived = fn

    def disconnect_by_func(self, _fn):
        self.arrived = None

    def set_state(self, state):
        self.on = state == Gst.State.PLAYING
        if self.on:
            GLib.timeout_add(40, self._tick)

    def _tick(self):
        if self.on and self.arrived and self.session.open and not self.session.silent and clock.now >= desk.stuck:
            self.arrived(self)
        return self.on

    def emit(self, _pull):
        return Sample(next((m[1:] for m in desk.monitors if m[0] == self.session.connector), MONITOR[1:]))


class Quiet:
    def __getattr__(self, _name):
        return lambda *_: None


class Sample:
    def __init__(self, size):
        self.size = size

    def get_caps(self):
        return self

    def get_structure(self, _n):
        return self

    def get_int(self, side):
        return True, self.size[side == "height"]

    def get_buffer(self):
        return "picture"


class Encoder:
    name, last_key, made = "x264enc", 0, None

    def __init__(self, _params, codec, region, src, size, on_output, _on_failure):
        self.kind, self.region, self.src, self.size = records.JPEG if codec == "jpeg" else records.H264, region, src, size
        self.avc, self.on_output, self.dead = "avc1.4d0028", on_output, False

    def busy(self):
        return False

    def bitrate(self, _kbps):
        pass

    def submit(self, _picture, _key):
        GLib.timeout_add(5, lambda: None if self.dead else self.on_output(self, True, 1, b"frame", 5))

    def close(self):
        self.dead = True


class Out:
    """What the host reads: the statuses, and how many frames."""

    def __init__(self):
        self.said, self.frames = [], 0

    def json(self, o):
        if o["t"] == "status":
            self.said.append(dict(o))

    def frame(self, *_):
        self.frames += 1


Gst.parse_launch = Pipe
serve.Out, serve.Encoder, serve.video_encoders = Out, Encoder, lambda: [("x264enc", "", 1)]
serve.say = gnome.say = hand.say = lambda line: heard(line)
desktop._bus = lambda: (Bus(), None)
desktop._owned = lambda _bus, _name: desk.signed
logind.session = lambda: {"Type": "wayland", "State": "active", "TimestampMonotonic": 0, "Desktop": "GNOME",
                          "LockedHint": desk.locked} if desk.signed else None


def heard(line):
    """An exception the helper lives on after ends up in its log. Input without a source is told that way too."""
    if (" failed: " in line or line.startswith("look:")) and "no source is running" not in line:
        GLib.wrong.append(line)


# ── at the machine ──

def placed():
    """The monitors side by side: (name, x, y, w, h)."""
    x, out = 0, []
    for name, w, h in desk.monitors:
        out.append((name, x, 0, w, h))
        x += w
    return out


def close_all():
    for s in list(desk.sessions):
        s.close()


def plug(monitors):
    """These are the monitors now. A stream whose own one is another size stays open and sends nothing any more."""
    before, now = {m[0]: m for m in desk.monitors}, {m[0]: m for m in monitors}
    desk.monitors = monitors
    for s in list(desk.sessions):
        if s.open and s.connector in before and s.connector not in now:
            s.close()
        elif s.open and s.connector in before and before[s.connector] != now[s.connector]:
            s.silent = True
    for bus in list(desk.buses):
        bus.emit("MonitorsChanged", "/org/gnome/Mutter/DisplayConfig")


def scale():
    name, w, h = desk.monitors[0]
    plug([(name, *((1280, 720) if w == 1920 else (1920, 1080))), *desk.monitors[1:]])


def later(ms, fn):
    turn = desk.turn
    GLib.timeout_add(ms, lambda: fn() if desk.turn == turn else None)


def lock():
    desk.turn, desk.locked, desk.dark, desk.refuses = desk.turn + 1, True, True, True
    close_all()
    later(ANIMATION, lambda: setattr(desk, "active", True))


def dark():
    """The screen goes dark and asks for no password."""
    if not desk.dark:
        desk.turn, desk.dark, desk.active, desk.refuses = desk.turn + 1, True, True, True
        close_all()


def wake():
    """An unlock, or the mouse on a dark screen. New sessions are allowed before GNOME says that it is open again."""
    if desk.dark:
        desk.turn, desk.dark = desk.turn + 1, False
        later(20, lambda: setattr(desk, "refuses", False))
        later(270, opened)


def opened():
    desk.active = desk.locked = False
    for bus in list(desk.buses):
        bus.emit("ActiveChanged", "/org/gnome/ScreenSaver", False)


def hang(ms):
    """The program that has the window is stuck for so long, as a browser is while it starts."""
    desk.stuck = clock.now + ms / 1000


def stop():
    """The button in the top bar."""
    close_all()


def sign_out():
    turn = desk.turn + 1
    buses, sessions = desk.buses, desk.sessions
    monitors = [m for m in desk.monitors if not m[0].startswith("Meta-")]
    for s in sessions:
        s.open = False
    desk.signed, desk.buses, desk.turn, desk.monitors = False, [], turn, monitors
    desk.locked = desk.dark = desk.active = desk.refuses = False
    desk.down.clear()
    for bus in buses:
        if bus.gone:
            bus.gone()


def sign_in():
    desk.signed = True


# ── the helper, as the host drives it ──

class View(serve.Serve):
    def __init__(self, dry=False, **config):
        super().__init__(dry, False, False)
        GLib.timeout_add(2000, self._look)  # as `run` does
        self.steer(**config)

    def tell(self, **command):
        self._line(json.dumps(command).encode())

    def steer(self, **config):
        self.tell(**{"t": "config", "codec": "h264", "source": {"kind": "display"}, "fps": 15, "bitrateKbps": 1000, **config})

    def ev(self, k, **event):
        self.tell(t="input", ev={"k": k, **event})

    def text(self, s, then_return=False):
        self.ev("text", s=s)
        if then_return:
            self.ev("key", key="Return")

    def last(self):
        return self.out.said[-1]

    def notices(self):
        """Every sentence about the keys, once for each time it was said."""
        seen = [o.get("notice") for o in self.out.said]
        return [n for i, n in enumerate(seen) if n and (i == 0 or seen[i - 1] != n)]


def typed():
    return "".join(c for _taken, c in desk.keys)


def fresh():
    """Another machine: signed in, open, nothing pending."""
    GLib.timers.clear()
    GLib.wrong.clear()
    desk.__init__()
