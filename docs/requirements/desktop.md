# desktop

All items: asked by the owner 2026-10-09, after NoMachine's
server had quietly stopped: "an additional video desktop live stream feature as plugin … integrated
kind of similar as the shell feature but also available on the main screen and with various options
to optimize for bandwidth". Owner chose view + control now, macOS host first.
Plan: `docs/analysis/desktop-stream-plan.md`; design and what is unverified: `docs/notes/desktop.md`.
Shipped, pending a check on a real phone and the owner's Screen Recording and Accessibility grants on the Mac.

### R-desktop-001 · shipped
The desktop's screen can be watched live from the phone as video. It ships as an extension and
works on the same connection as everything else.
- asked: 2026-10-09
- shipped: 7a9b776e, fecccccf, c823e072, 8d0998be, bb12fa16

### R-desktop-002 · shipped
The session header's segment offers Desktop next to Claude and Shell, once Desktop has been opened
from the ☰ menu; the tab's × takes it down again, and until then the header spends no room on it.
Desktop is there even when the session has no companion shell. When the desktop cannot be shown,
tapping it says why in words.
- asked: 2026-10-09; only-after-opened and the × asked
  2026-10-09: "only show that Desktop button after the user
  opened it from the menu … close the remote view with an x and then also hide that space
  consuming button"
- shipped: 426a2a13, 8d0998be

### R-desktop-003 · shipped
The home screen has a one-tap way into the live desktop, with no session needed.
- asked: 2026-10-09
- shipped: 426a2a13, 8d0998be

### R-desktop-004 · shipped
The desktop can be controlled from the phone: clicks, right clicks, drags, scrolling, keys with
modifiers, and typed text. There is a touch mode and a trackpad mode. Control stays off until it is
turned on in settings, and a view-only lock is available.
- asked: 2026-10-09
- shipped: c823e072, 8d0998be, bb12fa16

### R-desktop-005 · shipped
Bandwidth is the person's to choose, from presets (Auto, Data saver, Balanced, Sharp text, Stills)
or individual knobs: codec, resolution, frame rate, bitrate, quality, keyframe refresh, cursor,
source display or window, and streaming only the zoomed-in area. A still screen costs next to
nothing.
- asked: 2026-10-09
- shipped: 7a9b776e, c823e072, 8d0998be

### R-desktop-006 · shipped
The view shows what it costs: bitrate, frame rate, latency and megabytes used. An optional data cap
pauses the stream and says so. On cellular it starts in the saver preset and says it did.
- asked: 2026-10-09
- shipped: 8d0998be, bb12fa16

### R-desktop-007 · shipped
Watching the desktop never slows down the terminal or a prompt's delivery on the same connection.
The stream stops when nobody is watching, including when the app goes to the background.
- asked: 2026-10-09
- shipped: fecccccf, 8d0998be

### R-desktop-008 · shipped
macOS first (Windows since R-desktop-013). On other desktops, and from peer desktops, jobs or schedules, a live desktop is never
opened. Where it is unavailable, the phone says so in words.
- asked: 2026-10-09
- shipped: fecccccf, bb12fa16
### R-desktop-009 · shipped
The live desktop view has its own close button, a three-finger pan in every zoom mode and no always-visible launcher button; it reopens from the menu line. Its orange notice names each closed control gate with its own fix button.
- asked: 2026-10-10, 2026-10-09
- shipped: 20acdd54, 257eba0b

### R-desktop-010 · shipped
The desktop's own setup rows (helper, Screen Recording, Accessibility) sit in a system-level checklist in Settings, not in any repo's checklist.
- asked: 2026-10-09
- shipped: 1760f7f5


### R-desktop-011 · shipped
The live desktop view has a screenshot button, in the toolbar and on the picture in fullscreen, that
saves the whole desktop at full resolution (not the possibly zoomed or compressed stream picture) into
the session repo's `.claude/outbox/`, so it shows in the gallery. A receipt names where it went and opens it.
- asked: 2026-10-14 (owner)
- shipped: 39b5d688

### R-desktop-012 · shipped
A zoomed desktop view can be moved with a mouse, outside fullscreen and in it, without sending
anything to the desktop: an overview of the whole desktop in a corner whose outline is dragged (or
pressed to jump there), and a middle-button drag on the picture.
- asked: 2026-10-14 (owner)
- shipped: a0301548

### R-desktop-013 · shipped
The live desktop works on a Windows desktop whose host runs in WSL, as it does on the Mac: watch,
the same presets, and control behind the same switch. Nothing to install: the helper is compiled on
first use by the C# compiler Windows already carries. Where it cannot show the screen (the host
outside the signed-in session, a locked screen), the phone says so in words.
- asked: 2026-10-16 (owner, a marked screenshot of the Desktop button: "build the remote desktop thing also for windows")
- shipped: b61d0713
- verified: 2026-11-03 (owner, on their Windows machine: "verified working for me")
### R-desktop-014 · shipped
In the remote desktop view, keyboard input and shortcuts typed on the desktop are forwarded to the remote desktop, including in full screen.
- asked: 2026-10-14
- shipped: 7dc611f

