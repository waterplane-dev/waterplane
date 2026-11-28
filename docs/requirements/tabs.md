# tabs

### R-tabs-001 · shipped
Always-visible session-tabs bar at top shows open sessions, colored by their repo, with horizontal scroll.
- asked: 2026-09-20
- shipped: e641eb7

### R-tabs-002 · shipped
Session-tabs bar can be toggled on/off as a setting.
- asked: 2026-09-20
- shipped: e031cf2

### R-tabs-003 · shipped
Tab titles are auto-generated (up to 4 words) via a cheap AI call from the session's first prompt only.
- asked: 2026-09-20, 2026-10-01
- shipped: e8b83db

### R-tabs-004 · requested
Tab title generation is customizable via settings.
- asked: 2026-09-20

### R-tabs-005 · requested
Each session tab has a close button (X), positioned at the left of the tab, that asks for confirmation before closing.
- asked: 2026-09-20, 2026-09-21

### R-tabs-006 · shipped
Tabs can be ordered by open sequence, by frequency (most-opened first), or by recency (last-opened first); the default is last-opened first.
- asked: 2026-09-20, 2026-10-05
- shipped: d44506e

### R-tabs-007 · shipped
In light mode the repo-coloured fill of the session tab you are in is stronger than in dark mode, so the colour does not wash out.
- asked: 2026-09-20
- shipped: e641eb7e

### R-tabs-008 · shipped
Number of visible tabs is user-configurable, defaulting to 10.
- asked: 2026-09-20, 2026-10-05
- shipped: e031cf2

### R-tabs-009 · shipped
Tab colors match each repo's exact color and are visually distinct enough across repos.
- asked: 2026-09-21
- shipped: b44385a

### R-tabs-010 · shipped
User can set a custom tab color and choose from a color palette.
- asked: 2026-09-21
- shipped: b44385a

### R-tabs-011 · requested
Tabs include a minimize button that hides the tab bar and restores it when pressed again.
- asked: 2026-09-21

### R-tabs-012 · shipped
Tabs show a busy indicator while code generation is ongoing in that session.
- asked: 2026-09-21
- shipped: 9d32436


### R-tabs-013 · shipped
A file open in the file viewer can be pinned to the tab strip from the viewer's header; pinned files are marked as files (file icon, dashed edge), open the viewer on tap, unpin from their ×, and sort in among the sessions by the strip's own order rather than in a separate group.
- asked: 2026-10-15, 2026-10-15, 2026-10-16
- shipped: 2026-10-15

### R-tabs-014 · requested
On desktop the tabs are fully visible and not cut off at the edge.
- asked: 2026-10-12

### R-tabs-015 · shipped
A button at the tab strip's left edge opens every open tab as a readable vertical list, in the strip's order and uncut by the tab limit. Each row shows the whole name, repo and state in words, wears its repo's tint, opens on tap and asks before closing; the button shows the open count.
- asked: 2026-10-19
- shipped: 94b41cdc, 4666311a, 73267045, 3d4d2dda

### R-tabs-016 · shipped
A lock mark appears on a session's tab while that session is waiting for vault approval.
- asked: 2026-10-30
- shipped: 9b9e87e1

### R-tabs-017 · shipped
Each session row in the open-tabs list shows its star and follow-up flag beside the name, and the prompt count and cost so far that the launcher row shows, so a person can find a session by more than its name. A figure nobody measured is absent, never zero.
- asked: 2026-11-06
### R-tabs-018 · shipped
The open tabs list has a waiting chip as a filter showing only tabs waiting for an answer, saying 'n of N waiting' with a clear.
- asked: 2026-11-14
- shipped: ab8d962c2

### R-tabs-019 · shipped
The open-tabs list is a right-hand panel on a wide layout like other sheets, not a full-width table; on a phone the tab strip is off by default and the open-tabs button moves to the desktop strip.
- asked: 2026-11-19, 2026-11-20
- shipped: 59676d5c0, 6fc6270f4

### R-tabs-020 · shipped
At phone width the main screen's logo is the open-tabs button: it carries the number of open tabs, centred on its bottom edge, and opens the list. Tapping it first shows a card that says so, that the same number at the top opens the list from any other screen, and that the readings at the top are buttons with details behind them; the card comes back on every tap until the person chooses "don't show again". The card also offers to hide the number on the logo, and a setting shows or hides it; with the number hidden the logo is drawn plain, without the stacked card behind it.
- asked: 2026-11-23, 2026-11-24
- shipped: 2026-11-23

