"""Which desktop is signed in, and what `probe` says about it."""

import os
import time

from gi.repository import Gio, GLib

import logind
from encode import video_encoders
from gnome import RD, SC, Gnome
from words import LOCKED, NO_CAPTURE, NO_VIDEO, NOBODY, NOT_SUPPORTED, WHOLE, Trouble, unanswered, video

VERSION = "0.1.0"
STARTING_S = 20  # as long GNOME may take from the sign-in until it answers


def _bus():
    """A connection of our own: GNOME ends this user's bus when somebody signs out, and a new sign-in is on
    a new one. GLib ends the whole program with its shared connection, unless that is told not to."""
    shared = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    shared.set_exit_on_close(False)
    flags = Gio.DBusConnectionFlags.AUTHENTICATION_CLIENT | Gio.DBusConnectionFlags.MESSAGE_BUS_CONNECTION
    own = Gio.DBusConnection.new_for_address_sync(Gio.dbus_address_get_for_bus_sync(Gio.BusType.SESSION, None), flags, None, None)
    return own, shared


def _owned(bus, name):
    return bus.call_sync("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "NameHasOwner",
                         GLib.Variant("(s)", (name,)), None, Gio.DBusCallFlags.NONE, 3000, None).unpack()[0]


def find():
    """The signed-in desktop of this user, or the Trouble that says why there is none to show."""
    # A host that systemd starts at boot has neither; both live where logind put this user's session.
    runtime = os.environ.setdefault("XDG_RUNTIME_DIR", "/run/user/%d" % os.getuid())
    os.environ.setdefault("DBUS_SESSION_BUS_ADDRESS", "unix:path=%s/bus" % runtime)
    who = logind.session()
    if who is None:
        raise Trouble(NOBODY, waits=True)
    try:
        bus, shared = _bus()
        if _owned(bus, SC) and _owned(bus, RD):
            return Gnome(bus, shared)
    except GLib.Error:
        pass
    if who.get("State") == "closing" or time.monotonic() - who["TimestampMonotonic"] / 1e6 < STARTING_S:
        raise Trouble(NOBODY, waits=True)
    # Waits too: from here a GNOME that is just ending looks the same.
    raise Trouble(NOT_SUPPORTED % (who.get("Desktop") or who["Type"]), waits=True)


def system():
    try:
        with open("/etc/os-release", encoding="utf-8") as f:
            named = dict(line.rstrip("\n").split("=", 1) for line in f if "=" in line)
        return named.get("PRETTY_NAME", "Linux").strip('"')
    except OSError:
        return "Linux"


def probe(no_capture):
    """Reads only. `screenRecording` means the signed-in desktop can be seen: Linux has no grant to give."""
    me = os.getpid()
    out = {"screenRecording": False, "accessibility": True, "os": system(), "helperVersion": VERSION, "pid": me,
           "responsiblePid": me, "responsibleSelf": True, "displays": [], "noWindows": WHOLE}
    if not video_encoders():
        out["noVideo"] = NO_VIDEO + (" For video, run this on it: " + video() if video() else "")
    try:
        if no_capture:
            raise Trouble(NO_CAPTURE)
        found = find()
        out["displays"] = [{k: d[k] for k in ("id", "width", "height", "scale", "main", "bounds")} for d in found.displays()]
        out["screenRecording"] = True
        if found.lock_state() == "locked":
            out["locked"], out["reason"] = True, LOCKED
    except Trouble as t:
        out["reason"], out["waits"] = t.sentence, t.waits
    except GLib.Error as e:
        out["reason"], out["waits"] = unanswered(e).sentence, True
    return out