### R-desktop-015 · shipped
Full screen fills the whole screen with the remote display; the top tabs bar is hidden there while the other two status bars stay visible.
- asked: 2026-10-14
- shipped: 0fb733d

### R-desktop-016 · shipped
The live desktop view has a focus toggle in its header that streams the front window.
- asked: 2026-10-16
- shipped: c25e0c06

### R-desktop-017 · shipped
The desktop strip shows how many agents run in parallel, amber past 10 and red past 30, with configurable marks. Past a mark the strip appears by itself and can be closed; tapping the count opens details with agent count over time and which sessions run how many agents, and tapping a session opens it.
- asked: 2026-10-17
- shipped: 5fb76a92, df902b7e


### R-desktop-018 · shipped
The desktop typing box adds no capital letter by itself (no auto-capital, autocorrect or spellcheck). A **protected** switch swaps it for a masked field kept in memory only — never the draft, never stored — and offers the contributed password fillers (a stored login), which fill the field and never type; the person still taps type.
- asked: 2026-10-21
### R-desktop-019 · shipped
Remote desktop full screen shows its controls only on demand behind a movable handle, and the Android system bars hide while in full screen.
- asked: 2026-10-21, 2026-10-21
- shipped: 629c0a4a

### R-desktop-020 · shipped
The separate screenshot button (menu "shot" and Settings door) is removed; the live desktop view's camera button is the one screenshot.
- asked: 2026-11-08
- shipped: 7832bdbe

### R-desktop-021 · shipped
On a desktop browser the device label reads as this device, not 'on this phone'.
- asked: 2026-11-12
- shipped: 9d10580f5, 54ebaf81b

### R-desktop-022 · shipped
The live desktop's screenshot button works whenever the live view does: when macOS refuses the host's own screenshot tool (node lost Screen Recording, as after a node upgrade), the desktop helper takes the picture with its own grant. When neither can, the receipt says which permission is missing in words, not the failed command.
- asked: 2026-11-24 (owner, marked screenshot of "could not create image from display")
- shipped: 8f9f99428

### R-desktop-023 · shipped
Beside the live desktop view's camera button, in the toolbar and in fullscreen, a second button takes the same full-resolution screenshot of the whole desktop into the desktop's own clipboard, never the watching device's. A line says it is there, or why not. R-desktop-020 (one place to take a screenshot, this view) still holds.
- asked: 2026-11-24 (owner, a screenshot of the view)

### R-desktop-024 · shipped
Zoomed into the live desktop, a pan or zoom never shows black where the picture has not arrived yet: every part shows the last picture seen there, and with "Mark old parts" (on by default) those parts are tinted until they are live again. "Load around the view" (on by default, under Crop to view) streams a margin around the screen, so a short pan shows live pixels at once and does not re-aim the stream.
- asked: 2026-12-06 (owner, screenshot of a zoomed view with black around the streamed crop)

### R-desktop-025 · shipped
"Keep the whole desktop live" (Quality, under Crop to view, OFF by default): while zoomed in, a second small stream of the whole desktop (about 1.5× the phone's width, two pictures a second, a few hundred kbit/s) keeps every part of the picture fresh, so a pan anywhere shows a current picture at once that then sharpens. It runs as its own helper with its own limit, so it never ends a view, and it never takes a click or key.
- asked: 2026-12-06 (owner, after R-desktop-024: "do the low res stream as option that is defaulting off")

### R-desktop-026 · shipped
A shortcut made of held modifiers and a digit or letter (⌘⇧5, ⌘⇧S) can be sent from the live desktop's key row alone. While any of ⌘ ⌥ ⌃ ⇧ is held, the row shows, right after the modifiers, the digits 1–0 (one tap sends the chord) and a one-key box whose next typed character sends it; letting go of the modifiers takes them away.
- asked: 2026-12-07 (owner, screenshot: "I can combine the special keys … but I'm not able to in addition then select the number")

### R-desktop-027 · shipped
A person keeps their own saved shortcuts for the live desktop: each is a one-tap button at the start of the key row (right after type and ★), drawn as its chord (⌘⇧5) or its name with the chord. ★ opens a panel to add one (the modifiers, a key — one character or a name like Esc, Space, F5 — and an optional name), to save the last chord sent in this view with one tap, and to remove any. They stay on this phone, per desktop; nothing is saved without a tap.
- asked: 2026-12-07 (owner: "a selection of such favorite shortcuts easily accessible that a user can define as he needs them")

### R-desktop-028 · shipped
While the live desktop's typing box is open, the sheet's header and the toolbar row with its stats line are hidden so the picture gets the room, and the view keeps the last place a tap or click went on the desktop (the field being typed into) in its middle, also while the phone's keyboard comes up. The first time per open view a toast says so and names the way back: the box's close, or Back.
- asked: 2026-12-07 (owner, marked screenshot: "hide the marked wp elements to maximize remote desktop screen share space and keep the thing in center that I pointed at last")
- shipped: e69280010

### R-desktop-029 · shipped
The live desktop's close is an icon-only X, the last button on the header's row at the top right, never a worded button wrapping onto a row of its own.
- asked: 2026-12-07 (owner, marked screenshot: "move this as small x button without text to the upright")
- shipped: 073d249ee
