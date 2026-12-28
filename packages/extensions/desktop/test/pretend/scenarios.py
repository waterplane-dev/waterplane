"""What the Linux helper must do at a desktop that somebody else uses too (R-desktop-031), against the pretended GNOME of
world.py. Each function is one test; `linux-helper.test.mjs` runs them all: one line of JSON each."""

import inspect
import json
import random
import sys
import traceback

import world
from world import GLib, View, advance, dark, desk, fresh, hang, keys, lock, plug, scale, sign_in, sign_out, stop, typed, wake

ENDED, CUT, LACKS = "ended at the desktop itself", "cut off there", "Not all of it was typed"


def running(**config):
    v = View(**config)
    advance(3000)
    assert v.last()["state"] == "running" and v.out.frames, v.last()
    return v


def is_ended(v):
    return v.last().get("ended") is True and ENDED in v.last()["reason"]


# ── ended, locked, dark ──

def a_stop_at_the_machine_is_never_undone():
    def config_before_it_is_told(v):
        advance(400)
        v.steer(cursor=False)

    def lock_and_unlock_later(v):
        advance(900)
        lock()
        advance(60_000)
        wake()

    for before, after in ((None, None), (scale, None), (None, config_before_it_is_told), (None, lock_and_unlock_later)):
        fresh()
        v = running()
        if before:
            before()
            advance(2000)
        n = len(desk.sessions)
        stop()
        if after:
            after(v)
        advance(10_000)
        assert is_ended(v) and len(desk.sessions) == n, (before, after, v.last(), len(desk.sessions) - n)


def another_display_asked_for_while_it_is_unclear_why_the_view_ended():
    plug([world.MONITOR, ("DP-2", 1280, 720)])
    v = running()
    second = next(d["id"] for d in v.found.displays() if d["connector"] == "DP-2")
    dark()
    advance(200)
    v.steer(source={"kind": "display", "id": second})
    advance(3000)
    assert v.last()["state"] == "running" and v.last()["srcWidth"] == 1280, v.last()


def a_lock_is_told_and_the_picture_is_back_after_the_unlock():
    v = running()
    lock()
    advance(3000)
    assert v.last().get("locked") and v.last().get("noInput"), v.last()
    wake()
    advance(3000)
    assert v.last()["state"] == "running", v.last()


def a_dark_screen_is_woken():
    v = running()
    dark()
    advance(4000)
    assert v.last()["state"] == "running" and not desk.dark, v.last()


# ── monitors ──

def a_change_of_the_monitors_brings_the_picture_back():
    def there_and_back():
        scale()
        advance(100)
        scale()

    def pulled_and_another_one_plugged_in():
        plug([("HDMI-1", 1280, 720)])

    for change in (scale, there_and_back, pulled_and_another_one_plugged_in):
        fresh()
        v = running()
        change()
        advance(3000)
        frames = v.out.frames
        advance(1000)
        assert v.last()["state"] == "running" and v.out.frames > frames, (change.__name__, v.last(), v.out.frames - frames)


def without_a_monitor_two_views_share_one_and_move_to_a_real_one():
    plug([])
    first, second = running(), running()
    assert [m[0] for m in desk.monitors] == ["Meta-1"], desk.monitors
    plug([*desk.monitors, world.MONITOR])
    advance(3000)
    assert [m[0] for m in desk.monitors] == ["DP-1"], desk.monitors
    for v in (first, second):
        frames = v.out.frames
        advance(1000)
        assert v.last()["state"] == "running" and v.out.frames > frames


# ── mouse and keys ──

def a_finger_lifted_just_after_the_monitors_changed_lets_the_button_up():
    for monitors in ([world.MONITOR], []):  # a virtual one is recorded by its place, and nothing is pressed there until that is sure
        fresh()
        plug(monitors)
        running()
        v = running()
        v.ev("down", b="l", x=.2, y=.2)
        advance(100)
        assert desk.down
        plug([*desk.monitors, ("DP-2", 1280, 720)])
        advance(100)
        v.ev("up", b="l", x=.5, y=.5)
        advance(3000)
        assert not desk.down


