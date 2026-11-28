# notifications

### R-notifications-001 · shipped
User receives a proactive notification when new items arrive.
- shipped: dbcd2aa

### R-notifications-002 · shipped
Markdown files open directly from notifications with one click.
- shipped: c74402f

### R-notifications-003 · shipped
Toast notifications display long enough to read and also appear in the notification list.
- asked: 2026-09-12
- shipped: 3702412

### R-notifications-004 · shipped
When a downloaded app is ready for one-tap installation, the user gets a notification with Install and Later actions.
- asked: 2026-09-25
- shipped: 7bc8c78

### R-notifications-005 · shipped
Users can view a list of snoozed or dismissed installation notifications.
- asked: 2026-09-25
- shipped: 7bc8c78f

### R-notifications-006 · shipped
Toast notifications dismiss on tap, a dismissed message goes away and does not come back, and dismissed toasts still appear in full in the notifications list.
- asked: 2026-09-30, 2026-11-25
- shipped: 8b08b68

### R-notifications-007 · shipped
Tapping a notification opens the related session or artifact, including a toasted desktop alert after host restart.
- asked: 2026-10-03
- shipped: 0074357

### R-notifications-008 · shipped
A fingerprint approval request shows as a prominent, audible Android notification, and tapping it opens the exact approval page.
- asked: 2026-10-13
- shipped: 1dc5db4

### R-notifications-009 · shipped
A clear button removes the CLI health warnings once the user has read them; a later miss brings them back.
- asked: 2026-10-19
- shipped: 2570087b

### R-notifications-010 · shipped
When the backend restarts, the UI shows a notification so the user knows the connection was interrupted.
- asked: 2026-10-19
- shipped: 8d69613a


### R-notifications-011 · shipped
Every notification is either *needs you* or *information*. Only unhandled *needs you* items count on the bell's grey badge; with none, the bell shows no number.
- asked: 2026-10-25 — "Owner wants the red marker ONLY for things that need them; information stays readable but quiet."
- shipped: 52910130

### R-notifications-012 · shipped
Only *needs you* items buzz the phone (OS push and the Android background notification). Information is pushed only when Settings › Notifications › "Push information too" is on, off by default; auto-download keeps working.
- asked: 2026-10-25
- shipped: 52910130

### R-notifications-013 · shipped
Information stays readable in the notification sheet under its own heading and opens its target on tap; it never colours the bell and carries no count.
- asked: 2026-10-25
- shipped: 52910130

### R-notifications-014 · shipped
A tap on the bell's count opens exactly those *needs you* items, saying "n of N" with a show all button.
- asked: 2026-10-25
- shipped: 52910130

### R-notifications-015 · shipped
A *needs you* item stays until the person taps done on it or its cause goes away (the build or push later succeeded, the box was answered), and the row then says which. Opening the sheet or the item's target does not clear it. It survives a desktop restart and is the same on every device.
- asked: 2026-10-25
- shipped: 52910130

### R-notifications-016 · shipped
A failed build, a failed scheduled run, a backlog item that was not delivered, a failed peer job, auto-continue giving up, a session budget stop, an undelivered prompt, low disk, broken CLI health and a new critical or high exposure finding on a watched repo are *needs you*; the same sources' successes are information.
- asked: 2026-10-25
- shipped: 52910130

### R-notifications-017 · shipped
A session's own agent flagging it for follow up is *needs you*; the "flag for follow up when done" launch option's flag is information.
- asked: 2026-10-25
- shipped: 52910130

### R-notifications-018 · shipped
Agents in driven repos are told to flag only when the person must act (new crashes, a failing check or push, a broken environment such as the API being unreachable), never for routine success.
- asked: 2026-10-25
- shipped: 52910130

### R-notifications-019 · shipped
While a repo's newest failed build is unhandled, its build button (the hammer) carries a red worded "failed" chip; a tap on the notification opens that repo's build sheet on the failure. The next successful run of that build, or done, clears it and says so.
- asked: 2026-10-25
- shipped: 52910130
### R-notifications-020 · shipped
Tapping any notification opens a page about that exact notification, ending at its own row in the feed when nothing more specific exists.
- asked: 2026-10-24
- shipped: 3b0128b3


### R-notifications-021 · shipped
A new open exposure alert on a watched repo is pushed once, forever: one push per finding (more than three at once in a repo are one push naming the count), never repeated for the same finding, and silent for findings the phone already showed when the repo joined the watch. Critical and high are *needs you* and clear when the finding is no longer open; the rest are information. A tap opens that repo's readings on the exposure watch.
- asked: 2026-10-26
- shipped: f61832c0
### R-notifications-022 · shipped
PR notices are keyed through the shared notification-key builder like every other notification.
- asked: 2026-10-30
- shipped: 06b49e7a

### R-notifications-023 · shipped
Web Push is done by the host itself on node:crypto, with the web-push library and its dependencies gone; stored keys and subscriptions keep working.
- asked: 2026-11-07
- shipped: a2ac6c16, 583eb05e

### R-notifications-024 · shipped
"Desktop back online" is a notification kind, on by default and switchable: once per outage, when the desktop's own network link is reachable again after at least a couple of minutes down, so prompts queued meanwhile can go (R-queue-023). Words only; it names the desktop.
- asked: 2026-11-14 (owner)
- shipped: ddedfc181
- note: not yet seen during a real outage.

### R-notifications-025 · shipped
The Needs-you heading has an "all done" (two taps) that marks every row under it as dealt with — exactly the rows shown, so a sheet opened from the bell's count ("39 of 104") marks those and nothing hidden. The desktop-wide clear stays off in a cut view.
- asked: 2026-11-20 (owner, screenshot: no button to clear the list)
- shipped: this commit
### R-notifications-026 · requested
The fingerprint approval request reaches a backgrounded phone promptly, not a minute or more late; a background link dial that never answers is given up and retried.
- asked: 2026-11-15, 2026-11-20

### R-notifications-027 · shipped
Every long-running finisher (assessment, build, backlog item, peer report) notifies with a tap target that opens the screen where the work ran.
- asked: 2026-11-17
- shipped: ab7ce07a4

### R-notifications-028 · shipped
The count badges on header buttons (bell, ☰ menu, counted keys) are grey, never red, and show the whole number rather than stopping at 9+; a setting turns the numbers off entirely while the buttons keep working.
- asked: 2026-11-26 — "No red but just gray and don't stop at 9+ and also allow the user to disable the number and dot display at all"
