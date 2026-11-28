# navigation

### R-navigation-001 · shipped
Screen/downloads are accessible whether or not a download is currently active.
- shipped: 6d20ed8

### R-navigation-002 · shipped
Swipe-back navigates to the previous screen instead of closing the app.
- shipped: fa25be5

### R-navigation-003 · shipped
Tapping Submit on a multi-choice question box confirms the box instead of toggling the option under the cursor.
- shipped: 3702412d

### R-navigation-004 · shipped
A menu icon appears next to the outline icon; the outline button toggles only the outline, not the whole menu.
- shipped: 6cb1c80

### R-navigation-005 · shipped
After restart or an APK update, app restores the user to the exact location they were in before, or to the leftmost open tabs view when nothing was open.
- asked: 2026-09-12, 2026-10-01
- shipped: b2d01bc

### R-navigation-006 · shipped
Back navigation returns to the previous screen, not the main view — the session header's back arrow included (a session started from a launcher sheet returns to that sheet), and a sheet returned to shows the cut it had (the backlog's "the 10 waiting") at the place its list was scrolled to, never its top — from anywhere in the app, by the arrow or the swipe. Back from a finding's session returns to the list of findings.
- asked: 2026-09-28, 2026-10-28, 2026-11-16, 2026-11-21, 2026-11-26
- shipped: 3d62f7f, 46310e4a

### R-navigation-007 · shipped
A links sheet lists every app running on the host and every deployed frontend, with pins, a search box, filter chips and grouping by repo, environment or place; it is a plugin, opened from the menu.
- asked: 2026-10-10, 2026-10-11, 2026-10-11
- shipped: 5b2f2767, 51b17fae, 461e8522

### R-navigation-008 · shipped
A repo card shows a found chip with its discovered link count; tapping it opens the links sheet filtered to that repo.
- asked: 2026-10-11
- shipped: c1af892a

### R-navigation-009 · shipped
The repo list is sorted alphabetically by default.
- asked: 2026-10-13
- shipped: 21bdcd3

### R-navigation-010 · shipped
Tapping the clock marker opens the matching provider's section, so the Copilot clock opens Copilot rather than Claude.
- asked: 2026-10-15
- shipped: 1e04d23d

### R-navigation-011 · shipped
The ☰ menu button shows a badge summing every counted line inside it, and a counted extension item such as the vault's asks lifts out beside the bell while work waits.
- asked: 2026-10-16
- shipped: ea3bcb34, 9f15a7e6

### R-navigation-012 · shipped
In the VS Code tree the Sessions section stays collapsed after the user collapses it, and there is no prompts row.
- asked: 2026-10-16
- shipped: 70886617
- reworked 2026-10-21 (owner): until the user folds it, Sessions is open while a session is live and closed otherwise (R-navigation-013); a fold against that default is kept, one matching it hands the choice back.