def control_switched_off_lets_go_and_types_no_more():
    v = running()
    v.ev("down", b="l", x=.2, y=.2)
    v.text("x" * 2000)
    advance(300)
    v.ev("up", b="l", x=.6, y=.6)  # waits behind the text
    v.tell(t="drop")
    n = len(typed())
    advance(5000)
    assert not desk.down and 0 < n == len(typed()) and CUT in v.notices()[-1]


def taps_on_the_old_picture_are_not_pressed_on_the_new_one():
    def a_new_scale_that_takes_a_while():
        scale()
        desk.refuses = True
        GLib.timeout_add(2000, lambda: setattr(desk, "refuses", False))

    for change in (dark, a_new_scale_that_takes_a_while):
        fresh()
        v = running()
        change()
        advance(300)
        v.ev("scroll", x=.5, y=.5, dx=0, dy=20)
        for _ in range(3):
            advance(110)
            v.ev("click", b="l", x=.5, y=.5, n=1)
        advance(4000)
        assert v.last()["state"] == "running" and desk.clicks == 0, (change.__name__, desk.clicks)


def one_character_the_layout_lacks_is_all_that_a_hardware_keyboard_loses():
    v = running()
    for c in "das ist naïv, bitte":
        v.text(c)
        advance(150)
    v.ev("key", key="Return")
    advance(500)
    assert typed() == "das ist nav, bitte⏎" and len(v.notices()) == 1 and LACKS in v.notices()[0], (typed(), v.notices())


def a_text_the_layout_lacks_is_refused_whole_and_so_is_its_return():
    for slow in ({}, {"CurrentKeymap": .35}):
        fresh()
        v = running()
        desk.slow = slow
        v.text("Straße naïv", then_return=True)
        desk.slow = {}
        advance(1000)
        assert typed() == "" and LACKS in v.last()["notice"], (typed(), v.last())
        v.text("Strasse", then_return=True)
        advance(1000)
        assert typed() == "Strasse⏎" and "notice" not in v.last(), (typed(), v.last())


def a_letter_with_an_accent_stays_behind_the_keys_before_it():
    layout = keys.read("us")
    layout.syms.update({0xFE50: 0, 0xFE51: 0, 0xFE52: 0})  # the dead keys that a German one has
    layout.__dict__.pop("typeable", None)
    try:
        s = "Crème brûlée, Café 4x"
        v = running()
        v.text(s, then_return=True)
        advance(3000)
        assert typed() == s + "⏎", typed()
        for c in "Crêpé":  # a hardware keyboard over a link that hands them over all at once
            v.ev("key", key=c)
        advance(3000)
        assert typed() == s + "⏎Crêpé", typed()
        for ms in (120, 300, 500):
            v.text("abc")
            hang(ms)
            v.text("é")
            advance(3000)
            assert typed().endswith("abcé"), (ms, typed()[-6:])
        n = len(typed())
        advance(5000)
        v.text("é")
        advance(5)
        assert len(typed()) == n + 1, "one alone waits for nothing"
    finally:
        for sym in (0xFE50, 0xFE51, 0xFE52):
            del layout.syms[sym]
        layout.__dict__.pop("typeable", None)


def caps_lock_never_turns_a_text_round():
    v = running()  # already on
    desk.caps = True
    v.text("Geheim42x", then_return=True)
    advance(500)
    assert typed() == "Geheim42x⏎" and not desk.caps and "Caps Lock" in v.last()["notice"], (typed(), v.last())
    fresh()  # sent before the screen is awake
    desk.caps = True
    dark()
    v = View()
    v.text("Geheim42x", then_return=True)
    advance(4000)
    assert typed() == "Geheim42x⏎" and not desk.caps, typed()
    fresh()  # pressed at the machine during a text, with two more behind it
    v = running()
    v.text("a" * 1000)
    advance(1000)
    desk.caps = True
    v.text("Bc")
    advance(1200)
    v.text("De")
    advance(4000)
    assert typed().endswith("BcDe") and not desk.caps, typed()[-6:]


