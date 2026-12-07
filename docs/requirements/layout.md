# layout

### R-layout-001 · shipped
The message box grows with what is typed, up to a ceiling, so a long prompt can be read while typing.
- shipped: 664187d4

### R-layout-002 · shipped
The launcher's section-head buttons (waiting, starred, fold, fan-out, schedule, refresh, close) sit in one row, not stacked.
- shipped: 664187d4

### R-layout-003 · requested
A button a person taps always visibly does something: offline, queued or on a build screen it says what happened.
- note: Overlaps R-ui-076 (never grey out a button).

### R-layout-004 · shipped
Layout displays content in fewer lines (two instead of three).
- shipped: 8f710c1, 24008d9

### R-layout-005 · requested
All buttons are positioned at the top of the interface, not the bottom.

### R-layout-006 · shipped
UI boxes are sized consistently across all sections.
- shipped: 8f710c1

### R-layout-007 · shipped
The launcher topbar shows only the app mark, with no app-name text, to save space.
- shipped: 6cb1c809

### R-layout-008 · requested
On a session row the two small charts (context and token total) sit at the lower right with the prompt text wrapping around them.
- asked: 2026-09-18

### R-layout-009 · shipped
Scrollable sections display full content without letterboxing.
- asked: 2026-09-18
- shipped: 4ea4a5b

### R-layout-010 · shipped
Repo header remains fixed at top when scrolling in the main view.
- asked: 2026-09-12
- shipped: b2d01bc

### R-layout-011 · shipped
Upper header section with menu and repo title is space-optimized.
- asked: 2026-09-21
- shipped: b44385a

### R-layout-012 · requested
The mobile layout uses screen space efficiently.
- asked: 2026-10-05

### R-layout-013 · shipped
On a wide desktop window the sidebar's top bar sits on one line and session cards keep their chart on the right, aligned as on mobile.
- asked: 2026-10-10
- shipped: afa77b14, 8507dcb9

### R-layout-014 · requested
The bottom-left area of the screen uses less space so more content fits.
- asked: 2026-10-10

### R-layout-015 · requested
On desktop the sync dialog is tidy and its marked part is accessible; on mobile the sync log stays readable.
- asked: 2026-10-13

### R-layout-016 · requested
Marked text wraps so the x and ... controls stay pinned top-right on desktop and mobile.
- asked: 2026-10-13

### R-layout-017 · shipped
The VS Code extension has a native navigation tree on the left and one main view in the centre, with no second session list; in the wide web layout both side columns (sidebar and side panel) can be resized by dragging.
- asked: 2026-10-14, 2026-10-14
- shipped: a2ea18d8, 86981333

### R-layout-018 · requested
Elements on screen do not overlap each other.
- asked: 2026-10-15

### R-layout-019 · requested
On desktop the conversation uses the available screen space so the main content is comfortable to read.
- asked: 2026-10-19

### R-layout-020 · shipped
The gap at the top of the screen is tight.
- asked: 2026-10-21
- shipped: 6e037f89

### R-layout-021 · shipped
The section above the terminal/reader output is resizable by a drag grip, shrinking from the bottom first.
- asked: 2026-10-21
- shipped: 1d999d11

### R-layout-022 · shipped
The two buttons sit at the top-right of the section above the terminal/reader output.
- asked: 2026-10-21
- shipped: 1d999d11

### R-layout-023 · shipped
Every sheet scrolls when its content exceeds the viewport, so content is never cut off.
- asked: 2026-10-28
- shipped: 9d4eed95

### R-layout-024 · shipped
A failed build reads "failed" inline beside the hammer in the repo header instead of wrapping onto its own line.
- asked: 2026-10-28
- shipped: f7c01c82

### R-layout-025 · shipped
The usage week navigation buttons are neatly placed at the chart's edges and not cramped against it.
- asked: 2026-10-30
- shipped: 1aea1986

### R-layout-026 · shipped
The reader's list of running agents is shortened by a drag grip like the header's; a shortened list scrolls, and a tap shows all of it.
- asked: 2026-11-05

### R-layout-027 · shipped
Once the launcher's closed top section needs a second line, a drag grip under it shortens that section, down to the first line; a tap shows all of it.
- asked: 2026-11-05

### R-layout-028 · shipped
On a phone, the context window & cost screen's head, conversation name and door buttons scroll away with the charts, so the charts get the whole screen; a desktop side panel keeps its head (R-ui-075).
- asked: 2026-11-06
### R-layout-029 · shipped
On the context window & cost screen, the conversation name, the door buttons and the cached-graph line sit on one gutter, with even space above and below the buttons.
- asked: 2026-11-06
- shipped: 34ecfc00

### R-layout-030 · requested
The circled control sits at the very right edge of the screen.
- asked: 2026-11-07

