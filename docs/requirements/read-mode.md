# read-mode

### R-read-mode-001 · shipped
Slash command output displays in read mode.
- asked: 2026-09-12
- shipped: b2d01bc

### R-read-mode-002 · shipped
Read mode shows a button to switch to console when additional console content is scrollable.
- asked: 2026-09-12
- shipped: b2d01bc

### R-read-mode-003 · shipped
Line wrapping in the terminal text view is a toggle, off by default.
- asked: 2026-09-27
- shipped: da8384e

### R-read-mode-004 · shipped
Each turn in read view ends on its cost, the running total and context size, in a section that opens the detailed cost view.
- asked: 2026-09-28
- shipped: 59b7ebf, 829991a

### R-read-mode-005 · shipped
Text picking, quoting and decision answers work in read mode as well as in CLI view.
- asked: 2026-10-01
- shipped: 9b96a3e

### R-read-mode-006 · requested
Read mode shows the latest output from the current session, never an outdated copy.
- asked: 2026-10-04, 2026-10-06

### R-read-mode-007 · shipped
Markdown read mode renders line breaks naturally, without strange breaks in the document.
- asked: 2026-10-06
- shipped: b53a7b8a

### R-read-mode-008 · requested
Read mode displays documents without the layout problems shown in the marked screenshot.
- asked: 2026-10-06

### R-read-mode-009 · shipped
The reader marks a turn read only once it has stayed on screen while scrolled through, so there are no false unread items and no "n new" button.
- asked: 2026-10-07
- shipped: 7731bd2e

### R-read-mode-010 · requested
Read mode shows all the information needed to decide between the options, captured from the CLI output.
- asked: 2026-10-08

### R-read-mode-011 · shipped
Read mode does not scrape fragile slash commands like /btw; the reader shows a row that opens the CLI view instead.
- asked: 2026-10-11
- shipped: 0dfaae39

### R-read-mode-012 · requested
The CLI / read mode toggle is visible on the backlog view.
- asked: 2026-10-15

### R-read-mode-013 · shipped
Numbered lists in read mode show the correct sequential numbers, with nested bullets staying inside their item.
- asked: 2026-11-01
- shipped: 16c5ab8f


### R-read-mode-014 · shipped
A table wider than the screen wraps its long-text columns instead of scrolling sideways, keeps short cells on one line, and offers a remembered toggle back to one line per row.
- asked: 2026-11-12
- shipped: 4e992e4c

### R-read-mode-015 · shipped
The summary claude writes after a compaction is not shown as a prompt: the turn gets the "conversation compacted here" divider and the summary sits under it folded, like a tool call, opened by a tap or a find hit.
- asked: 2026-12-02 (owner, of a phone screenshot: turn #13 showing the whole "This session is being continued…" summary as a prompt)
