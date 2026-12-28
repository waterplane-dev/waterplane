# Web notes — term

_Moved verbatim out of [web.md](../../web.md) (terminal, transcript reader, fork, scrollback, CLI keys). Old deep links: see the index there._

- `Terminal.tsx` — xterm.js host. Resizes round-trip to the PTY via `session.resize`, and only when the grid actually changed size (see above). Deliberately dumb: the **empty-state overlay** is driven from `core/session/TermArea.tsx` state that already exists (`.term-overlay`) — *no output yet* / *session ended* / *offline, output as of <time>*. Before it, a gone session, a restarted host or an evicted resume point rendered a literal black rectangle with no text, which is indistinguishable from a crash. It renders as a CHIP whenever there is readable scrollback and only as a full card when there is nothing to cover.
- **Persisted scrollback** (`core/term/useTermFeed.ts` + `idb.ts` store `pty`): the attached session's last 64 KB of PTY bytes (trimmed forward to an `\x1b` boundary so a mid-escape cut can't garble the first row) plus its last `seq`, written on a 30 s interval and on `pagehide`/`freeze`. On a cold start the buffer is seeded from it and `lastSeqById` is set BEFORE the attach effect runs (else `resumeSeq` goes out `undefined` and the delta replay is wasted), so a live host stitches only the delta onto restored output and a reload while offline shows the session instead of black. A `full: true` answer REPLACES the restore (never appends). Restored output is dimmed by a CSS filter on the container — never by injecting ANSI dim codes, which replayed content overrides within bytes — and un-dims on the first live frame.
- `TranscriptView.tsx` — **reader view**: a toggle-in alternative to the terminal for the SAME session (toolbar `read` button, sticky in `waterplane.readMode`). Plain DOM instead of a terminal grid, so scrolling, text selection, links and find all behave like a web page: markdown-lite rendering (headings/lists/quotes/GFM pipe tables/fenced code/inline code/bold/autolinked URLs — React nodes only, never `dangerouslySetInnerHTML`) applied to assistant text AND user prompts, with ```` ```md ```` fences rendered as formatted markdown behind a source/rendered toggle, collapsed thinking + tool blocks (force-opened when they contain the current find hit), a find bar with hit count and prev/next jump, and an **outline** drawer (one row per turn: prompt, heuristic summary, tool/file counts) that filters to matching turns while a find is active. **Unread mark:** a per-session, per-device watermark in localStorage (`waterplane.trSeen.<sessionId>` = ts of the newest seen turn) highlights turns that arrived since you last left, with a "N new since you left" divider, a `N new` jump button in the bar, and `new` tags in the outline. The watermark advances only when you plausibly saw the tail — leaving the reader parked at the bottom, or tapping "mark read" — and a first-ever open adopts the tail silently instead of flagging the whole history. First paint lands on the divider when there is one (otherwise the bottom). Renders the newest 40 turns with a "load earlier" button, follows the tail only while parked at the bottom, and refetches on turn-end plus a 6 s poll (2.5 s while a turn is in flight), both `since`-gated. **Tool calls are folded by default.** A phone screen holds about fifteen lines, and a turn that read six files and ran four commands spent every one of them on `> Bash …` rows — the prose either side, which is what someone opened the reader for, was pushed off both ends. A RUN of two or more consecutive tool calls now collapses into one `N tool calls · 5 Bash, 2 Read` placeholder; opening it reveals the same rows as before, still collapsed. A LONE tool call is never folded: it is already one line, and hiding its label would cost information for no space. Underneath that, the document itself is `lite` (see host.md) — inputs and results stay on the host, and opening any tool call fetches its whole TURN's set in one request, which is what a person reading that turn opens next anyway. Fetched sets are cached in IndexedDB (`tooldetail`, newest 60 turns) so a call you already opened still opens with the tunnel down; a cached set that predates a result the lite block says has landed (`ok` set, cached `result` missing) is refetched rather than shown. All of it is a **setting** — `waterplane.readerTools`, synced, in `transcriptUtil.ts` and Settings → Reader · tool calls: `fold` (default) / `list` (rows back, details still on demand) / `full` (details come down with the transcript, the pre-existing behaviour — everything there offline without opening anything, at the old size). Passed in as a prop rather than read inside the reader, so flipping it refetches in the new shape while keeping the find box and the scroll position; and a mode switch drops `since` for one fetch, since an unchanged log would otherwise 204 and leave the setting looking broken until the session next moved. **Offline:** the last fetched doc per session is cached in IndexedDB (`offlineCache.ts`, newest 12) and seeded on mount; a failed fetch keeps serving it behind a `CloudOff` "showing cached transcript — as of <time>" chip instead of going blank. Switching back to the CLI unmounts the reader and repaints the xterm the same way a fresh attach does (PTY frames keep buffering meanwhile).
  **Busy indicator:** the reader shows no terminal, so a status strip under the toolbar (plus a pulsing card at the tail) states which of *working · waiting for your answer · blocked on a usage limit · idle · session ended* is true. A pending question outranks "working" (a hooked session stays turn-active while the dialog is up, so both are true): the tail card shows the question and its options — the approve bar with the real one-tap buttons sits directly under the reader — or, for an unparsable dialog (`awaitingInput`), an "open the CLI" button. It scrolls itself into view ONCE per question, so reading history can't swallow it but the scroll position isn't hijacked afterwards. "Working" is `SessionInfo.turnActive` — exact when the session is `hooked` (UserPromptSubmit → Stop, so it stays true through a long, silent tool run), else the same silence guess `idle` makes (the strip's tooltip says which). Alongside it, the CLI's own working line (`✳ Clauding… (9m 20s · ↓ 9.7k tokens)`) is scraped client-side out of the PTY frames the socket is already delivering (`App.tsx` keeps a 4 KB per-session tail), so the elapsed/token counter the terminal would show is visible in the reader too — no extra host traffic, and absent (not wrong) if the TUI stops printing it. **That scrape had stopped working, in the way a scrape does: silently.** It anchored on the literal "esc to interrupt", and claude 2.1.236 no longer prints it — measured in a node-pty at 46 columns (a phone) and at 100, the parenthetical carries the duration and the token count and nothing else. Nothing failed and nothing was wrong on screen; the reader just said *working · output appears here as claude writes it* for nine minutes beside a terminal that was counting seconds and tokens, which is the whole feature not existing. So `shared/working.ts` anchors on the SHAPE instead — a gerund, an ellipsis, and a parenthetical carrying a duration or a token count — and is pinned in `shared/test/working.test.mjs` against bytes a real CLI printed, partial redraws included. Two rules hold it honest: the ellipsis alone is not enough (the TUI truncates other lines with one — "⚠ Transcript saving is off — inherited CL…" — and rendering that as an activity would be the app inventing a fact), and a bare gerund with nothing measured behind it is a FALLBACK, never preferred to a line with numbers on it. The elapsed the reader shows is still the host's turn clock, which starts at `UserPromptSubmit`; the CLI's own counter is the fallback for an unhooked session, and the tokens are the part nothing else in the reader can say. **Offline honesty:** with the socket down the status strip and the tail card label themselves *last known* (`TranscriptStatus.linkDown`) instead of asserting "working · 43m 56s" — a counter reading off `turnStartedAt`, which ticks up just as convincingly whether the agent is working or the tunnel died forty minutes ago — and the pulsing dot (which reads as "something is happening right now") goes quiet. Same rule the backlog's waiting reasons follow: a session fact read from a cache is a fact about the past. When there is neither a live fetch nor a cached document, the failure says so in a sentence and offers the CLI view, which has its own persisted scrollback. **The one state the strip got wrong, for as long as it existed:** a session whose turn ended by launching BACKGROUND agents. The main loop's `Stop` really did fire, so `turnActive` is honestly false and `idle` is honestly true — and the reader said *idle — nothing running* while the terminal two taps away drew `⏵⏵ 2 agents` and counted `59s · ↓ 73.4k tokens` against each of them. The fix is not a wider `turnActive` (that flag is the hook pipe's own fact and half the daemon rests on it being a sharp boundary) but a second fact beside it: `SessionInfo.agents`, read by the host off the CLI's own `subagents/` logs and retired by the parent conversation's own task-notification (host `agents.ts`). In the reader it is a rung of its own — under "waiting for your answer" (a question is owed an answer no matter who else is working) and under "working" (the turn is the bigger fact), but above idle — reading `2 agents running · 3m`, with ONE ROW PER AGENT under it: what it was asked to do (the `description` the Agent call carried), the tool it last called, and how long it has been at it. The count is not the progress; "2 agents running" answers how many and nothing about what, and the reason this view exists at all is that the CLI's own agent panel is a keystroke and two taps away on a phone. The same fact moves `sessionStatus()` from `done` to `coding` (`sessionFacts.tsx`), so the launcher row, the per-repo roll-up and the status filter cannot disagree with the reader — that ladder is one function for exactly this reason — and the turn-finished push says *Turn finished · 2 agents still running* rather than three words claiming the work is over. It changes nothing about what may be SENT: the CLI takes typing while it waits for its agents, and a heuristic over somebody else's log files is not something to let block a delivery.

- **Pinned header actions** (`ToolbarCfg.pinned`, `core/session/SessionHeader.tsx`): any `TOOLBAR_ITEMS` action can also sit in the session header. The terminal toolbar was hidden by `headerCollapsed` (the collapse toggle was removed, 1e7e94743 2026-10-07), is absent in reader view, and now behind the burger by default on a phone (below), so a collapsed session had no route to `files` (the artifacts the agent just produced) at all — and pinning is the reason the burger can default to shut. `renderToolbarItem(t, compact)` is the same renderer with two differences: compact is always icon-only, and it ignores `hidden` — pinning an action to the header is a normal reason to drop it from the toolbar below. Pins are configured in BOTH places that ask the question (the header-commands sheet's chip cloud and a per-row `Pin` in Customize toolbar), `files` is pinned by default (as are `browse`, `scrollback`, the reader's three and the `star`, each folded in once for devices whose saved config predates them), and unknown ids from an older build are dropped at load so a stale pin can't render an empty slot.
- the sync reading (was `netsync.ts`) — **the age of what is on the screen.** This app is built to keep rendering when the host is unreachable — snapshots of the session list, cached repo listings, cached gallery pages, a locally rebuilt scrollback — and every one of those design decisions is right. Their shared cost is that a screen from fifteen minutes ago is pixel-identical to a screen from a second ago, so the strip's middle slot (empty until now) says which it is.
  **Two facts, deliberately not merged.** *Last connected* is the newest frame the host actually sent — `ws.ts` already treats any inbound frame as proof of life, so `noteHostSeen()` stamps the same event — and explicitly NOT `readyState === OPEN`, which survives a tunnel that has already died and would let the strip claim a live link on a dead one. *Last full sync* is when the two halves the main screen is built from were both refreshed **on the current connection**: `session.list` (pushed over the socket after `hello`) and `api.repos()` (a separate HTTP call, which can fail or hang on its own while the socket is healthy). The time reported is the **older** of the two — taking the newer would let a fresh session list paper over a repo listing that has been stale for an hour. Adding a third screen-defining fetch to `SyncPart` automatically makes the claim wait for it, which is the intent: it is a statement about the whole screen, not about whichever call answered last.
  A part that landed BEFORE the current socket came up does not count, so a reconnect honestly reads `syncing sessions+repos…` for the second it takes — and if one half never comes back, the strip names the half rather than spinning forever. Offline, `syncSnapshot().syncedAt` is null (nothing is current, correctly) while `lastSyncEver()` still answers the question actually being asked, which is what the health sheet shows.
  Persisted like `netlog`, for the same reason: the `ws.ts` watchdog hard-reloads the page exactly when the link is at its worst, and a "last connected" that reset to *just now* on that reload would be a lie told at the only moment anybody reads it. Written through immediately on disconnect; while connected the stamp is a variable assignment with the localStorage write rationed to once per 10 s, because it fires on every inbound PTY frame.
### The raw-key row and CLI mode belong to the terminal

`Esc` · `Tab` · the arrows · `^C` · `↵` aim at a choice box, a menu cursor or a running turn on a
grid. In the reader that grid is not on screen: a box is answered by TAPPING it
(`PromptAnswer.tsx`), prose has no cursor to move, and what the keys do land on is invisible until
you switch back. So the row — and the CLI toggle that lives at its end, being the same thing with
the alphabet added — is **not rendered while the reader is up**. Reported as *"this is only for CLI
relevant but I see it in read mode as well"*, with the keys circled.

Two rules come with it:

- **`cliMode` reads the reader too** (`cliModeOn && !pending && !readerShown`) — the same "remembered,
  not applied" shape a pending session already had. It has to: the toggle is inside the row, so
  hiding the row while the pipe was live would leave the composer as a raw pipe with no way out of
  it. Switching back to the terminal puts the mode back, draft untouched.
- **`readerShown`, never `readMode`.** `readMode` is only the sticky preference; a backend with no
  `transcript` capability draws the terminal under it either way, and a rule keyed on the preference
  would take the keys off a live xterm. One derived value now feeds the `.reading` class, the
  transcript/terminal switch, the zoom overlay's target and the corner group's wording — which also
  fixes the zoom buttons, which on such a backend resized the reader nobody could see.

The button is LAST in the corner group, after the zoom pair, so it never moves. The group is
absolutely positioned against the RIGHT edge and grows leftward — the right-most child is the one at
a fixed place on screen, and everything before it slides. It sat first for exactly this reason,
which was the wrong end of a right-anchored row: the zoom buttons come and go at the ends of their
ladder and the reader switch is absent on a backend with no log, and each of those moved the toggle.
Reported as *"put the full screen toggle to the very right"*. The header's `menu` survivor is the
second way out, one button with two jobs — the peek in typing mode, ending full screen here — rather than a second
identical-looking button in the same corner, which is the confusion the reader's outline pair cost
once already.

**Not persisted**, deliberately: it is a mode you are IN, not a preference (`waterplane.typingRoom` is the
preference). A phone that boots into a hidden-chrome session whose only exit is one small corner
button is a worse first frame than one extra tap.

**What the button SAYS is `fullScreen`, not `fullMode`.** The layout keys on the derived value — one
mode at a time, and typing room owns its own way back — but the control was drawn from it too, and
those are different facts. With the caret in the box `fullMode` is false however the switch is set,
so on a session already in full screen the button showed *enter full screen*, and the tap then wrote
`true` over `true`: no state change, no re-render, a dead button. The cure was to stop typing, and
the thing people reach for that happens to blur the box is the view switch beside it — which is why
it was reported as *"happens often that I have to switch between the views until it works
reliably"*. Icon, `active`, `aria-pressed`, title and the value written are now one reading of
`fullScreen`; turning it on while typing room is already hiding the chrome changes nothing on
screen, which is correct — it decides what happens when the caret leaves.

**…and the button keeps the caret** (`onPointerDown={keepFocus}`, the same preventDefault the
header's two typing-room survivors carry). Without it a tap with the keyboard up blurred the box
first: typing room ended, the chrome came back, and the whole terminal — this button with it — moved
out from under the finger before the click could land. A tap that lands on nothing is a dead button
by another route, and it is the other half of the same report.

##### The mode belongs to the screen it was entered on

Three booleans, one screen, and the two remaining ways the mode outlived it — reported as *"happens
sometimes that I have to open the menu to be able to leave full screen"*, *"the button should only
have effects inside a session"* and *"the 2 status bars should always be visible in the main
view"*. `chromeMode.ts` is where all three now live, because each was a conjunction that read
correctly line by line:

- **`onSessionScreen` gates BOTH hiders.** The two strips this mode takes off the screen
  (`.net-pulse`, `.localrt-bar`) are mounted in `main.tsx`, OUTSIDE `App`'s tree, so they are hidden
  through an attribute on `<html>` rather than a class on a subtree. A mode left switched on
  therefore went on hiding them on the launcher and behind every sheet — screens that draw no
  control to switch it back on. Both hiders could get there: `fullScreen` is simply a switch nobody
  reset, and **`composeFocused` survives the back button** (React fires no blur on unmount — the
  same hole the `overlay` effect beside it patches). One gate on the SCREEN, rather than a reset per
  mode, is what makes that class of leak unreachable.
- **`fullScreen` also resets when the session screen is left** (`!activeId`). The gate above is what
  keeps the launcher's strips on screen; this is what keeps the mode from being a fact you cannot
  see — coming back into a session to find the header gone, with no memory of asking for it, is the
  state bug and not its symptom.
- **The peek suspends full screen too** (`!typingPeeking`). The peek asks for the chrome back
  WITHOUT giving up the caret; with full screen on it was asking one hider to let go while the other
  held on, so the ☰ appeared to do nothing and the only thing that worked was tapping it a second
  time once the keyboard had gone. Leaving the peek resumes whatever was hiding before it.

##### Alt+G, and why that letter (`fullScreenKey.ts`)

Asked for as *"a shortcut for full screen which is not yet occupied by the browser itself"*. The key
has to be free in three places at once, and most are not: F11 and Alt+D/E/F are the browser's, Firefox
adds its menu letters (English F E V S B T H, German D B A C L X H), and Alt+W, +O, +P, +T, +M, +V,
B/D/F/Y and Alt+Return are claude's own (Alt+W was the first choice, until the CLI's binary showed
`meta+w` bound to its workflow keyword). Alt+N is this app's. Alt+Z is a graphics overlay's on many
Windows machines, and moves on a QWERTZ keyboard. The press is caught in the capture phase, so a focused
terminal does not hand it to the CLI, and it runs the button's own `toggleFullScreen`.

### `TranscriptView.tsx`

- `TranscriptView.tsx` — reader view (markdown-lite, outline, find, unread watermark, busy strip).
  **The spinner waits for the CACHE, never for the host** (`probing`): `setLoading(true)` is
  synchronous and the IndexedDB seed is not, so `loading && !doc` used to win for the whole
  `TRANSCRIPT_TIMEOUT_MS` fuse — twelve seconds of black screen over a document already on the
  phone. `loading transcript…` may only render once the cache has been asked and had nothing; the
  cached-copy chip is raised by the SEED too, and says `savedAt` (when this phone wrote it down) as
  well as `updatedAt` (when the conversation last moved). `OutlineSheet` is the same rule.
  **Offline honesty:** with the socket down, status is labelled *last known* and the pulse stops.
  Tool calls obey `waterplane.readerTools` (`transcriptUtil.ts`, synced): `fold` (default — a run of 2+
  collapses to one placeholder, details load per turn on the first tap) / `list` / `full` (details
  ride along with the document). A lone tool call is never folded.

  **A partial screen block says so, and only offers the terminal while the terminal can still
  answer.** A `screen` block carrying `scrollable` (host `transcript.ts`) is the rows the CLI
  painted inside a panel it could scroll — what sat below the fold was never printed, so it is in no
  record anywhere. The reader states that under the block, and adds a *scroll it in the CLI* button
  ONLY when `scrollPanelOpen(status.tail)` still finds the panel's footer in the freshest bytes and
  the session is running with the socket up: scrolling the TUI is a REMOTE operation
  (`screenlog.ts`), so with the link down the gesture does nothing, and once the panel closes there
  is nowhere to send anyone. Failing either, the sentence stands alone — never a dead button
  (`Unavailable.tsx`). The tail is raw bytes and not a rendered grid, so a footer the CLI has since
  painted over is still sitting in it; the window is the last 2 KB, which keeps the claim to roughly
  the last repaint and degrades to *no button* rather than to a button that lies about where the
  text went.

  **The reader owns no buttons of its own.** It started with a bar — CLI, outline, find, `N new`,
  refresh — sitting directly under the session header, and on a phone that was a whole row spent
  restating what the row above it already carried: the header's reader/terminal button IS the CLI
  toggle (and it survives a collapse, which is the layout the reader is for), and the outline is a
  pinnable header action. So the controls were PORTALLED into a slot the header owned (`barSlot`,
  `.hdr-read`). That fixed the row and left a subtler version of the same problem: the slot was a
  strip the toolbar config had no say over — not orderable, not hideable, not unpinnable — sitting
  immediately right of the strip the user DOES control, so one header row was half configurable and
  half fixed. It is also exactly how a pinned `outline` and the reader's own outline toggle came to
  render as two identical `List` buttons side by side doing different things (sheet vs. inline
  drawer), papered over with a filter that dropped the pin in read mode.

  So the three are catalog actions now (`toolbar.ts`'s `READER_TOOLBAR_IDS`), pinned by default so
  the reader still opens with them in reach, and `runToolbar` reads each on the view that is up:

  - `outline` — read mode toggles the inline drawer, terminal opens `OutlineSheet` (the sheet in
    the reader would be a second copy of a panel one tap away).
  - `find` — read mode opens the in-page find (the document is ON the phone; it needs no host),
    terminal opens the host-side session search (there is no document to search).
  - `refresh` — read mode refetches; from the terminal it SAYS the terminal is live rather than
    being a button that does nothing.

  A tap reaches the reader as the `cmd` prop, `{kind, key}` keyed the way `jumpTo` is — the kind
  alone is an unchanged prop the second time, and firing find twice must act twice. Props rather
  than an imperative handle because the state stays where it is derived: the find hit count is
  `querySelectorAll(".tr-hit")` over the body, the unread count is the watermark against the loaded
  turns, and lifting either to `App` would mean a second copy kept in step by hand.

  What is left in the component is what a button cannot be — the find FIELD once it is open, the hit
  counter, the `N new` jump — and that strip draws in flow at the top of the reader, only when it
  has something to say, so a reader with nothing searched and nothing unread still spends no row.
  Existing devices have a saved `pinned` array, so the default never reaches them and the buttons
  would simply have vanished: `loadToolbarCfg` folds the three in ONCE and records that as
  `readerPins` INSIDE the config, which syncs with it — a marker in a key of its own would let the
  migration re-run on a second device and re-pin what was unpinned here.

  **The star went the same way** (`STAR_TOOLBAR_ID`, `starPin`). It was a fixed button of the session
  header, inside the `!headerCollapsed` half (the collapse was since removed, 1e7e94743 2026-10-07) — so the reading-room layout, the one you sit in through
  a long turn, was the one layout with no star in it, and "come back to this" is decided precisely
  there. The only other star is the launcher row, i.e. leave the session to mark the session. It is a
  catalog action now, so it can be pinned, unpinned, reordered and hidden like the rest, and it is
  the header-commands sheet's chip cloud that was missing it. It keeps a renderer of its own rather
  than the generic one because it carries STATE: filled when the session is starred, `star-pending`'s
  dotted underline while this phone's star is still unconfirmed, and absent on a queued open, where
  there is no session on the desktop to mark. Same one-time fold, same reason as the three above.

### `ForkTurn.tsx`

- `ForkTurn.tsx` — **the reader's two conversation verbs**, on the turn header that already holds
  `#N`, the clock and the copy button (one icon expanding an inline action row, not a nested sheet):
  *fork from here* BRANCHES, *reset to here* REWINDS IN PLACE. Both are one durable `session.create`
  carrying `forkAtTurn`; the host writes the log (`convfork.ts`) and resumes it. Reset is not
  destructive in this codebase's sense — the discarded turns are not deleted, the original stays on
  disk under its old id and stays listed in `ArchiveSheet` — and the confirm says exactly that;
  because it KILLS a running session where fork only creates one, it goes through `askConfirm`,
  naming an in-flight turn when there is one. Lifted out of `TranscriptView` for two rules worth
  stating once: which turns can be forked at all, and what a disabled action must SAY. A CACHED
  transcript is fine to compose from — a turn uuid is stable for ever — but the verb is disabled
  rather than queued, because a reset replayed an hour late kills a session that has since done an
  hour of work, which is `intent.cancel`'s argument exactly.