### R-layout-031 · shipped
Text and controls in panels, such as Settings' Plugins door, the plugin list and the enlarged plugin tile, keep comfortable left and right margins and never run into their container's or the screen's edges or get cut off there.
- asked: 2026-11-09, 2026-12-01
- shipped: ad691235

### R-layout-032 · requested
The UI has comfortable, even margins on both sides and tuned spacing on every screen.
- asked: 2026-11-10, 2026-11-11

### R-layout-033 · shipped
Repo cards sit close to the screen edge with equal left and right margins, and the launcher bar has room above and below.
- asked: 2026-11-19, 2026-11-19
- shipped: fb2552c28, d61a9d7f1

### R-layout-034 · shipped
Screens keep a left gutter so content never sits flush against the left edge, including the scorecard title row and the Apps sheet.
- asked: 2026-11-22, 2026-11-22
- shipped: 9551d9491, e71ff2d0b

### R-layout-035 · shipped
In the reader a drag grip under the agent rows and the outline's "N turns" line shortens them, the last row first; a single row has no grip and is never cut, and the status strip above and the cached-copy notice are never cut.
- asked: 2026-11-25
- shipped: a507cfe5f

### R-layout-036 · shipped
In the reader a drag grip under the outline makes it shorter or taller against the conversation, which always keeps a line or two; a tap puts the usual height back.
- asked: 2026-11-25
- shipped: a507cfe5f

### R-layout-037 · shipped
On a list pane too narrow for both columns, a repo card's count chips go under New session and its lines, never over them; a card with room keeps the chips beside it, and its ⋯ and × stay on the name's line.
- asked: 2026-11-25 (owner, with a screenshot of the app in a VS Code tab: "the marked thing already looks broken")
- shipped: 2026-11-25; test: scripts/ui/journey-desktop-workspace.mjs
### R-layout-038 · requested
In the VS Code version of waterplane each tab opens as an editor window, and the left-side tab is its own window element, like the explorer.
- asked: 2026-11-25

### R-layout-039 · shipped
On a phone-wide card, a repo with four or more count chips fills the room beside New session and its lines first, then wraps the rest across the whole width under them, two or three to a line, each line right-aligned, never a one-chip-a-line column beside it and never an empty half beside it.
- asked: 2026-12-05 (owner, iPhone screenshot: "This can be organized better"); 2026-12-06 (owner, marked screenshot: "use this space dynamically for the pills"; then "I think we should right align it")
- shipped: 2026-12-05, flow beside the column 2026-12-06; test: scripts/ui/journey-desktop-workspace.mjs

### R-layout-040 · shipped
On a short phone (width up to 520 px and height up to 700 px, e.g. an iPhone mini with a large UI font), the session screen keeps the terminal usable: at least 25% of a 375x640 viewport (20% of 360x600) and 8 rows with an attachment and a 3-line draft. The header's view switch, pins, command chips and controls are one scrolling strip with the three controls pinned at its right edge, the status line is one scrolling line, the attachment under the compose box is a one-line chip (a bad state still prints its words), and the bars under the terminal lose their air. Every function stays; a strip that scrolls shows an arrow and fade at the edge where more is hidden. Tall and wide screens are unchanged.
- asked: 2026-12-05 (owner, iPhone mini screenshot: "the terminal gets about 3 lines")
- shipped: 2026-12-05; test: scripts/ui/journey-short-phone-session.mjs

### R-layout-041 · shipped
On a big wide window the session's header (title, pins, toolbar row, status line) and the bars and compose box under the terminal move into one column on the right, so the terminal and the reader run the whole height of the window. It starts when the session pane is at least 1180 px wide (a 420 px column plus 760 px, about 95 terminal columns, left to the terminal) — with the default sidebar a window of 1500 CSS px and up — and stops below that, on the same session with nothing reloaded. It is EXPERIMENTAL and OFF by default: a setting that follows the person (Settings › Look and feel › header beside the terminal · experimental: off · when there is room · always · not now). Once it is not off, the session's ☰ menu has a line that says whether the column is on (and whether by itself) and flips it between always and not now; with it off there is no ☰ line. The column's left edge is a handle: dragging it (or arrow keys on it) sets the column's width between 320 and 800 px, never leaving the terminal less than 480 px; a double-click puts back 420; the width follows the person, and "when there is room" counts from it. The phone layout never gets it, whatever the setting.
- asked: 2026-12-07 (owner, marked desktop screenshot: "the marked things need their own vertical column so the cli and the read mode have more vertical space"; then: "make it a user setting and put a manual toggle to the menu of the session as well"; then: "please disable it by default and mark as experimental and off by default"; then: "Yes make it drag able")
- shipped: 2026-12-07; test: scripts/ui/journey-side-column.mjs, packages/web/src/core/layout/sideColumn.test.mjs
