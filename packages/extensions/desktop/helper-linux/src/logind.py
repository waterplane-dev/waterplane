"""Who is signed in at the machine's own screen, from systemd-logind."""

import os

from gi.repository import Gio, GLib

L1 = "org.freedesktop.login1"
MANAGER = ("/org/freedesktop/login1", L1 + ".Manager")


def _call(path, iface, method, sig=None, *args):
    bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, None)
    body = GLib.Variant(sig, args) if sig else None
    return bus.call_sync(L1, path, iface, method, body, None, Gio.DBusCallFlags.NONE, 3000, None).unpack()


def session():
    """This user's graphical session as logind describes it (Id, Type, State, LockedHint, …), or None: nobody
    is signed in at the screen."""
    try:
        user = _call(*MANAGER, "GetUser", "(u)", os.getuid())[0]
        sid, path = _call(user, "org.freedesktop.DBus.Properties", "Get", "(ss)", L1 + ".User", "Display")[0]
        found = _call(path, "org.freedesktop.DBus.Properties", "GetAll", "(s)", L1 + ".Session")[0] if sid else {}
        return found if found.get("Type") in ("wayland", "x11") else None  # else it is an ssh login
    except GLib.Error:
        return None


def unlock(sid):
    """What `loginctl unlock-session` does. Any program of this user may; GNOME then lifts its lock screen."""
    _call(*MANAGER, "UnlockSession", "(s)", sid)
