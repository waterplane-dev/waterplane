"""Every sentence the Linux helper says to a person, in one place, and the error that carries one."""
import shutil


class Trouble(Exception):
    """Why there is no picture, as a sentence. `waits`: no failure, the picture comes by itself once somebody
    is signed in. `locked`: once the lock screen is lifted, and the phone can offer that. `ended`: a person at
    the desktop decided it. `run`: a command for the desktop's own shell that mends it."""

    def __init__(self, sentence, locked=False, waits=False, ended=False, run=None):
        super().__init__(sentence)
        self.sentence, self.locked, self.waits, self.ended, self.run = sentence, locked, waits or locked, ended, run


LOCKED = "The desktop is locked, so GNOME sends no picture of it."
NOBODY = ("Nobody is signed in at the desktop. The picture comes by itself after a sign-in there. To skip that "
          "after a restart, turn on automatic login in the desktop's Settings › System › Users.")
NOT_SUPPORTED = ("This desktop (%s) lets no program see its screen without a click at the machine. "
                 "It works with GNOME, the desktop that Ubuntu and Fedora come with.")
NO_CAPTURE = "Screen capture is switched off for this run."
NO_VIDEO = "This desktop has no video encoder, so it sends stills."
NO_PIPEWIRE = "GStreamer on this desktop cannot read the screen."
SILENT = "GNOME accepted the request but sent no picture. Open the view again."
ENDED = "The view was ended at the desktop itself."
GONE = "That display is not connected to the desktop any more. Pick another one under quality."
CUT_OFF = "The text you had sent was cut off there."
NOT_TYPED = "The text you just sent was not typed."
CAPS_OFF = "Caps Lock was on at the desktop. It is off now, so your text arrives as you typed it."
WHOLE = "GNOME tells no program which windows are open, so the picture is always a whole display."


def untyped(layout):
    """Said without naming the characters: it may be a password. Not "nothing": a long text comes in parts."""
    return ("Not all of it was typed: the desktop's %s layout lacks some of those characters. Add one that has them "
            "in its Settings › Keyboard, then switch to it." % layout)


def install(package):
    """The command that brings a missing part, where its name is the one we know (Ubuntu, Debian)."""
    return "sudo apt install " + package if shutil.which("apt") else None


def video():
    return install("gstreamer1.0-plugins-ugly")


def unanswered(error):
    """A call to the desktop failed or timed out: a busy moment, so it is asked again."""
    return Trouble("The desktop did not answer: %s." % error.message.rstrip("."), waits=True)