- `forkAnchor.ts` — **where a tap actually cuts, when the row you tapped is not in the conversation
  log.** The reader's document is not the log: a `/btw` is answered entirely in the CLI's own TUI and
  written down NOWHERE, so it reaches the reader as a `screen:<id>` turn rebuilt from waterplane's PTY
  capture (`host/transcript.ts` `screenCommandTurns`), and a resumed conversation's "(continued)" row
  plus every row of the history fallback are `t<N>`. Both used to answer a tap with the same refusal
  and two dimmed buttons — reported from the phone as fork "not working", on a session whose newest
  turn was a `/btw`. That refusal was accurate about the RECORD and useless about the REQUEST,
  because for a screen turn an exact cut point exists: **a screen turn changed nothing in the log, so
  the conversation state after it IS the state after the previous logged turn.** So the verbs stay
  live, the cut walks BACKWARD to the newest logged turn (never forward — a later turn is history
  this fork is meant not to have), and the row says which number it landed on, because the toast and
  the fork's title take the ANCHOR's number and an app telling two stories about one act is the thing
  this repo refuses everywhere else. A SYNTHETIC turn gets no such redirect and that asymmetry is the
  whole reason this is two rules: `t<N>` stands for real history that IS in the file under records
  the parse could not name, so cutting earlier would silently arrive with less conversation than the
  number promised. Pure and DOM-free (`forkAnchor.test.mjs`, `npm run test:unit`); the unavailable
  case now renders through `Unavailable.tsx` rather than as a disabled pair, which is the house rule
  it was quietly breaking.
