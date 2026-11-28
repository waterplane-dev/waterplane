# settings

### R-settings-001 · shipped
Settings screen is reorganized with consistent controls, a single concept for toggling options, and a searchable, compact layout.
- asked: 2026-09-21
- shipped: e031cf2

### R-settings-002 · shipped
Cost and optimization suggestions can be ignored per repo, and the auto-compact window is a setting.
- asked: 2026-09-27
- shipped: 09b2442, 6b06dba

### R-settings-003 · shipped
The waterplane environment variables have sensible defaults so users do not need to configure them; WATERPLANE_ROOT falls back to the first usual code folder and never fails hard when ~/dev is missing.
- asked: 2026-10-07, 2026-10-07
- shipped: 708337a

### R-settings-004 · shipped
Settings has a "reset UI settings to default" button that forgets only this device's look.
- asked: 2026-10-07
- shipped: edc40bd5

### R-settings-005 · shipped
The auto-compact window is set to 400k for this repo.
- asked: 2026-10-11
- shipped: e1457229

### R-settings-006 · shipped
Settings search finds every setting, including the vault and other extension rows and installed plugins by name.
- asked: 2026-10-11
- shipped: 4637a41d, eab23a65

### R-settings-007 · shipped
A per-device setting sets how often background updates refresh: live, 1, 5, 15 minutes or off, default 5 minutes, trading battery for freshness of the offline status.
- asked: 2026-10-12, 2026-10-13
- shipped: 1bfe6427

### R-settings-008 · shipped
The main view can order repos by most open sessions first, ties alphabetical, or alphabetical only, chosen in a per-device repo order setting.
- asked: 2026-10-15
- shipped: b35c327a
- note: Default later became most open sessions first (15794716).

### R-settings-009 · shipped
A private permissions extension shows which Claude Code permission rules apply in a repo, read-only.
- asked: 2026-10-17
- shipped: 3eadc3e9

### R-settings-010 · shipped
Changing the default level and thinking effort in the dialog applies only to the running session or the one about to start, not to every session.
- asked: 2026-10-19
- shipped: be94de41

### R-settings-011 · requested
The exposure watch is switched on from a setup button in the repo opt-ins, and the watch region shows only for a repo that has it on.
- asked: 2026-10-26
- note: Opt-in button exists; watch chip is always shown.

### R-settings-012 · shipped
Functionality that only a few people need is optional rather than shown to everyone.
- asked: 2026-11-01
- shipped: 817a950c, 61e88d21

### R-settings-013 · shipped
The app has a link to the auto setup management screen.
- asked: 2026-10-31
- shipped: ca20fc62

### R-settings-014 · requested
The second status row reads traffic light, CPU graph, GPU, free memory, running agents; phone and desktop each have their own default status layout the user can change, with the third row off on the phone by default.
- asked: 2026-11-20

### R-settings-015 · shipped
Each top screen (Connection, This desktop, open tabs) has a gear that opens Settings cut to its lines, to show or hide its rows.
- asked: 2026-11-20
- shipped: b3bb290af


### R-settings-016 · shipped
A repo can be pinned to a chosen place among the other pinned repos from its own ⋯ menu (no permanent pin button); pinned repos lead the main view in that order, and a divider below them marks the rest as not pinned and switches their order between open sessions and name.
- asked: 2026-11-21
- shipped: 10b74b300

### R-settings-017 · shipped
The person can pick extra facts, such as when a session was opened, how long it has been open or idle, its model and context left, to show on the rows of the open-tabs list and on the main view's session cards.
- asked: 2026-11-26
- shipped: ebf238b19

### R-settings-018 · shipped
The person can set a favourite date format, a preset or their own pattern such as yyyy.mm.dd, and every date in the app uses it.
- asked: 2026-11-26
- shipped: a8c503943

