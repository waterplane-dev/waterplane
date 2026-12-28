"""The mouse and keyboard: phone gestures in, single presses out, in order (helper/PROTOCOL.md, "Input").
With `--dry-input` nothing is pressed: the same lines as the Mac's helper say what would have been."""

import collections
import json
import math
import time
import unicodedata

from gi.repository import GLib

from keys import CAPS, FLAGS, LEVEL3, MODS, NAMED, SHIFT, US_CODES
from records import say
from words import CAPS_OFF, Trouble, untyped

BUTTONS = {"l": (0x110, "leftMouse"), "r": (0x111, "rightMouse"), "m": (0x112, "otherMouse")}
TEXT_MAX = 4096
LETTER_MS = 2  # between two characters, so an input method behind the window keeps up
# Before a letter made with a dead key. Programs take such a one at once, but the keys before it from a queue.
COMPOSED_MS = 80
STUCK_MS = 600  # and when nothing was painted since those keys: the program may be stuck, or show no typing
SETTLE_MS = 10  # between two looks at that
WAIT_MS = 50  # between two looks whether there is a session with the desktop again
LIFT_MS = 200  # a scroll with no more to come: the fingers left (GTK flings on if told within 150)


class Hand:
    def __init__(self, dry, tell):
        self.dry, self.tell, self.steps, self.timer, self.lifting = dry, tell, collections.deque(), None, None
        self.held, self.down = None, set()  # the button the phone holds; the ones that are down at the desktop
        self.lowered = self.pressed = float("-inf")  # when Caps Lock was last switched off; the last key or button

    def take(self, ev, device, layout, size):
        """One event. ValueError: not a valid event, for the log. Trouble: a sentence for the person."""
        kind = ev.get("k")
        mods = [m for m in dict.fromkeys(MODS[x] for x in ev.get("mods") or [] if x in MODS)]
        at = self._point(ev) if kind in ("move", "down", "up", "click", "scroll") else None
        px = (at[0] * size[0], at[1] * size[1]) if at else (0.0, 0.0)
        steps = []

        def button(name, down, clicks):
            code, what = BUTTONS[name]
            self._note("%s%s" % (what, "Down" if down else "Up"), px, "button=%s clicks=%d" % (name, clicks))
            steps.append(("button", code, down))

        if at:
            steps.append(("motion",) + at)
        if kind == "move":
            self._note("mouseDragged" if self.held else "mouseMoved", px)
        elif kind in ("down", "up"):
            name = self._button(ev)
            self.held = name if kind == "down" else None
            self._with(mods, steps, lambda: button(name, kind == "down", 1))
        elif kind == "click":
            name, n = self._button(ev), ev.get("n")
            self._note("mouseMoved", px)
            count = min(3, max(1, n if isinstance(n, int) else 1))
            self._with(mods, steps, lambda: [button(name, down, i + 1) for i in range(count) for down in (True, False)])
        elif kind == "scroll":
            dx, dy = self._number(ev, "dx", 0.0), self._number(ev, "dy", 0.0)
            self._note("scrollWheel", px, "wheel=%d,%d" % (round(-dy), round(-dx)))
            self._with(mods, steps, lambda: steps.append(("scroll", dx, dy, False)))
        elif kind == "key":
            self._key(ev.get("key"), mods, layout, steps)
        elif kind == "text":
            self._text(ev.get("s"), layout, steps)
        else:
            raise ValueError("unknown input kind %s" % kind)
        if not self.dry and device and (kind == "text" or self.steps or kind == "up" and self.down or device.ready()):
            self._play(steps, device)
            if kind == "scroll":
                self._lift(device)

    # ── reading an event ──

    def _number(self, ev, k, dflt=None):
        v = ev.get(k, dflt)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
            raise ValueError("%s needs a finite %s" % (ev.get("k"), k))
        return float(v)

    def _point(self, ev):
        x, y = self._number(ev, "x"), self._number(ev, "y")
        if not (-0.05 <= x <= 1.05 and -0.05 <= y <= 1.05):
            raise ValueError("%s needs x,y in 0..1" % ev.get("k"))
        return min(1.0, max(0.0, x)), min(1.0, max(0.0, y))

    def _button(self, ev):
        name = ev.get("b", "l")
        if name not in BUTTONS:
            raise ValueError("%s: b must be l, r or m" % ev.get("k"))
        return name

    # ── building the presses ──

    def _with(self, mods, steps, body):
        steps += [("keysym", m, True) for m in mods]
        body()
        steps += [("keysym", m, False) for m in reversed(mods)]

    def _stroke(self, level, sym, steps):
        # The desktop finds Shift or AltGr for a symbol by itself, but not the two together.
        self._with([LEVEL3, SHIFT] if level == 3 else [], steps,
                   lambda: steps.extend([("keysym", sym, True), ("keysym", sym, False)]))

    def _key(self, name, mods, layout, steps):
        if name in NAMED:
            strokes = [(0, NAMED[name])]
        elif isinstance(name, str) and len(name) == 1:
            strokes = layout.strokes(name)
        else:
            raise ValueError("key: unknown key %s" % name)
        if strokes and strokes[0][0]:
            mods = [m for m in mods if m != SHIFT]  # the character already says so
        flags = sum(FLAGS[m] for m in mods)
        code = None if strokes else US_CODES.get(name.lower())
        if not strokes and (code is None or not mods):
            raise Trouble(untyped(layout.name))
        for what in ("keyDown", "keyUp"):
            self._note(what, (0.0, 0.0), "key=0x%02x" % (code if strokes is None else strokes[-1][1]), flags)
        if strokes:
            if name not in NAMED and not set(mods) - {SHIFT}:
                steps.append(("lower",))
            if len(strokes) > 1:
                steps.append(("settle",))
            self._with(mods, steps, lambda: [self._stroke(level, sym, steps) for level, sym in strokes])
        else:  # a shortcut on a layout without Latin letters: by the key's place
            self._with(mods, steps, lambda: steps.extend([("keycode", code, True), ("keycode", code, False)]))

    def _text(self, s, layout, steps):
        if not isinstance(s, str) or not s:
            raise ValueError("text needs a non-empty s")
        if len(s) > TEXT_MAX:
            raise ValueError("text longer than %d characters" % TEXT_MAX)
        typed = [(ch, layout.strokes(ch)) for ch in unicodedata.normalize("NFC", s)]
        if any(strokes is None for _ch, strokes in typed):  # all or nothing: half a password looks whole
            raise Trouble(untyped(layout.name))
        for what in ("keyDown", "keyUp"):
            self._note(what, (0.0, 0.0), "text=%s units=%d" % (json.dumps(s, ensure_ascii=False), len(s)))
        steps.append(("lower",))
        for _ch, strokes in typed:
            if len(strokes) > 1:
                steps.append(("settle",))
            for level, sym in strokes:
                self._stroke(level, sym, steps)
            steps.append(LETTER_MS)

    # ── pressing ──

    def _note(self, what, px, extra="", flags=0):
        if self.dry:
            say(("dry-input: %s x=%.1f y=%.1f flags=0x%x %s" % (what, px[0], px[1], flags, extra)).rstrip())

    def _lower(self, device):
        """Caps Lock off, or the letters come out in the other case: the desktop presses its keys as they are.
        Asked when the typing begins, since a text may have waited for the screen or behind another one."""
        now = time.monotonic()
        if now - self.lowered > 1 and device.caps():  # GNOME takes a moment to say that it is off
            self.lowered = now
            device.keysym(CAPS, True)
            device.keysym(CAPS, False)
            self.tell(CAPS_OFF)

    def _settled(self, device):
        """The program has most likely taken every key up to now. No program says so; time and the picture hint at it."""
        since = time.monotonic() - self.pressed
        return since * 1000 >= (COMPOSED_MS if device.painted > self.pressed else STUCK_MS)

    def _play(self, steps, device):
        """Everything goes through one queue, so a click after a long text waits for the text."""
        self.steps.extend((device, s) for s in steps)
        if self.timer is None:
            self._drain()

    def _drain(self):
        self.timer = None
        while self.steps:
            device, step = self.steps[0]
            if not device.ready():  # what is left is typed when the picture is back, or `drop` says it was not
                self.timer = GLib.timeout_add(WAIT_MS, self._drain)
                break
            if step == ("settle",) and not self._settled(device):
                self.timer = GLib.timeout_add(SETTLE_MS, self._drain)
                break
            self.steps.popleft()
            if isinstance(step, int):
                self.timer = GLib.timeout_add(step, self._drain)
                break
            if step[0] == "settle":
                continue
            if step[0] == "lower":
                self._lower(device)
                continue
            if step[0] == "button":
                (self.down.add if step[2] else self.down.discard)(step[1])
            if step[0] in ("button", "keysym", "keycode"):
                self.pressed = time.monotonic()
            getattr(device, step[0])(*step[1:])
        return False

    def _lift(self, device):
        if self.lifting:
            GLib.source_remove(self.lifting)

        def lift():
            self.lifting = None
            if device.ready():  # else it would wait in the queue, and every tap on the old picture behind it
                self._play([("scroll", 0.0, 0.0, True)], device)
            return False
        self.lifting = GLib.timeout_add(LIFT_MS, lift)

    def drop(self):
        """The source is gone, and with it every key still to come. True: there were some."""
        cut = any(not isinstance(step, int) and step[0] in ("keysym", "keycode") for _device, step in self.steps)
        self.steps.clear()
        self.held, self.down = None, set()
        for t in (self.timer, self.lifting):
            if t:
                GLib.source_remove(t)
        self.timer = self.lifting = None
        return cut

    def let_go(self, device):
        """Control was switched off: nothing more is typed, and a button that is down comes up."""
        down, cut = self.down, self.drop()
        for code in down:
            device.button(code, False)
        return cut
