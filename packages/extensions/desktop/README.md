# Live desktop

Watch this computer's screen live on your phone, as video. If you allow it, you can also click and type into it from the phone. Use it to check on something running on the desktop, or to reach an app that has no phone version.

It works on a Mac, on Linux with the GNOME desktop (Ubuntu and Fedora come with it), or on Windows with waterplane running inside WSL. It is experimental and off by default. On a Mac you must give the helper program Screen Recording permission (and Accessibility for control) in System Settings, Privacy and Security. A helper update can reset those permissions. Linux and Windows ask for no permission.

On Linux somebody has to be signed in to the desktop: switch on automatic login if the computer should be reachable after a restart. If its screen is locked, the phone says so and, with control on, can unlock it.

## Where to find it
- **Home menu, "Remote desktop"** — opens the live view.
- **Session menu, "Remote desktop"** — opens the live view as a tab in the session's header, next to Claude and Shell.
- **Live view** — pick Touch, Trackpad or View only, go fullscreen, take a screenshot (into the repo's gallery, or into the desktop's own clipboard), and see how much data the video uses.

## Settings
- **Let the phone control this desktop** — off by default. Off means the phone can only watch. On means clicks and keys from the phone reach every app on the desktop, with the same trust as typing into a session. Find it in Settings, Tools and diagnostics, plugins, Live desktop.

## For developers

Watch this desktop's screen live from the phone as H.264 video, on the same connection as every
session, and, if you turn it on, click and type into it. Off by default; control is a second switch
that is also off by default and is enforced on the host, not hidden on the phone.

**Experimental.** Releases ship it off by default (`deploy/ship.json`; the helper sources travel with it, built on first use): switch it on in Settings › Desktops and connection › plugins.

- **macOS:** in use by its author. A small Swift helper (`helper/`, ScreenCaptureKit and
  VideoToolbox) is compiled on first use. macOS ties Screen Recording and Accessibility to the
  helper's signature, so an update that changes the helper's source rebuilds it and you grant both
  again; the setup checklist says when.
- **Windows (host in WSL):** verified working by its author. A small C# helper (`helper-win/`, GDI
  capture and Media Foundation) is compiled on first use by the `csc.exe` Windows already carries,
  so there is nothing to install and no permission to grant.
- **Linux (GNOME 50 on Ubuntu 26.04):** tested in a virtual machine only. A small Python helper (`helper-linux/`, PipeWire and
  GStreamer) is packed on first use from what a desktop install already has. It uses the graphics
  chip's H.264 encoder, or a software one after `sudo apt install gstreamer1.0-plugins-ugly`; with
  neither it sends still pictures and says so. GNOME lets a program type only what the active keyboard
  layout has, and shows it whole displays, never single windows. KDE, other desktops and X11 sessions
  are not supported.
- **Native Windows (host not in WSL):** not supported yet; the helper is built through WSL interop, so
  there is no Live desktop there. Run the host in WSL to use it.

No codec is bundled: encoding uses the operating system's encoder, decoding the browser's WebCodecs.
How it works and what is still unverified: [`docs/notes/desktop.md`](../../../docs/notes/desktop.md).
Wire contract between host and helper: [`helper/PROTOCOL.md`](helper/PROTOCOL.md).