- **"Here" is the START of the tapped turn** (2026-09-30). The verbs sit on the turn's header, above
  its prompt, and what a person reaches for them to do is take that prompt BACK — GitHub Copilot's
  restore-checkpoint and the CLI's own `/rewind`, and R-prompts-001 names the first. The first
  version kept the tapped turn and its answer, reported from the phone as "fork ignores the point":
  forked at #8 of nine, the copy was the whole conversation minus one line (host log: 294 of 314
  records), and *reset to here* on the fork's last turn changed nothing at all. The host still cuts
  AFTER a turn — `convfork.ts` is unchanged — so `forkAnchor()` now ALWAYS walks backward from the
  tapped row: over screen turns, stopping at a synthesized one, null when nothing logged comes
  first (turn #1 — a copy from there would be empty, and the row says so). The wire carries the
  anchor's uuid; every word the person reads carries the TAPPED number, as "before #N".
- **The confirm also peeks at the WORKTREE** (`core/launch/useLaunch.ts`'s `resetFileDrift`). "No file in the repo is
  touched" is the sentence people need first, and its corollary is the only way a reset can surprise
  you: the edits the discarded turns made are still on disk, and the reopened session has no memory
  of making them. A clean tree makes that a non-event, so the line is drawn only when there IS drift
  and it names the count — a warning that fires every time is furniture. It reads `api.gitStatus`
  and deliberately NOT `session.closecheck`, which is the precedent for asking this question but not
  a reusable one: its reply frame carries only a session id and App's handler treats any answer as
  "the user is closing this session" — a clean tree there sends `session.remove` on the spot, i.e.
  borrowing it would archive the very session the reset is about to reopen. Never blocks the dialog:
  an unknown repo, a refusal or a link slower than `DIRTY_PEEK_MS` all mean no extra line.

### `screenlog.ts` + `ScrollbackSheet.tsx`

- `screenlog.ts` + `ScrollbackSheet.tsx` — **scrolling the TUI is a REMOTE operation** (the pan
  becomes wheel bytes the alt screen consumes), so a dead or crawling link used to mean the gesture
  did nothing at all. Every settled grid is diffed against the last one (`@waterplane/shared`'s
  `absorbScreen`) and the lines that scrolled off are archived per session, in IndexedDB (store
  `screenlog`) so a cold start still has them. An upward pan with the socket down opens that archive
  instead — plain text, no host, and labelled as a reconstruction of what THIS device displayed. A
  flick is also ONE wheel write now, not one frame per line, and a wheel that WAS sent and moved
  nothing for 2.5 s says where the local copy is (the poor-link half). `packages/shared/test/screenlog.test.mjs`.

  **…and where the DESKTOP has more, the desktop wins.** The archive above is a reconstruction and
  it reads like one, which is the report: "it looks like a copy-paste result of random moments that
  duplicate lines and misses some as well." Both halves come from this device's vantage point, not
  from the rule (which is pure, shared, and the same on both ends). A session is only seen while it
  is on screen and the app is awake, so whole stretches were never captured — and a gap makes the
  next sample unanchorable, which archives the outgoing screen WHOLE and lands the same block twice
  on the way back. Gaps cause the duplicates.

  The daemon has neither problem, so it records the same thing from the one place that never stops
  watching (`host/screenlog.ts`, `GET /api/scrollback`, `api.scrollback`). Note what it is NOT: a
  replay. The CLI draws in the alternate screen, which keeps no scrollback, so replaying the raw
  bytes answers with one screen however long the session has run — shipping that as the preferred
  source left a sheet with 31 lines in it and nothing to scroll, over an archive this phone had
  been keeping for an hour.

  Hence the client rule: **the host's copy replaces this one only when it is actually more**
  (`history || lines.length > local.length`). `history` is the host saying it holds something
  beyond the current grid; a daemon that has just restarted does not, and must not talk the phone
  out of its own record. Asked ONCE per successful read — `linkUp` is in the deps so a tunnel that
  returns mid-sheet still gets asked, but `host` short-circuits it, or every flap would refetch and
  re-anchor the list under the reader's thumb. Which copy is on screen is SAID, with a third
  sentence for "the desktop answered, but with less" — a different fact from "the desktop could not
  be reached". The desktop's copy never claims to be the whole session. `packages/shared/test/screenlog.test.mjs` pins
  the client's shape, `e2e-screenrec.mjs` the recording itself.

  **A THIRD zoom, on the sheet** (`waterplane.scrollZoom`, `uiScale.ts`'s `scrollbackZoom` /
  `setScrollbackZoom` / `scrollbackFont`). The corner pair answers "I want to see more of this" on
  the terminal and on the reader; this sheet is where that want bites hardest and had no control at
  all. What is in it is fixed-width lines a terminal already wrapped at its own width, so a phone
  narrower than that grid wraps every one of them a SECOND time and a sentence lands in three
  pieces — which is what the screenshot showed.

  Own stored value, and neither of the other two. Not the console's: zooming the console resizes the
  GRID — the new cols/rows are reported and the host resizes the PTY — so reading an hour of history
  would reshape the session that wrote it. Not the reader's: that is prose that reflows, and the size
  that stops a terminal line wrapping twice is not the size that makes a transcript comfortable. The
  MECHANISM is the reader's, because the sheet is HTML — one `--ui-font` override on `.sb-body`
  (`readerScale(textScale(), zoom)`, clamped as a product), one repaint, no re-render of a thousand
  line divs — and the ladder is `nextReaderZoom`'s for the same reason. The pair sits at the right of
  `.tr-bar` on `margin-left: auto`, never an order in the flex: the hits group between it and the
  find field appears with the query, and buttons that walk across the bar as you type are two
  different controls under one finger. At an end of the ladder the button is ABSENT with the end
  named in a word (`Unavailable.tsx`), never dimmed.

### `cliKeys.ts`

- `cliKeys.ts` — **CLI mode**: the `CLI` toggle at the end of the special-keys row turns the compose
  box into a raw key pipe (`waterplane.cliMode`, per device, NOT synced), for driving the TUI rather than
  sending a prompt. Keystrokes go straight to `session.input` on the same undurable path as the
  Esc/Tab/arrow keys — nothing queued, nothing echo-checked, and the bar SAYS so when the link is
  down. Android soft keyboards report no `keydown` for letters, so the box holds a pad of spaces and
  every `input` event is diffed against it (`decodePipe`: appended = typed, missing = `\x7f`);
  `keyToBytes` covers what a diff can't see. Don't advance the baseline mid-composition, and don't
  reset the value through state — see the `cliKeys.ts` section above.

### `KeyRow.tsx` + `useChord.ts` + `KeysPop.tsx` — any key combination, from a phone

A phone keyboard has no Ctrl and no Alt, and claude binds most of what it does to them — its own
keybinding table (2.1.304) has `ctrl+o` transcript, `ctrl+t` todos, `ctrl+b` background, `ctrl+r`
history, `meta+p` model picker, `shift+tab` mode. The key row offered Esc, Tab, arrows, ^C and
Return, so every other shortcut was out of reach. Asked for 2026-10-20 as "a generic hotkey to the
console", after the on-screen hint chips (`keyHints`, host `keyhints.ts`) covered only the keys the
CLI happens to print.

Three layers, one encoding (`shared/chord.ts`, xterm's: `ctrl+<letter>` the C0 byte, `alt+` an ESC
prefix, `shift+tab` CSI Z, modified cursor keys `CSI 1;<m>X`; a combination a terminal has no bytes
for — `ctrl+1`, `shift+enter`, `ctrl+shift+b` — is REFUSED in a sentence, never sent as a
different key):

- **Hint chips** — the keys the screen names now; first in the row.
- **Sticky modifiers** (`useChord.ts`, rules in `chordState.ts`): `Ctrl` `Alt` `Shift` on the row,
  the way a terminal app's extra-keys row works. One tap holds it for the next key, a second locks
  it, a third lets go; the button SAYS `next` / `lock`, so a held key is never a guess. The next
  key is one on the row or a letter on the on-screen keyboard: while a modifier is held, `useCompose`
  widens `cliMode` by `chord.armed`, so the box is the key pipe for that one key — the letter never
  lands in the draft, and the draft is kept exactly as CLI mode keeps it. The bar says what is held
  and offers `let go`. The state lives in a REF as well as React state, because two input events can
  land before a render and the second must already see a one-shot modifier gone. `^C` ignores held
  modifiers (it is a chord already).
- **`Keys` list** (`KeysPop.tsx`, list in `cliShortcuts.ts`): claude's own shortcuts, one tap each,
  over the bottom of the grid (an overlay — a PTY resize repaints the whole screen). Taken from the
  binary's default table, not memory, and it says which version. Left out on purpose: `ctrl+d`
  (exits claude — one stray tap ends the session), `ctrl+g`/`ctrl+e` (hand the PTY to an editor the
  phone cannot leave), `ctrl+v` (the DESKTOP's clipboard), `ctrl+shift+…`. `esc esc` is two writes
  150 ms apart — one write of two ESC bytes reads as alt+esc.

`KeyRow.tsx` was lifted out of `TermArea.tsx` when the row grew past the core-file cap; the caller
still decides whether it is drawn (never for a pending session, never in the reader).

What the first review (2026-10-20) changed, each from a measurement:

- **ctrl+b is tmux's prefix.** Every session runs inside our tmux client, which ate a lone `\x02`
  and read the NEXT key as a tmux command (`d` detaches). The host now doubles every `\x02` it
  types into a pane (`sessions/tmux.ts`'s `tmuxLiteral`, both write paths in `sessions/drive.ts`):
  tmux's default `C-b C-b` is `send-prefix`, so exactly one reaches claude — what claude itself
  prints under tmux ("ctrl+b ctrl+b (twice)"). The prefix itself is left alone for a person who
  attaches at the desk.
- **Row order**: at 390 px the modifiers in front pushed ↓ ← → ^C Return off the first screen;
  the fixed keys come first now, modifiers after them.
- **The held word is a second line** on the key (`next` / `lock`) — worded inline it widened the
  key by 42 px and moved every key right of it under the finger between taps.
- **A held key lets go** on a session switch, the reader, a pending session and `seedDraft` —
  where neither the row nor the "held" bar is drawn, it would otherwise fire on the first key typed
  elsewhere. A hint chip lets go too (it is a whole key already).
- **Focus inside the tap** (iOS raises the keyboard only for a focus in the user gesture), and a
  one-shot chord that raised the keyboard puts it away again, so typing room gives the row back.

## Moved out of skill `web-term` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

Prose cut from `.claude/skills/web-term/SKILL.md` when it was groomed. Verbatim.

### `PromptAnswer.tsx` — the approve bar and the trust box

`PromptAnswer.tsx` — **the one card a choice box is answered by tapping**, drawn by the reader's
  `tr-ask` and by `QuestionsSheet`. The `approve` BAR under the terminal is GONE: it took its height
  from the PTY, so it was capped, clamped and three-sized — and on a six-option box with a paragraph
  each it still showed TWO, with four inside a scroll region Android draws no scrollbar on. In the
  terminal view a box is answered the terminal's way (press the digit); a card there only covers the
  CLI drawing the same question. So the surfaces that draw it are the two with a scroll of their own,
  and nothing here is capped or clamped. **One exception, the trust box** (`termAnswers.ts`, kind
  `trust` only): the terminal view draws this card as an OVERLAY at the grid's bottom (`.term-answer`,
  its own scroll, never a PTY resize), because it is a new person's first box, before they know the
  key bar, and 2.1.293 draws it unnumbered with the cursor on "No, exit". Widen that predicate only
  for a box with the same argument. **The commit row is never inside the option list** (on a
  multi-select Submit is the only control that answers). Every tap is still `answerPrompt` — durable,
  fingerprinted, refused host-side once the box is gone — **no new send path**; sharing one body is
  what stopped the sheet's copy sending a DIGIT at a `nav` box.

### `screenlog.ts` — the scrollback sheet's zoom mechanism

write. **It has the corner pair's zoom as a THIRD stored value** (`waterplane.scrollZoom`) — its lines
  were wrapped once by an 80-column grid and a narrower phone wraps them again, so smaller text is
  what puts a terminal line back on one line; never the CONSOLE's zoom (that reports new cols/rows
  and resizes the live PTY — reading history must not reshape the session) and never the READER's
  (prose that reflows is a different size question). Mechanism IS the reader's: one `--ui-font`
  override on `.sb-body` over `nextReaderZoom`'s ladder, the pair anchored right on `margin-left:
  auto` so the hits group appearing with a query cannot walk it under your finger.

### `useLinger.ts` — where it is used

`useLinger.ts` ("stay true for `ms` after `active` goes false") is used only by `core/queue/useQueue.ts` and `uploads.ts`, for the transient strips that are siblings of the terminal in one flex column: a mounted or unmounted strip changes the terminal's height, which refits the grid, SIGWINCHes the PTY and repaints the whole screen. `Terminal.tsx` itself reports geometry only when cols/rows changed.

### Second trim pass: measured numbers and incident stories cut from the skill (verbatim)

- TranscriptView.tsx / shared/working.ts: the old "esc to interrupt" anchor went stale and the reader said "working" for nine minutes with no sign it had stopped matching.

## Modules named by the groomed web skills (2026-10-17)

One short section per module that `web`, `web-chrome` or `web-term` now names and no note described before; the header comment of each file is the long form.

### `layout.ts` — phone or wide

`packages/web/src/core/layout/layout.ts`. The one store for "phone or wide", written only by the media-query listener `startLayout` installs and mirrored once to `<html data-layout="wide"|"phone">`, so CSS and the strips mounted beside `App` read the same fact. `WIDE_MIN_PX` is 1024 (a 300px sidebar plus an 80-column terminal); width only, pointer and hover decide affordances, never structure. No hysteresis: everything that must survive a crossing lives outside the frame. `layoutOf` is the query as a pure function, node-tested (`layout.test.mjs`); components read `useLayout()`/`useWide()`.

### `Workspace.tsx` — the frame, phone or wide

`core/layout/Workspace.tsx`. What `App` puts on screen: below 1024px exactly what App returned (sheet, else session, else launcher); at or above it a two-pane workspace with the launcher in `aside.ws-side`. Both layouts return the same two-slot fragment `[sidebar | null, main]`, so a crossing is a reflow and one debounced fit, never a new xterm.

### `LauncherScreen.tsx` — the screen with no session

`core/launcher/LauncherScreen.tsx`. Topbar, queue bars and banners, the ONE repo-grouped list, then recently-closed, recent and hidden lists, or the external `claude` processes when that view is chosen. Props are what App owns (`types.ts`); its own state is `useLauncherModel`'s module stores, which is why a filter survives the screen unmounting under every sheet.

### `ToolbarMenu.tsx` — the burger's menu

`core/session/ToolbarMenu.tsx`. How the terminal toolbar's items are DRAWN (stateful ones, a feature's own via `featureToolbarItem`, the generic labelled button) and the menu they make up. What a tap DOES stays App's `runToolbar`; a feature's command falls through it to `runFeatureCommand`.

### `PassiveScreen.tsx` and `passiveMode.ts` — the kids' phone

The one screen a passive device gets: its apps and how each update is going, when the desktop was last asked, and a small Unlock; no menu, no settings, no sessions, no socket. `passiveMode.ts`'s `bootMode` is pure: the host's answer when there is one, else the remembered mark (`LS.passive`), so a cold start with the desktop out of reach still opens passive. The host is the boundary (`host/passive.ts`); this is a courtesy (R-connection-011…014).

### `chips.ts` — what a count chip says

`kit/chips.ts`. `chipText(label, bucket)` is "label · 27 · 3.9 GB", `toggleChip` clears or moves the cut, `chipRows` makes one bucketing call per key. The number a chip shows and the cut a tap opens come from that one call (CLAUDE.md: a count on a control is a filter).
### `ptyTail.ts` — the attached session's PTY tail

`ptyTail.ts` holds the attached session's recent PTY bytes: `PTY_TAIL` (in memory) is what the reader's live status line reads, and `savePtyTail`/`loadPtyTails` persist it in IndexedDB so a cold start with no host paints the session instead of a black rectangle. It is IndexedDB and not localStorage because localStorage's quota belongs to the send outbox, which must never be evicted by our own growth. The stored `seq` is the load-bearing half: handed back as `resumeSeq` on the next `session.attach`, it lets a live host stitch only the delta onto the restored output; without it the attach goes out with `resumeSeq: undefined`, the host answers `full: true` and a whole scrollback is re-sent for nothing.

### `resetKeys.ts` — what a reset forgets

`resetKeys.ts` holds the two lists a RESET reads: what "reset UI settings to default" forgets (device keys only — how THIS phone draws the app) and what `BootGuard`'s hard reset keeps. A reset of the look must not delete anything a person wrote or chose for every device (header commands, pins, hint dismissals), and `storage.test.mjs` holds the list to that.

### `CliPeek.tsx` — the reader's empty state

`core/session/CliPeek.tsx` fills the reader's empty state with the TOP rows of the live screen (a fresh session opened in read mode has no turns, and "No turns recorded yet." over a blank screen read as broken while the CLI sat there with its welcome header). It is a DISPLAY, never a second terminal: no input, no fit and NO geometry report (the grid is sized to the geometry the PTY was last told, scaled with CSS to the column width — reporting a size from here would SIGWINCH the PTY). The first turn makes it fly into the CLI toggle.

### `useReaderPick.tsx` + `useTermPick.tsx` — pick lines

`core/session/useTermPick.tsx` picks lines ON the live terminal (ticks drawn over the CLI's own rows, the gutter inside the terminal's element so a pan still scrolls the TUI); `useReaderPick.tsx` is the same pick for the reader, whose lines are blocks (paragraph, list item, heading, quote, code block). Picks are held by their TEXT, not their row: after each repaint a pick is found again, and one that scrolled away is still picked and still quoted, the bar counting it as out of sight.

An extension may add a line to the reader's menu and a key to its bar (`ReaderActionDef`); each tick then also carries its place in the answer, taken when it was ticked, so a block the reader re-rendered away since is still handed over.

### `readerAnchors.ts` + `readerMark.ts` — which words of an answer

A block in the reader maps back to the answer it was drawn from: a turn, a text block, the source lines in that block. Two attributes on the box one text block is drawn in (`TvBlocks.tsx`), `data-turn` and `data-block`, and two on every block inside it, `data-l0` and `data-l1` (`Markdown`'s `lineTag`, 1-based, inclusive). The turn object itself is held beside the box in a `WeakMap`, so a pick names the document that was on screen and not a newer one with the same id.

- **Only an answer's text has them.** Thinking, prompts, tool results and a compaction's summary go through the same `Markdown` without `lineTag`, so nothing in them resolves.
- **A list item covers its sublist, and a sub-item has lines of its own** (`subLines`). The file viewer's review mode does not ask for `subLines`: a remark there names the whole item.
- **A markdown fence gets one plain box around it** (`tr-mdsnip-wrap`), the only element the tags add.

`setReaderMark` (SDK) marks one such place: `data-rmark` on the matching block, set from outside React like the pick's tick, because it moves every few seconds and a render of forty turns each time would be the cost of it. It is set again after every render of the reader, for the elements React made new. Lines that match no block exactly mean the blocks inside them, else the innermost one around them (`linesMatch`).

**The reader follows the mark only for a person who is with it** (`followMark`, pure): the block marked before is on screen, or it is the first mark and its turn is. Somebody who scrolled away stays where they are, and is followed again once the marked block is back on their screen. Nothing scrolls under a finger or within a second of a scroll by hand; it is asked again when the hand has been still. Which scrolls are by hand is told the other way round: every one that is not our own, so the wheel, a key, the scrollbar and a jump from the outline count without a listener each. A follow lets go of the tail (`stickRef`), or the next poll would drag the reader back down.