def a_text_that_is_cut_off_has_no_hole_and_is_told():
    def nothing_answers(_v):
        desk.fail.add("GetCurrentState")
        scale()

    def a_display_that_is_gone(v):
        v.steer(source={"kind": "display", "id": 1})

    def by(fn):
        return lambda _v: fn()

    long = "".join(chr(97 + i % 26) for i in range(1500))
    for cut in (by(dark), by(lock), by(stop), nothing_answers, a_display_that_is_gone):
        fresh()
        v = running()
        v.text(long)
        advance(800)
        cut(v)
        advance(5000)
        assert 0 < len(typed()) < len(long) and long.startswith(typed()) and CUT in " ".join(v.notices()), (cut, len(typed()), v.notices())
    fresh()
    v = running()  # the helper's own new session loses nothing
    v.text(long)
    advance(800)
    scale()
    advance(9000)
    assert typed() == long, len(typed())


def dry_input_presses_nothing():
    v = View(dry=True)
    advance(3000)
    desk.caps = True
    v.text("hello")
    v.ev("click", b="l", x=.5, y=.5, n=1)
    advance(500)
    assert desk.caps and not typed() and not desk.clicks


# ── anything, in any order ──

def whatever_happens_the_view_says_what_is_true_and_nothing_stays_pressed():
    start = {"lock": lock, "dark": dark, "wake": wake, "stop": stop, "scale": scale, "out": sign_out,
             "monitor": lambda: plug([*desk.monitors, ("DP-%d" % (len(desk.monitors) + 1), 1280, 720)])}
    for seed in range(600):
        fresh()
        rnd, trail, v, held = random.Random(seed), [], View(), False
        gaps = (5, 20, 60, 120, 250, 500) if seed % 2 else (40, 350, 600, 1100, 1700, 2500, 7000)
        for _ in range(14):
            advance(rnd.choice(gaps))
            what = rnd.choice(("text", "text", "long", "down", "up", "scroll", "config", "drop", "in", "in", "scale", "scale", *start))
            ended = is_ended(v)
            trail.append(what)
            if what in ("text", "long"):
                v.text("Ab" * (3 if what == "text" else 400), then_return=True)
            elif what in ("down", "up"):
                held = what == "down"
                v.ev(what, b="l", x=.4, y=.4)
            elif what == "scroll":
                v.ev("scroll", x=.5, y=.5, dx=0, dy=9)
            elif what == "config":
                v.steer(cursor=rnd.random() < .5)
            elif what == "drop":
                v.tell(t="drop")
                n = len(typed())
                advance(300)
                assert len(typed()) == n and not desk.down, (seed, trail)
                held = False
            elif what == "in":
                sign_in()
            elif desk.signed and (what != "scale" or v.source and v.source.pipe and desk.monitors):
                start[what]()
            assert not ended or is_ended(v), ("shown again after the stop", seed, trail)
        sign_in()
        wake()
        advance(45_000)
        frames = v.out.frames
        advance(1000)
        assert is_ended(v) or v.last()["state"] == v.state == "running" and v.out.frames > frames, (seed, trail, v.last())
        assert "notice" not in v.last() and not v.hand.steps and (held or not desk.down), (seed, trail, v.last())
        assert not GLib.wrong, (seed, trail, GLib.wrong)


def main():
    tests = [f for name, f in inspect.getmembers(sys.modules[__name__], inspect.isfunction)
             if f.__module__ == __name__ and not inspect.signature(f).parameters and name not in ("main", "running")]
    for f in sorted(tests, key=lambda f: f.__code__.co_firstlineno):
        fresh()
        error = None
        try:
            f()
            assert not GLib.wrong, GLib.wrong
        except Exception:
            error = traceback.format_exc(limit=-2)
        print(json.dumps({"name": f.__name__.replace("_", " "), "error": error}), flush=True)


main()
