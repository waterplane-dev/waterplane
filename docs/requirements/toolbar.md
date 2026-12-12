# toolbar

### R-toolbar-001 · requested
Toolbar displays as a row below or above text instead of table format, with icons shown without text so they all fit on one line, including CLI input buttons appearing above the text box in CLI mode. Buttons on the main screen likewise show icon only, without text labels.
- asked: 2026-09-20, 2026-09-24

### R-toolbar-002 · shipped
Toolbar commands and the /cost command work without automatic escape interruption.
- shipped: 6b101ad

### R-toolbar-003 · shipped
On a phone the toolbar runs vertically along the left side, and a config button lets the user choose which toolbar controls are shown.
- asked: 2026-10-05
- shipped: fb30493d

### R-toolbar-004 · shipped
The session header has no collapse toggle; the terminal's full-screen button replaces it and frees the space.
- asked: 2026-10-07, 2026-10-07
- shipped: 1e7e9474

### R-toolbar-005 · shipped
Extension items such as Desktop, Links and Vault are lines in the ☰ menu, not a row of buttons of their own.
- asked: 2026-10-11
- shipped: 937d9911

### R-toolbar-006 · shipped
The terminal's floating control folds from horizontal to a single vertical column as it is dragged toward the right edge, keeping a margin from the edge.
- asked: 2026-10-16
- shipped: b33c4424, 22addf63, bc1962f9

### R-toolbar-007 · shipped
The annotation toolbar places itself on top or on the left automatically, whichever leaves the picture larger.
- asked: 2026-10-23, 2026-10-23
- shipped: bcb82864

### R-toolbar-008 · shipped
The annotation toolbar wraps its buttons onto further lines or columns instead of scrolling.
- asked: 2026-10-23
- shipped: 4a5d043f

### R-toolbar-009 · shipped
Every strip above the prompt bar (download progress, sign-in link, shell links, next prompt) has the same fold control in the same face; a folded strip is listed behind one counted button in the terminal's floating corner group, present only while something is folded, and a tap there brings it back. Closed or folded items can always be found and restored in one place.
- asked: 2026-11-01

### R-toolbar-010 · shipped
Every toolbar hint names a toolbar item that still exists, so the e2e hint check passes.
- asked: 2026-11-08, 2026-11-08
- shipped: b5d83684

### R-toolbar-011 · shipped
The More button, the Build button and the top-bar menu button show only their icon, with no text label.
- asked: 2026-11-19, 2026-11-19
- shipped: c666291a9


### R-toolbar-012 · shipped
The floating buttons over the terminal and the reader can be dragged by their grip to any place on the session screen, including over the header and the message box, and stay there; parked low they ride up with the keyboard, and a double-tap on the grip puts them back.
- asked: 2026-11-24
- shipped: f730dad33

### R-toolbar-013 · shipped
A hidden shell-links strip stays hidden when the shell prints further links; it comes back by itself only for a new one-time code or when the shell starts waiting for one, and a hide covers only that session's strip.
- asked: 2026-11-26
- shipped: 8ab863f08

### R-toolbar-014 · shipped
In the reader, the floating corner group never covers the transcript: while the group sits at the top of the reader, the reader starts below it. The live terminal keeps its size; a group the person dropped lower or outside the reader gets no lane.
- asked: 2026-12-09 (owner screenshot)
