"""Stand-ins for what the Linux helper takes from GLib, Gio and GStreamer, with a clock that only `advance` moves:
a minute passes in a moment, and nothing here touches a desktop."""

import itertools
import time


class clock:
    now = 1000.0


time.monotonic = lambda: clock.now
time.monotonic_ns = lambda: int(clock.now * 1e9)


class Answer:
    def __init__(self, *value):
        self.value = value

    def unpack(self):
        return self.value


class GLib:
    PRIORITY_HIGH, PRIORITY_DEFAULT, PRIORITY_HIGH_IDLE = -100, 0, 100
    timers, ids, wrong = {}, itertools.count(1), []  # `wrong`: what GLib would only have complained about in a log

    class IOCondition:
        IN = HUP = ERR = 1

    class MainLoop:
        pass

    class Error(Exception):
        def __init__(self, message):
            super().__init__(message)
            self.message = message

    class Variant:
        def __init__(self, _signature, value):
            self.value = value

        def unpack(self):
            return self.value

    @classmethod
    def timeout_add(cls, ms, fn, *args, **_priority):
        n = next(cls.ids)
        cls.timers[n] = [clock.now + ms / 1000, n, ms, fn, args]
        return n

    @classmethod
    def idle_add(cls, fn, *args, **_priority):
        return cls.timeout_add(0, fn, *args)

    @classmethod
    def source_remove(cls, n):
        if cls.timers.pop(n, None) is None:
            cls.wrong.append("removed a timer that was gone")


def advance(ms):
    """Let this much time go by, with every timer that falls due in it."""
    end = clock.now + ms / 1000
    while True:
        due = min((t for t in GLib.timers.values() if t[0] <= end + 1e-9), default=None, key=lambda t: t[:2])
        if due is None:
            break
        clock.now = max(clock.now, due[0])
        try:
            again = due[3](*due[4])
        except Exception as e:  # GLib prints it and forgets the timer
            GLib.wrong.append("%s in a timer: %s" % (type(e).__name__, e))
            again = False
        if again and due[1] in GLib.timers:
            due[0] = clock.now + max(1, due[2]) / 1000
        else:
            GLib.timers.pop(due[1], None)
    clock.now = max(clock.now, end)


class Gio:
    class DBusCallFlags:
        NONE = 0

    class DBusSignalFlags:
        NONE = 0

    class BusNameWatcherFlags:
        NONE = 0

    class SettingsSchemaSource:
        @staticmethod
        def get_default():
            return None

    @staticmethod
    def bus_watch_name_on_connection(bus, _name, _flags, _up, gone):
        bus.gone = gone
        return bus

    @staticmethod
    def bus_unwatch_name(bus):
        bus.gone = None


class Gst:
    parse_launch = None  # world.py

    class State:
        NULL, PLAYING = 1, 4

    class FlowReturn:
        OK = 0