### R-navigation-013 · shipped
The VS Code tree leads with insight: All sessions first, then the folder switcher (several folders), then Repo health and Always-on context; Copilot has no row of its own (its plan and quota head All sessions › Copilot Chat). Sessions sits second and expanded while a session is running or was written to in the last 30 minutes, and last and collapsed when none is; a fold the user sets against that default is remembered. The panel opens on the Session view while a session is live (the same test as Sessions' placement) and on All sessions otherwise, decided once the folder's sessions are read; while the panel stays open (hidden included) it keeps the view it was last left on. All sessions says once how old its reading is, beside the re-read link, and does not repeat the conversation count its footer carries.
- asked: 2026-10-21 (owner)
- reworked 2026-11-17 (owner): the tree's Copilot row was only a door to All sessions › Copilot Chat with a line of text; that line and its GitHub button moved into the tab, and the row is gone.
- shipped: f6fb1a70, e5c20ae7, f41b5db5
### R-navigation-014 · shipped
One central What's new page links to every new thing, each with its state, instead of scattered entry points.
- asked: 2026-10-25
- shipped: 9d5c718f, 17de3b66

### R-navigation-015 · shipped
A hidden menu entry shows an activity marker when something inside it needs attention.
- asked: 2026-10-26
- shipped: 4e07a381


### R-navigation-016 · shipped
The session context view, the repo readings (set-up) sheet and the all-sessions view each link to the other two for what every turn carries; following a link from all-sessions closes it first.
- asked: 2026-10-26
- shipped: 3e2685b7, b1e06e5d, 5addc8e8, bcc7de90, eafed83a

### R-navigation-017 · shipped
Two discovered repos with the same folder name never read alike: every place a repo is picked or named (launcher groups, repo picker, send and schedule sheets, activity, the week-end burn pick) adds the shortest parent path that tells them apart ("ciqkit · garmin/" vs "ciqkit · out-ciqkit/"), worded by one shared function on host and phone.
- asked: 2026-10-29 (after the 2026-10-28 week-end burn went to a rewrite leftover)
- shipped: 3b67271c
### R-navigation-018 · shipped
The "more" note in the VS Code sessions list opens the All sessions view.
- asked: 2026-10-27
- shipped: b671ad38

### R-navigation-019 · shipped
Screens can tell a real close apart from being covered by another screen, so onLeave fires with the right reason.
- asked: 2026-10-30
- shipped: c3d30037


### R-navigation-020 · shipped
A repo can be shown under a name a person gives it (the product is waterplane, the folder keeps an older name), set from that repo's own "⋯" menu, kept on the desktop so every device agrees, and absent meaning the folder name. The name changes only what is SHOWN: tabs and the tab list, launcher groups and rows, "Start …", repo pickers, sheet headings, search results, notifications and the window title. Every id, path, API parameter, vault repo entry, stored key, repo colour and group/fold key stays on the folder name, and a search finds the repo by either name. Nothing sets it by itself: a desktop starts with no names, and setting `usmc` to `waterplane` is one person's tap on "shown as…".
- asked: 2026-11-04
- shipped: ad27d6b4

### R-navigation-021 · shipped
No screen or sheet shows a Home button; the back chevron is the only way back to the previous screen, and it is icon-only.
- asked: 2026-11-18, 2026-11-18, 2026-11-19
- shipped: a2d286174

### R-navigation-022 · shipped
The menu entry for the live desktop feature is named "Remote desktop", not "Desktop".
- asked: 2026-11-21
- shipped: a33ec90dc

### R-navigation-023 · shipped
The disk-space screen has a line in the launcher's "This desktop" menu, hidden while the extension is off.
- asked: 2026-11-22
- shipped: 07ad9b8a4

### R-navigation-024 · shipped
When gcloud is signed out on the desktop and a sign-in command (the vault's) is named there, the Links screen offers to look at the cloud with it. Only that tap asks for a fingerprint, once for all sign-ins; the found links and their age survive a host restart.
- asked: 2026-11-24
- shipped: extensions/links

### R-navigation-025 · shipped
Back (hardware, gesture, history) with something drawn over the screen closes that alone and the screen underneath stays: a confirm is answered "no", an ask dialog, a hint card, explain mode, the model wheel, the key list, the snippet picker, the hidden-strips list, the picture editor's toolbar settings and Change time close as their own way out does. A dialog holding typed words is not closed by Back or by a tap outside; it stays and says so. One Back is one step: a dialog that was answered, or a tab picked from the open-tabs list, leaves no extra step and never takes a second one (which left the app). The same after a reload, and for a Back pressed right after several dialogs were answered: it leaves the screen under them. A picker open while its pending session starts stays open over the session; Back closes the picker, the next one leaves the session. At first pairing the question about an unprotected address is shown instead of "pairing…" forever.
- asked: 2026-11-25, 2026-11-25 (the review's lows)
- shipped: 23f1dddac, 52fe4403c
