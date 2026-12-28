"""wp-desktop for Linux: `serve`, `probe`, `unlock`, `windows`, `whoami`, `request`, `version`. The contract is
helper/PROTOCOL.md, kept by a Mac helper in Swift and a Windows one in C# as well."""

import json
import os
import sys
import time

import gi

gi.require_version("Gst", "1.0")
from gi.repository import GLib, Gst  # noqa: E402

Gst.init(None)

import desktop  # noqa: E402
import logind  # noqa: E402
from serve import Serve  # noqa: E402
from words import NOBODY, WHOLE  # noqa: E402


def unlock():
    """Lifts the lock screen, as `loginctl unlock-session` does. The host asks for it only on a person's tap."""
    who = logind.session()
    if not who:
        return {"ok": False, "reason": NOBODY}
    try:
        logind.unlock(who["Id"])
    except GLib.Error as e:
        return {"ok": False, "reason": "The desktop did not unlock: %s." % e.message.rstrip(".")}
    for _ in range(40):
        if not (logind.session() or {}).get("LockedHint"):
            return {"ok": True}
        time.sleep(0.1)
    return {"ok": False, "reason": "The desktop was asked to unlock and is still locked."}


def main(argv):
    flags = {a for a in argv if a.startswith("--")}
    words = [a for a in argv if not a.startswith("--")]
    command, me = words[0] if words else "", os.getpid()
    if command == "serve":
        Serve("--dry-input" in flags, "synthetic" in words, "--no-capture" in flags).run()
    elif command == "probe":
        print(json.dumps(desktop.probe("--no-capture" in flags)))
    elif command == "unlock":
        print(json.dumps(unlock()))
    elif command == "windows":
        print(json.dumps({"windows": [], "reason": WHOLE}))
    elif command == "whoami":
        print(json.dumps({"pid": me, "ppid": os.getppid(), "responsiblePid": me, "responsibleSelf": True, "disclaimed": "",
                          "path": os.path.abspath(sys.argv[0])}))
    elif command == "request":  # nothing to ask: Linux has no such grant
        kinds = [k for k in words[1:]] or ["screen", "accessibility"]
        if any(k not in ("screen", "accessibility") for k in kinds):
            sys.exit("wp-desktop: request: expected screen or accessibility")
        print(json.dumps({"dry": "--dry-request" in flags, "responsibleSelf": True,
                          **{k: {"already": True, "asked": False, "granted": True} for k in kinds}}))
    elif command == "version":
        print(desktop.VERSION)
    else:
        sys.stderr.write("wp-desktop: usage: serve | probe | unlock | windows | whoami | request | version\n")
        sys.exit(2)


main(sys.argv[1:])
