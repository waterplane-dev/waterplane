# input

### R-input-001 · shipped
Send button activates via the return key.
- shipped: 664187d

### R-input-002 · shipped
Text input remains visible when the on-screen keyboard is open, and tapping the message field reliably opens the keyboard for typing without it flashing shut.
- asked: 2026-09-24
- shipped: 5f910d5, 9a49bc3

### R-input-003 · shipped
On mobile the keyboard closes after sending a message; this is a setting, on by default.
- asked: 2026-09-30
- shipped: 91593d3

### R-input-004 · shipped
Long-press on CLI text offers a menu: pick lines, answer list, or select text with the phone's own selection.
- asked: 2026-10-01
- shipped: e98a940

### R-input-005 · shipped
Pinch, pan and double-tap zoom work on pictures in the repo browser, like the gallery.
- asked: 2026-10-03
- shipped: 32a7cf9

### R-input-006 · shipped
The hint text does not shrink the selector, which stays large enough to use on a phone.
- asked: 2026-10-05
- shipped: e318f984

### R-input-007 · shipped
Shell session boxes and the desktop typing box do not auto-capitalize the first letter or autocorrect; the main prompt box is unchanged.
- asked: 2026-10-06
- shipped: b4cfab27, f006c44b


### R-input-008 · shipped
With a physical keyboard, Ctrl+N / ⌘N / Alt(Option)+N opens a new session: on a session screen in that session's repo, elsewhere it asks which repo in a keyboard-driven picker. Alt+N works in a plain browser tab, where the browser keeps Ctrl+N (Windows/Linux) and ⌘N for itself.
- asked: 2026-10-14 (owner)
- shipped: 3a01b062

### R-input-009 · shipped
On a desktop or with a physical keyboard, holding Ctrl (⌘ on a Mac) or Alt/Option alone for about half a second shows a temporary card listing the keys that make a shortcut with it right now and what each will do (e.g. "N — new session in <repo>", "Return — send"). Letting go, pressing any key, or leaving the window hides it; a quick Ctrl+C never shows it; pressing a listed key still runs the shortcut. Never on a touch-only phone. A chord the browser tab will not pass on says so in words and names the one that works. The first time a keyboard key is pressed one notice says how to see the card; Settings › Look and feel turns it off.
- asked: 2026-10-14 (owner)
- shipped: 5994be77
### R-input-010 · shipped
With a physical keyboard, Ctrl+Return (⌘+Return on a Mac) confirms the primary action button in any dialogue.
- asked: 2026-10-12, 2026-10-13, 2026-10-14
- shipped: 5994be77

### R-input-011 · shipped
After closing the annotator with Ctrl/Cmd+Return on a desktop, the cursor is in the prompt box at the end of the text.
- asked: 2026-10-14
- shipped: 81cd5434

### R-input-012 · shipped
While a prompt has not been sent, the user can edit it with an edit button.
- asked: 2026-10-19
- shipped: 61c601fb

### R-input-013 · shipped
The installer never stops to ask for a 'y' to continue without Claude; it explains how to get it and carries on.
- asked: 2026-10-20
- shipped: 3023b2aa

### R-input-014 · shipped
With a picture open in the annotator, Ctrl/Cmd+Return sends the picture first; the next press sends the prompt.
- asked: 2026-10-20
- shipped: abcd5220

### R-input-015 · shipped
Remote desktop keyboard input accepts upper-case letters.
- asked: 2026-10-21
- shipped: f006c44b

### R-input-016 · shipped
Typed answers sent to a backend are limited to 1000 characters and sent with Return only.
- asked: 2026-10-22
- shipped: ea856e88

### R-input-017 · shipped
On desktop, after pasting an image and sending it with Ctrl+Return, the caret is in the prompt box at the end of the text, so no mouse is needed.
- asked: 2026-10-24
- shipped: 81cd5434

### R-input-018 · shipped
With a physical keyboard, Ctrl+E opens the jump dialog in the browser as in VS Code, even when the tab strip is off. The dialog has a text filter, focused automatically on desktop but not on phones, and arrow keys move through the list with Return jumping to the selection. Pressing Ctrl+E again while the dialog is up closes it.
- asked: 2026-10-26
- shipped: f658fc8e

### R-input-019 · shipped
Name fields on the New sheet (project, folder, branch) open a lowercase keyboard.
- asked: 2026-11-07
- shipped: 646c99a2

### R-input-020 · requested
Wrong suggestions never appear on screen at all, rather than showing and then disappearing by themselves.
- asked: 2026-11-07

### R-input-021 · shipped
With a physical keyboard, Alt+G (⌥G on a Mac) switches the session's full screen on and off, like the corner button: a key neither the browser nor claude uses. The button's tooltip and the hold-Alt card name it.
- asked: 2026-11-25
- shipped: dcf155af4

### R-input-022 · shipped
Tapping the proposal Claude makes for the next prompt ("Claude proposes", under the terminal and on a Questions card) puts its words into the message box to edit before sending; a separate send arrow beside it sends them as they are. Words already in the box stay, and the proposal goes on a new line after them.
- asked: 2026-12-07
- shipped: 707a72d26

### R-input-023 · shipped
With a physical keyboard, Alt+K (⌥K on a Mac) opens and shuts the launcher's ☰ menu, like tapping it: on the launcher screen, and in the side column of the wide layout while a session is open. A key neither the browser nor claude uses. The button's tooltip and the hold-Alt card name it.
- asked: 2026-12-11
- shipped: abed79afd
