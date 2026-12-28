# Web notes — config

_Moved verbatim out of [web.md](../../web.md) (settings, hosts and pairing, models, billing, sign-in, backend caps). Old deep links: see the index there._

- **The toolbar IS the burger's menu** (`waterplane.toolbarOpen`, the `Menu` chip beside the collapse
  toggle in the session header, `core/session/SessionHeader.tsx`). `.toolbar` was a permanent full-width row above the
  terminal, and on a phone that is a whole line of a 6-inch screen spent restating verbs that are one
  tap away twice over — pinned into the header (`ToolbarCfg.pinned`), or in the sheet each of them
  opens — while the thing you are actually reading gets pushed down by it. So it became a reveal,
  persisted per device, with the switch beside the OTHER control that decides how much of this screen
  the chrome gets. Revealing it, though, still produced the row: a sideways `overflow-x: auto` strip,
  and a sideways strip **gives no sign it continues**. Four chips fit a phone and the catalog is
  thirty-odd items, so everything past `gallery` existed only for someone who already knew to swipe a
  bar that looks finished. A vertical list of LINE ITEMS — icon gutter, then the name, every row on
  one left edge — names all of them on the axis a phone scrolls anyway.

  Five details worth keeping. **The switch is in the HEADER, not in the menu it opens**: a hide
  button inside the hidden thing is one you can only reach when you no longer want it. **The panel
  is a full-width flex child of `.topbar`, not an absolutely-positioned popover** — the argument
  `.nav-more` already makes for the launcher's menu: this header WRAPS, so a row is the one layout
  that cannot end up off-screen on a narrow phone. Living in the header also means typing room hides
  it for free (`.screen.typing .topbar > *:not(.hdr-typing-keep)`), which is why `styles.css` no
  longer lists `.toolbar` among the things that mode hides. **It is capped at `50svh` with its own
  scroll** — `svh`, not `vh`, because with the keyboard up `vh` is still the un-shrunk viewport and
  the cap would let the panel cover everything left; an uncapped thirty-item menu is the row-eating
  strip again, worse. **A tap is a CHOICE, so it shuts the menu** (`closeToolbarMenu`, writing the
  same `waterplane.toolbarOpen` key the burger writes — open and closed are one fact with one writer),
  except for `MENU_KEEP_OPEN`: `limit` cycles inherit → on → off and the star toggles (a plugin's switches in the `plugins`
  entry never call `dismiss` at all), so closing under the finger would mean
  re-opening to finish what one tap started. And **the labels are not optional any more**, so the
  customize sheet's *icons only* switch is gone and `ToolbarCfg.iconsOnly` is deprecated rather than
  deleted (it is in every device's persisted config, and this object is spread over the stored JSON —
  dropping the field hides it from the type, not from storage). A column of bare glyphs is a column
  of riddles; the label is the entire reason a menu beats the strip. The header PINS stay icon-only —
  they share one line with the session title (`renderToolbarItem`'s `compact`).

  Two things went with the strip. The **>=900px vertical rail** (`.term-area { flex-direction:
  row-reverse }`) existed only to make the horizontal strip vertical on a wide screen, which is what
  the toolbar now is at every width — two renderings of one control is how the two halves drift apart.
  And with the rail went the **width-split default**: `toolbarOpen` is simply shut until asked for,
  because a menu that is open before you ask for it is that strip again with a different shape.
  It renders inside the header, and not for a pending session (`toolbarOpen && !pending`; the
  header's collapse toggle and its `headerCollapsed` state were removed, 1e7e94743 2026-10-07);
  the pending session's `Unavailable` twin (`toolbar-cants toolbar-cants-menu`, taking the panel's
  own geometry) is gated identically, so the burger means one thing in both states.
- the pulse reading (was `netpulse.ts`) / `NetPulseBar.tsx` — **the permanent connection strip** (Settings → Tools → connection strip; `waterplane.netPulse`, off by default). The three readouts above it are all retrospective: the connection banner appears once the socket is already gone, `NetActivity` once a request is already slow, `NetHealthSheet` only when you go and open it. None of them answers the question actually asked on a bad tunnel — *"is it bad right now, or is the app just being slow?"* — and that question is asked from whatever screen you happen to be looking at. So: a 22 px bar fixed to the top of the viewport, above every sheet and overlay, with a state dot, the last ~30 probes drawn as a sparkline, and the current round trip in ms. Four decisions are load-bearing.
  **A graph, not a number.** A mean cannot tell a steady 250 ms apart from 30 ms with every fourth ping lost, and those two links feel nothing alike — the second is the one where a prompt appears to vanish. Unanswered probes are therefore drawn as full-height red marks and the line is BROKEN across them (bridging one would draw a line straight through the event the graph exists to show); a lone answered probe between two misses is drawn as a point so it isn't silently dropped. Offline stretches sample as misses too, because "there was no socket to ask over" is the same finding from the user's side.
  **It observes and never steers.** `ws.ts` gained `probe(timeoutMs)`, which times one ping→pong and resolves `null` on timeout — and does nothing else: no reconnect, no zombie verdict, no touching `awaitingPong`. `ws.ts` still owns when a socket is dead. A diagnostic that could tear down the socket it is measuring would make a slow-but-working path start dropping *under observation*, which is the one failure mode a readout must not have. (A pong carries no id, so the first pong back after a probe settles it even if it was really the heartbeat's — both are round trips over the same socket moments apart, and a correlation id would be a wire change for a graph.)
  **Its samples do NOT feed the `log` reservoir.** Same measurement, tempting to share — but `netlog.rttP95()` sizes the send queue's receipt deadlines, so probing every 3 s rather than every 12 s would silently change how long a prompt waits before being retried, as a side effect of a bar being switched on. A readout must not move the machinery.
  **Screens make room rather than being covered.** The bar publishes its height as `--ui-pulse-h` on `<html>` and `.screen` / `.sheet` add it to their top padding (0 when off). Every screen in the app is one of those two, so a sheet written next year is clear of the strip without knowing it exists — and the strip never hides a sheet's own header, which would have traded one blind spot for another. `NetActivity` is offset by the same variable. Mounted in `main.tsx` beside `App` (not inside it) for the same reason `HintLayer` is: `App` returns early from a dozen places, one per sheet. It asks for the health sheet by dispatching `app:open-nethealth`, the same arrangement `requestHostSetup()` uses.
  Probes run only while the page is visible — a backgrounded phone must not spend its radio on a graph nobody is looking at — so the window is "the last N pings", never a time axis, and the strip does not pretend otherwise. Per-device, not synced: switching it on spends *this* phone's radio and *this* phone's 22 px, which is exactly the trade a phone on a bad tunnel wants and a desktop on the LAN does not (`shared/settings.ts` records the reasoning).
- `UsageSheet.tsx` — Settings → Tools → **feature usage**: the host-side aggregate, most-used first, then a "never used" section, with a **copy report** button that yields markdown to paste into a coding agent, and a two-tap reset.
- **Toolbar order modes** (`features/toolbarCfg/store.ts`): the customize sheet toggles `manual` (drag/arrows, `ToolbarCfg.order`) vs `used` (auto, most-used-first from the local counters). The used-order is SNAPSHOTTED into `usedOrder` state — on mount, on session switch, on turning the mode on, and once a minute — never live per tap, so buttons can't move out from under a finger mid-tap.


### The background link watches every desktop (`shellLinkSet.ts`)

A phone with several desktops used to keep its native socket on the ACTIVE one only, so a vault
card raised by another desktop reached nobody once Chromium froze the hidden page (300 s) — the
in-app "waiting elsewhere" poll (R-connection-030) dies with the page. `shellLinkSet.ts` (pure,
node-tested) turns the saved hosts into `links: [{hostId, url, label}]`, active first, tailnet base
only (the service outlives the Wi-Fi a LAN route was checked on). `enableShellLink()` sends the list
AND the old single `url`/`label` in the same `start` call, which is the whole compatibility story:
an old APK reads the single fields, an old bundle sends no list. `resyncShellLink()` re-sends it
after a host edit (`refreshHosts`) and once per boot (an add or remove that reloaded), only while
the link is on and only when the set changed — it never asks a permission. The native side's tap
string becomes `host:<id>|<rest>`; `shellHostOpen` parses it and a different desktop means
`openFromOtherDesktop` → `switchTo(id, rest)` — the tap on the alert is the person's ask, so it is
the one place a switch follows from outside the app, and never without that tap. Reasoning for the
native half (per-link sockets, the one `/api/attention` summary per reconnect, no token yet):
`packages/app/README.md`, *One socket per saved desktop*.

### Text and icon size, as a setting

Asked for as accessibility and taste: *"being able to define font and icon size so it matches the
individual abilities."* It is a setting at all because of two facts about this codebase, neither of
them an accident — **every font size in the app is a `font-size: Npx` in ONE stylesheet** (298 of
them, 20 distinct values), and **every icon is a lucide `<svg>` that renders its `size` prop as a
`width`/`height` ATTRIBUTE** with a `lucide` class on it. So one multiplier on the root reaches all
298 through `calc()`, and a second reaches all fourteen distinct icon sizes through one
attribute-selector rule each. No component had to learn about this, and none can forget it.

**Icons could not ride `calc()`** — no stylesheet can multiply an attribute. But CSS `width`/`height`
OVERRIDE the attribute, so `svg.lucide[width="14"]` scales every icon drawn at 14 while keeping the
relative sizing components chose: a 12px chip icon stays smaller than an 18px header one. Scoped to
`.lucide` deliberately, because the app draws its own SVGs too — the pulse spark, the context graph,
the usage charts — and those are DATA. Scaling them would move the plot, not enlarge it.

**Per device, like the theme, and harder.** `shared/settings.ts` argues the theme case at length; a
phone at arm's length and a 27-inch display want different numbers out of the same pair of eyes.
What travels is the person; what does not travel is how far away the screen is.

**Two knobs, not one.** A single "UI scale" is tidier and answers the wrong question. Text too small
to read is an ability; an icon too small to hit is a thumb — this app already treats tap targets and
legibility as separate complaints, and wanting big text with compact chrome is not a contradiction.

**The clamp is on the way OUT, and it is the point of the tests.** These are numbers in
`localStorage` — a file a person can edit, and a place an older build may have written a different
range into. A 4× that survived would render an app nobody can reach the settings screen in to undo
it, which is the one failure this setting must not be able to cause. Unparseable reads as 1 and never
`NaN`, because `calc(13px * NaN)` is an invalid declaration and an invalid declaration drops the whole
rule — a typo in storage would UN-STYLE the app rather than mis-size it. The pure half lives in
`uiScaleSteps.ts` for the reason `downloadState.ts` and `costNotice.ts` do: a module that imports
storage cannot be loaded by a test.

**Two things are not CSS and are pushed**, exactly as `theme.ts` pushes its two: `index.html` sets
both properties inline before the bundle parses (a size applied when React mounts is a frame of the
wrong LAYOUT on every cold start, which is worse than a wrong colour because it moves things under a
thumb already travelling), and the TERMINAL is a canvas — `Terminal.tsx` reads the size for xterm's
`fontSize` and refits on change, since a cell-size change is a geometry change and the report that
follows is what resizes the PTY.

**That report was missing for as long as the setting existed.** The scale handler set `fontSize` and
called `fit.fit()` and stopped there, so xterm measured a new grid the host was never told about: the
CLI went on painting at the old cols and rows and the space the new size bought stayed blank until
something else — a keyboard opening, a sheet closing — happened to fire the ResizeObserver. A size
knob that only does half its job is indistinguishable from one that does not work.

#### The console's own zoom

Asked for as *"console zoom buttons so I can see more text on screen"*, which is **not** the question
the text scale answers, and that is the whole reason it is a second knob. Text size is about
eyesight and is right to be global; this one is about how many COLUMNS AND ROWS the CLI gets — a
smaller console font is a bigger grid, the fit reports it, the host resizes the PTY, and the TUI
redraws itself wider. The two wants are opposite as often as not: lists and sheets comfortably large,
the terminal dense enough that a diff stops wrapping.

It **multiplies** the text scale rather than replacing it (`termFontPx` in `uiScaleSteps.ts`, the one
place the rounding and the clamp happen), so somebody who set "larger" because they cannot read 13px
keeps that everywhere and zooming the console moves them relative to it. Its ladder is wider than
`TEXT_STEPS` in both directions because what stops those is the LAYOUT — two-line rows wrapping to
three — and a canvas that redraws in whatever cell size it is given has no such edge. What bounds it
instead is the pixel result: `TERM_PX_MIN`/`TERM_PX_MAX`, because 6px is not "dense", it is a smear a
person then has to undo, and the control that would undo it is in an app the text scale just shrank
too.

**At either end of the ladder the spent direction is not rendered** (`Unavailable.tsx`'s rule, and
`nextTermZoom` returns `null` to say so) — a dimmed button and a live one differ by an opacity nobody
reads on a phone. Nothing vanishes unexplained, because the readout between the two buttons is
carrying the size and says *smallest* / *biggest* when it is one. That readout is also what tells a
zoom that did nothing from one the clamp flattened, which is why `nextTermZoom` SKIPS a step whose
pixel result is the size already on screen rather than offering a button that visibly does nothing.

**Where the buttons are is not a detail.** They were a toolbar item first, and that was wrong twice
over: the toolbar is collapsed behind a burger by default on a phone, so the control for *"I cannot
see enough"* lived inside a closed menu, and it is a row you scroll sideways, so reaching it meant
losing sight of the only feedback this setting has. They float in the terminal's own top-right
corner instead — ABSOLUTE, never in the flex column, for `.conn-banner.floating`'s reason: a strip in
flow takes height off the terminal, a terminal that changes height refits, and a refit SIGWINCHes the
PTY, which the TUI answers by clearing and repainting the whole screen. A control whose job is to
resize the grid must not resize it by existing. It is a SIBLING of `.term-canvas` so a tap on it is
not also the canvas's "let me type here" tap in CLI mode, and it is not drawn over the CARD
explanations (a session that has not started, nothing cached) — there is no grid to resize yet, and
that corner is where the card's own words are.

**Typing room wants the same corner.** With the caret in the box the header is pulled out of flow and
its two survivors — outline and menu — float at the top right of `.screen`, which is where the zoom
pair already is: two controls stacked in one spot, one hittable and one not. The zoom drops below
them, keyed on the `data-typing` attribute `App` already stamps on `<html>`, so nothing has to be
threaded down into the terminal for it to know.

**No size on it.** A "10px" pill sat between the buttons for a build and was cut, because it answers a
question nobody standing in front of a terminal has: the text got smaller, which you can see, and the
number it got smaller TO is not something to act on — over live output it is one more thing in the
way. The pixel figure stays on the Appearance row, where the setting is being READ rather than used.
What survives in the corner is the END of the ladder, as a word: there the button itself is gone
(`Unavailable.tsx`: never a dimmed one), and a control that disappears without saying so is exactly
what that rule exists to stop.

The other entry point is the Appearance section, under the two knobs it multiplies, which is where
you go looking for a setting rather than where you use it.

**The reader/CLI switch moved into the group**, and off the header. It lived there because that row
survives a collapse — but full screen hides the header outright, so the one control that swaps the
whole view was missing from exactly the layout people read a long turn in, and the way back to the
terminal was to leave the mode first. It also belongs with these two by kind: full screen, zoom and
reader/terminal are the three decisions about how the view LOOKS, and the header is a row of session
VERBS. Its old rules come with it unchanged — no `active` highlight (the icon already flips to the
DESTINATION, and highlighting it in read mode painted a selected-looking terminal icon, i.e. the
opposite of the truth), and a backend that keeps no conversation log has no switch at all rather than
a greyed one.

That is also why the terminal's group no longer stands down over the full-card explanations. It drops
the ZOOM pair there — a blank terminal has no grid to make bigger — but the two controls that decide
which view you are in stay, or a phone opening an offline session with no bytes on disk would have no
way to the transcript it does have.

**The reader gets the same corner group**, because "I want to see more of this" is the same question
asked about the other document — but it keeps its OWN stored zoom (`waterplane.readerZoom`). A terminal is
a grid whose size the host is told about; a transcript is a page that reflows. Wanting the CLI dense
while the conversation stays comfortable is not a contradiction, and one value would have made every
console zoom a decision about reading.

The mechanism differs with the surface. Nothing is pushed at the reader: every size in the transcript
is already `calc(Npx * var(--ui-font))`, so the whole document re-sizes by overriding that ONE
property on its subtree — one repaint, no component told anything, the app-wide text setting's own
trick scoped to a branch. The wrapper carrying it is `display: contents`, so `.tr`'s `height: 100%`
still resolves against `.term-wrap`: the buttons must not move the thing they resize. What the reader
clamps is the PRODUCT (`readerScale`, 0.6–1.9) rather than either half, since the text setting is
already a factor in it — 0.45 of the app's smallest text is a page nobody can read the way out of,
and the way out is drawn at a size this very number owns.

Full screen follows it there: `fullMode` no longer excludes the reader, since the exit button is now
drawn on both surfaces — which was the only thing that gate was protecting. The special-key row is
the one thing that does NOT come with it (`.screen.typing.fullscreen.reading .keys`): in the terminal
those keys are the only way to answer a CLI with no keyboard up, and in the reader they answer a CLI
that is not on screen.

**The preview chips defeat their own rules on purpose.** The text chips carry a plain-px inline
`font-size` and the icon chips an inline `width`/`height`, because an inline style beats the
stylesheet and is not an attribute — otherwise each chip would render at the size it sets TIMES the
size already in force, which is how a preview lies.

### `syncState.ts` + `SyncMark.tsx` — is this anywhere but this phone?

Everything a person AUTHORS here is written locally first and synced afterwards —
prompt templates, the toolbar, hidden repos, the fan-out presets, and above all the PAD, which is by
design the last copy of words nobody has decided about yet. The write lands in `localStorage`,
`settings.ts`'s patch stamps and pushes it, the screen shows the new value at once. That is right,
and on this app's link it is also a lie of omission: **the value looks identical whether the desktop
has it or whether it is sitting in a phone that has been off the tunnel for a day.**

Nothing new goes on the wire for this. `routes/system.ts` already broadcasts `settings.update` to
every socket *"the writer included: the echo is what confirms the write landed"* — and
`applyRemoteSetting` recognised that echo, for years, only to drop it on the next line:

```ts
if (ts <= known) return; // our own echo, or a value we have already beaten
```

The receipt arrived and was thrown away one line before it could be recorded. `syncState.ts` is
where it goes instead, fed from the three points the truth already passes through: the `setItem`
patch (a local write is now outstanding), `applyRemoteSetting` (the echo), and `mergeSettingsDoc`
(the reconcile that lands on every connect, which is what makes a COLD START honest rather than a
stored guess).

**Four states, and none collapses into another.** `synced` / `pending` / `offline` / `superseded`.
`pending` and `offline` are split for `useRemoteResource`'s reason — *"waiting for the desktop"* and
*"there is no desktop right now"* are different sentences and only one is a reason to look for a
problem. `superseded` is **not** a failure: the HOST is last-write-wins on the whole value, so another
device's copy winning is an ordinary outcome a person nonetheless has to be able to see, and the
sentence says `nothing of yours was deleted` because the pad MERGES on adopt (`shared/pad.ts`, per
note) — which is what makes that true.
`unknown` is the fifth and renders **nothing** — the window between a cold start and the
`settings.all` on hello has no honest answer, and that window is exactly when a confident "synced"
would do the most damage. Nothing is persisted, for the same reason.

`SyncMark` is prose, not a dot. **A dot is the thing this replaces** — the green light beside a sheet
that has not reached the desktop since Tuesday — and the good state says so out loud rather than by
absence, because silence is what the broken version looked like. Mounted on `PadSheet`,
`SnippetSheet`, `FanoutSheet` and the Settings sheet; the colours are the app's existing semantic
four, since a fifth palette for a fifth subsystem is how "at limit" ended up being five colours.

#### The green check, and why muted was wrong

The first version drew `synced` as a **muted cloud**, on the argument that a reassurance should not
shout. That mistook the question being asked. *"Can I put the phone down now"* is answered yes or
no, it is asked at the moment of leaving, and a grey line beside grey prose is exactly the shape an
eye skips on a screen it is scanning for one thing. `synced` is now `--ok` and a `CircleCheck` — the
colour and the mark this app already means *"this happened and it worked"* by. The prose did not
change and is still the point: the check is what finds the line, the sentence is what the line says.

#### The half that does not go through `settings.ts`

A schedule, a work item, a session being opened — these are durable ops in `outbox.ts`, and the
proof they arrived is a different one: **the host's own listing comes back carrying the row.** An
ack says a frame was taken; the listing says it was stored, and only the second earns a green mark.
`queueSync({queued, failed, onHost, online})` is that rule, pure and tested, and it answers in the
*same five words* the settings half does — a person asking "is this anywhere but this phone" is
asking one question, and answering it with "synced" on the pad and "armed" on a schedule is how two
words for one fact become two mental models of one app. `SyncChip` is the row-sized rendering: a
chip carrying its word, with the sentence as its title (on the schedules sheet a card wears it only
when NOT on the desktop, and the head's `SyncSummary` says the good case once — ten identical
"on desktop" chips were noise, 2026-10-12), because a list is where the full prose
cannot go and also where the silence bit hardest — ten schedule rows, and no way to tell *armed on
the desktop* from *sitting in a phone on a train*.

It also fixed a real lie. `failed` had no phase, so a `schedule.save` that had **given up** stayed in
the pending list and drew the amber *queued* chip: the one row that will never arrive was the one
claiming to be on its way. `failed` outranks everything, the row says `not sent`, and the three
refusals under it stop saying "the desktop does not have it *yet*".

#### The all-clear, on the strip

`link.ts` takes one more pushed number (`noteOutstanding`), on `noteStuckSends`' terms — the rows
carry prompt text and this file may hold a count and never the words. It is the send queue **plus**
`outstandingSync(SYNCED_SETTING_KEYS)`, because a person putting the phone down does not distinguish
the two stores, and counting one of them would make the all-clear a lie about the other.

Three states, and the empty one is a state: a **count** while something is outstanding, a **green
check** when nothing is and something once was, and **nothing at all** otherwise. `everOutstanding`
is that last gate — an all-clear printed from a cold start is true and worthless, nothing was ever at
risk, and a strip that speaks on a good link is a strip people stop glancing at. It is **earned by the
device, not by the page**: a latch counting only this page's history went quiet on every reload, which
is exactly the wrong moment, because someone opening the app the next morning to check that
yesterday's queue drained is the person the reading exists for. The snapshot ORs it with
`doc.log.sent`, which is already persisted and answers the same question. It is withheld while a send
is stuck: *"all saved"* beside *"1 send stuck"* is a contradiction and the red one is the one to
believe. `NetHealthSheet` spells the same two facts out as *On this phone only*, and takes the `sends`
focus anchor when there is no stopped-sends section to take it. `QueueSheet`'s empty state reads the
same one number rather than inferring an all-clear from its own emptiness — the queue cannot see the
settings pushes, and *"Nothing queued."* answers a question nobody opened the sheet to ask.

**Fitting it into the strip's order of sacrifice.** 22 px already carried four readings, and measured
at 412 px with a transfer in progress a rigid fifth shoved the freshness label into an ellipsis — the
one reading that file explicitly protects, and the most useful one when the link is down. So the
green case is one short word whose SPAN clips while the check never shrinks: a green mark with its
sentence in the title, the hint and the health sheet is still the whole answer, and half a word is
not. The count does the opposite and never clips — `3` with the word gone still reads, `unsav…` does
not, and a number that might be truncated is worse than no number.

**Stars were the last surface with a pending state nobody could see.** `pendingStars` has always
existed — painted immediately, re-sent on reconnect, retired by `reconcileStars` when a live row
proves the host holds it — and rendered identically either way. It now carries a dotted underline
and a title that says which of the two it is. Not an opacity change: a dimmed control is how this app
used to say *"not clickable"*, and this one very much is.

**Already answered before this, and left alone:** the send queue (per-row status in Activity),
attachments (`attachState`), downloads
(`downloadStatus`) and file saves (never queued — the button is disabled offline *with the reason*).
The one deliberate omission is `intent.dismiss`, which is fire-and-forget by design: the host refuses
anything not terminal and anything already dismissed, so a lost one is a no-op rather than a fact
worth reporting.

- `Empty.tsx` — **what a list says when it has no rows, written once.** Sixty `div.empty` blocks
  across twenty-five sheets, most of them the same four-line ladder copied by hand — which is
  `useRemoteResource`'s own rot one level up: the hook made "the host refused this" and "the host was
  not reachable" different STATES, and then each sheet decided independently whether to honour the
  distinction and whether a CACHED list mentions its age at all (`stalenessNote` had one importer).
  `<Empty res empty thing noun>` renders the right one of loading/offline/error/nothing plus the
  age line — which appears above a NON-empty list too, the case a ladder guarded by emptiness cannot
  cover. `thing` stays in object position in every sentence ("so branches cannot be read"), because a
  template that must agree in number with a caller's noun will be wrong for half of them.
  `offlineNote` is what is additionally impossible; `note` is what is still possible.

### `CliHealthSheet.tsx`

- `CliHealthSheet.tsx` — **Decision 8's readout** (`shared/clihealth.ts`). One row per signal: name,
  verdict pill, `healthSentence()`, what it breaks behind a disclosure, the fallback last taken, and
  the captured sample. Nothing is re-derived — verdict, sentence, order and prose all come from
  `@waterplane/shared`, so the phone's row and the host's push cannot word one fact two ways. Seeded
  through `useRemoteResource` off the snapshot every arriving frame writes, so it paints with the
  tunnel down; a POINT-IN-TIME read (the host debounces its broadcast ~5 s and a verdict moves over
  minutes) with a re-read button. **The unprompted mark is the feature**: an amber/red chip in the
  launcher TOPBAR — not beside "N blocked", whose section is not rendered when no session is live,
  which is exactly when a broken heuristic gets noticed — plus one toast when an arriving rollup is
  WORSE than the last seen while the app is open. `healthy` and `unknown` render nothing; the rollup
  already encodes that rule.

### `LinkActions.tsx` + `BlockBar.tsx` + `openExternal.ts`

- `BlockBar.tsx` (`core/session/`) — **the one per-session card for what the session is blocked on**, picked by
  `blockOf(session).kind` (shared): `auth` draws the sign-in link card, or — signed out with no link yet — the card
  that sends `/login` through the queue (`compose.runHeaderCmd`, never a second send path); `net` draws the
  network-retry line (countdown, cancel / dismiss, retry now, turn off — `netRetryCancel` / `netRetryNow` /
  `netRetryTurnOff` in `netRetryCfg.ts`, the blocked sheet's own calls). `limit` / `spend` draw nothing here:
  the toolbar's limit control is their one session-level surface. One block per session: while signed out a
  network retry's line waits (`blockOf` precedence). A shell's links are not a block and stay `ShellLinksBar`.
- `LinkActions.tsx` — the link widget (open · copy link · copy code · paste code · url disclosure) that the
  claude sign-in card and `ShellLinksBar` both draw; they differ in data and wording, not in verbs.
- The sign-in flow and `openExternal.ts` — **signing in, from a phone.** The host publishes the rejoined
  link (`host/login.ts`); this is the button, above the approve bar: *open* (hand it to the browser),
  *copy* (the fallback when the hand-off does not happen) and — only while `awaitingCode` — *paste
  code*, plus a disclosure holding the URL itself, wrapping and selectable, because every automatic
  path here can fail and the last resort has to be the text in one piece. The code goes in on the
  RAW, undurable path: `deliverPrompt` proves a delivery by watching a turn start and a login starts
  none, so the verified path would conclude the Return was swallowed and press it five more times
  into whatever came next — and a code that short-lived is not worth queueing for a later flush.
  Text and Return are two writes with a gap. `openExternal` is the shell split: in a tab it is
  `window.open`, in the APK it is a main-frame `location.href` — the only form that reaches
  `MainActivity.guardNavigation`, which confirms and fires an `ACTION_VIEW` intent while the WebView
  stays put; `_blank` there no-ops or resolves against Capacitor's own asset server. Non-`http(s)`
  is refused: screen-scraped text is not a link. The Terminal-text sheet lists every link on the
  screen the same way. `e2e-login.mjs`.

### `ShellLinksBar.tsx` + `shellLinks.ts` + `features/shellLogins/`

- `ShellLinksBar.tsx` + `shellLinks.ts` + `features/shellLogins/` — **signing in from a shell session.**
  A shell has no sign-in flow of its own; any program in it may print a URL or ask the desktop to open
  one. The host publishes those as `SessionInfo.links` (`host/shelllinks.ts`, the `$BROWSER` shim); the
  bar beside `BlockBar`'s sign-in card offers *open*, *copy*, *copy code* (a device code is typed on the phone; on a
  clipboard refusal it is shown large) and *paste code*, only while `awaitingCode`, because elsewhere
  the keystrokes would run as a command. A link to the desktop's own localhost is a sentence, not a
  button, since the phone cannot reach it. `shellLinks.ts` holds the wording, pinned by
  `shellLinks.test.mjs`; it is not `shellLink.ts`, the Android background link. The logins sheet
  lists phone-finishable commands (`--no-launch-browser`, `--device-auth`, ...), inserts one into
  compose and never sends it, and warns on flows whose default redirects to localhost.

### The model picker groups by WHERE a model runs

Thirty ids in one alphabetical drop-down is a list nobody reads to the end, and the two facts that
actually decide the choice were not on screen at all: does this need the tunnel, and does this cost
money. So `ModelField` splits the catalogue on `BackendInfo.models.where` — chips reading
*On this desktop · 2* and *Hosted · 28*, and one `<optgroup>` per place.

- **A count on a control is a FILTER** (CLAUDE.md). Tapping *On this desktop · 2* shows exactly those
  two. The chip row is drawn only when there is more than one group — one group is furniture implying
  a decision nobody has, the same rule `showBackendPicker` applies to a host with one backend.
- **Local is FIRST, and that is a recommendation whether or not anybody calls it one.** This app
  exists to drive coding from a phone against the machine on your desk; the local models are the ones
  that work with no tunnel and no bill, and the top of a list is what people take.
- **`unknown` is a real third group, never folded into `hosted`.** An id the host said nothing about
  gets its own heading and its own sentence ("This desktop couldn't say where these run"). Defaulting
  the other way would file a local model under the heading that says it costs money and leaves the
  machine, which is the single mistake this whole field exists to prevent — and it is the mistake a
  `boolean` would have made structurally.
- **No map at all ⇒ one group ⇒ the picker it has always been.** The host sets no locality for
  claude, and an older desktop sends none, so `modelGroups` answers a single unknown group and the
  markup is pixel-identical to what shipped before. That is what makes this safe to put in front of
  every backend rather than special-casing opencode.
- **A filter with no matching group is not held.** Switching backend is how you get there, and a
  selection nothing matches is an empty list with no way out, so it falls back to showing everything.
- **A model chosen and then filtered out of view is still the model that will run**, so the field says
  so rather than looking empty-handed.

**The hosted disclaimer, and the rule that keeps it from becoming a lie.** A hosted model means the
prompt — and the contents of every file the agent reads into it — leaves this machine and lands on
hardware somebody else controls. That is worth a non-dismissible warning, and it is drawn whenever a
hosted model is IN PLAY: the group is open, **or the current value is already one**. The second case
is the one a group-only condition misses, and it is where the warning matters most — picker closed,
value set, and the next thing that happens is a session reading a private repo into somebody's
server.

**waterplane states what it structurally knows and never restates an operator's data policy.** Those terms
change without telling anybody, and an app that has baked one in will eventually assert, in its own
voice, something untrue about what happened to somebody's source code — the one failure here that a
later release cannot fix, because the code is already sent. So the sentence says the data leaves the
machine and is governed by the operator's terms *and points at them*, rather than summarising them.
`backendCaps.test.mjs` enforces it: the string may not name a vendor.

**"Free" is measured, not inferred from the name.** `models.zeroCost` is the ids the backend itself
prices at 0/0 (read out of `opencode models --verbose`), never a `-free` suffix. An absent list, or an
id missing from one, is UNKNOWN — and unknown is never drawn as free, because that is the direction
that costs somebody money. The extra line it earns is again about the CLASS and checkable by the
reader ("providers of no-charge tiers commonly keep prompts and completions to train on"), never a
claim about a named vendor's current contract.

The sentence under the chips is where the rest of it lives: a hosted model
needs the tunnel up and may bill. `WHERE_LABEL`/`WHERE_NOTE` are worded around what a person is
choosing between — where the bytes go, who pays — not around "provider", which is opencode's
vocabulary and not a fact anybody on a phone is thinking about. Rules are pure and node-tested in
`backendCaps.test.mjs`; the host half that determines locality at all is `docs/notes/host.md`.

### `LocalRtBar.tsx` + `localRt.ts` — the local runner as a strip

The connection strip's shape, applied to the other thing you only find out about once it has already
gone wrong. `link.ts`'s discipline throughout: ONE store, ONE writer (`noteLocalRtSample`), one
subscribe/emit, and it **observes and never steers** — nothing here touches a session, a launch or
the queue.

- **Five states, worded apart, and never collapsed**: holding · the runner is up and holding nothing ·
  the runner did not answer · polling is off on this desktop · this desktop didn't answer at all (an
  older waterplane that ignored the frame). The middle three would all be "no models" to a lazier readout,
  and they are three different things to do about it. Pinned as five distinct wordings by a set-size
  assertion, so merging two is a test failure rather than a subtle regression.
- **Misses are DRAWN, never averaged and never bridged** (the `Spark` rule): a sample where the
  runner did not answer is a full-height mark of its own. Interpolating across one would smooth over
  the exact event the graph exists to show.
- **The ring is memory-only.** Only the last sample persists (`LS.localRt`), so an offline open says
  "last seen: qwen3-coder:30b holding 18.2 GB, 2h ago" — a cached reading that says its age. A series
  rebuilt from an hour-old buffer and drawn as current is the stale-presented-as-live failure the
  whole readout exists to avoid.
- **Three modes, not two** (`off` / `while a model is loaded` / `always on`). `auto` exists because a
  strip about local models is noise on a phone driving a desktop that is not running one. `always`
  exists SEPARATELY because auto's vanishing act makes one thing impossible — watching a model *not*
  be there — and "nothing is loaded" vs "the runner did not answer" is precisely what this readout
  keeps apart. A bar that hides itself for both can only report good news. `auto` lingers
  `AUTO_LINGER_MS` past an eviction, or it would take the eviction off screen with it. **What `auto`
  does not save is stated on the settings row**: it still polls, because it cannot know whether to
  draw itself without asking — the saving is a line of screen, not battery.
- **The provider-prefix trap.** opencode ids are `ollama/qwen3-coder:30b`; the runner's `/api/ps`
  name is `qwen3-coder:30b`. Match without stripping at the FIRST `/` and the model already resident
  looks absent, so `memoryPressureNote` then warns about a "second model" that is the one already
  loaded. Asserted directly.
- **The pressure note is a SENTENCE and never a block.** Two local models on 64 GB genuinely may not
  fit and every switch reloads from disk — worth saying loudly, not worth refusing work over: the
  size of a model this host has never loaded is unknown, `memFree` understates what is available, and
  `keep_alive` makes the conflict transient. CLAUDE.md's "nothing applies itself", applied to a
  resource fact.
- **Tokens per second is absent**, by decision, with no placeholder. See `host.md`.

### `sysStat.ts` — the desktop's own numbers, in `LocalRtSheet`

The pure half of the four sections the runner sheet grew when "memory free 1.1 GB of 64.0 GB" turned
out to be the least useful true sentence on the screen (`host.md`'s `sysstat.ts` for the measurement
and the numbers).

- **The bar always adds up to the machine.** Slices are drawn against `memTotal` with the remainder
  as one explicit *available* segment, and a part that overshoots — two counters read microseconds
  apart — is CLAMPED rather than drawn past the end. A picture of a desktop fuller than it is would
  be the same lie the old number told, with better graphics.
- **A slice nobody measured is not drawn.** No 0-byte *compressed* row on a Linux host and no
  zero-width segment: an absent reader produces an absent slice, never a measurement of nothing.
- **The caption leads with AVAILABLE and still names FREE.** ~33 GB available, of which 1.1 GB is
  what nothing has touched at all — naming both is what stops the next person re-discovering the
  same confusion. macOS gets the cached-files sentence, Linux gets `MemAvailable` described as the
  kernel's estimate; one caption per `source`, never macOS's memory model narrated over a Linux box.
- **CPU busy and load average are both drawn, worded apart.** One is how much of the machine is
  busy over a named interval (`cpuSplitText` says the interval — 37% over four seconds and over four
  minutes are different claims), the other is how long the queue is. The busy figure needs a previous
  reading, so the first sample of a watch falls back to the load figure the strip has always shown.
  One bar per logical core beside it: 25% busy is either four cores flat out or sixteen ticking over.
- **Process rows are a FOLD and RSS is not a budget.** `procFoldText` says *23 processes* or *pid
  529* and never a pid standing for a fold; `rssSumText` says out loud that the column sums past the
  machine's memory because shared pages are counted per process.
- **The slow readers say their age** (`slowAgeSec`, only once it is worth saying) — the processes and
  the temperature are sampled on a longer cadence than the poll, and a 14-second-old table drawn as
  current is exactly what this whole readout exists to prevent.
- **An absent temperature is a SENTENCE, not a blank.** macOS keeps the SMC behind root, so the row
  says so and names the helper that fills it in — an unexplained gap reads as a broken app.
  `sysStat.test.mjs`.

### `hostedAck.ts` + `HostedAckSheet.tsx` — one acknowledgement before the first hosted launch

`ModelField`'s disclaimer is not enough on its own: a default chosen once is never seen again, the
per-launch ask is off by default, and every later launch is a repo-row tap with no model control on
the path. So the first launch that will actually send your code to somebody's server stops and says
so, once per device, resettable from Settings.

**The load-bearing rule is that unknown is never folded into hosted.** Only an explicit
`models.where[model] === "hosted"` gates. False for: no `backends` frame, claude, an absent backend,
a launch naming no model, `"local"`, an id the map does not name, and a verdict a newer host
invented. Defaulting the other way would put a notice about sending code to somebody's server in
front of every local and claude launch — which trains people to tap through it, destroying the one
thing it is for.

**The residual is stated rather than closed**: a hosted model reached via the backend's own unnamed
default slips the gate, because catching it means reading "no model" as hosted. `ModelField`'s
non-dismissible disclaimer covers that surface. The gate is client-side and **the host never refuses
a spawn over it** — nothing applies itself. It hangs off `askLaunchFirst`, the one seam all three
fresh-start sites pass through, and `createOp.test.mjs` fails BY NAME when a start site stops handing
its launch over, because a site that quietly un-gates itself is invisible on a claude-only desktop.

### The derived caps, and the `/compact` chip that contradicted the screen

A photograph of a live `opencode · ollama/gemma4:e4b` session settled an argument this file had
been having with itself. The strip under the toolbar said three things were absent — no reader
view, no context graph, **no slash commands** — and two rows above it, in the header, sat a
`/compact` chip. The chip was not broken in the way a dead button is broken. Its text went down
`submitInput` as `kind: "command"`, the backend's descriptor says `slash: false` and its
`isLocalCommand` is `() => false`, so the string arrived as an ordinary PROMPT: the binary was asked,
in English prose, to compact itself. The screen contradicted itself in a single glance, and the half
that won the argument was the half you could put a thumb on.

The fix is `splitHeaderCmds(cmds, canSlash)` in `headerCmds.ts` — pure, node-tested, and one call
per render feeding three consumers. What it returns is `{ shown, hiddenSlash }`, and the three rules
around it are all rules this repo already had:

- **Withheld, not deleted.** Header chips are SYNCED user data (`shared/settings.ts`): they follow
  this person onto every client they own. A session that cannot use one is not a reason to edit
  their configuration everywhere, so the manage sheet still lists every chip — it edits global
  config, not the session that happens to be open. It does say what that session is doing with
  them, as a fact about the session rather than as a reason to delete anything.
- **Withheld, not dimmed.** `Unavailable.tsx`'s rule: opacity is a verdict you have to already know
  how to read, and a `title` is invisible on a phone.
- **The count IS the cut.** The slash line in the cants strip carries "N of your header chips are
  Claude slash commands and are not offered here", and that N is `splitHeaderCmds`' own
  `hiddenSlash`, handed straight to `sessionCants`. One function, one number, one filter — the same
  rule the schedules chip and the sweep sheet hold to. A second pass over the list to count what a
  first pass removed is how a badge becomes a liar.

The predicate is `runHeaderCmd`'s own — `text.trimStart().startsWith("/")`, on the TEXT and never on
the title. The chip that is withheld has to be exactly the chip that would have been submitted as a
command, or the pair is worse than the bug.

**`canSlash: true` returns the list unchanged.** That is claude, and it is every host that never
sent a `backends` frame at all. A claude header is byte-identical, which is the acceptance rule for
the whole change and is pinned by name in `headerCmds.test.mjs` and `backendCaps.test.mjs`.

#### Three capabilities that used to be one, and why absent means "inherit"

`fork`, `resumePick` and `contextSeries` are OPTIONAL on `BackendInfo.caps`
(`shared/wire/backend.ts`) and that is not a formatting choice. They were implied by `transcript`
and `contextMeter` until a backend arrived with one and not the others:

- a conversation record this app may **read and must not rewrite** — so a transcript it cannot fork;
- a readable record with **no "pick an older conversation" list** this host knows how to drive —
  `prepare` refuses `"pick"` in words, so a button there offers a refusal;
- a **plottable history behind a screen that prints no gauge** — `contextMeter` is a statement about
  what the TUI PAINTS, and a series is a statement about what can be read back.

Shipped as `false`-defaulting booleans these would have deleted working controls from every desktop
one version behind: an old descriptor answers `undefined`, and `undefined` read raw is falsy.
So absent means **inherit what used to imply it** — `fork ?? transcript`, `resumePick ??
transcript`, `contextSeries ?? contextMeter` — and that resolution lives in exactly one place.
`hasCap` and `capReason` take these names alongside the plain ones; nothing else touches the
optional fields. A call site reading `b.caps.fork` itself is the bug, and **`local/no-raw-optional-cap`
(`tools/eslint/rules.js`) is what fails when somebody writes it** — `b.caps.fork`, `b?.caps?.fork`,
`b.caps["fork"]` and `const { fork } = b.caps` alike, with `backendCaps.ts` the one exempted owner.

That sentence used to name `backendCaps.test.mjs`'s `OLD_HOST_CLAUDE` case as the enforcement, and
it was wrong in the way a promised check is worst: that case exercises `backendCaps.ts`, so it pins
the RESOLUTION and cannot see a raw read written anywhere else — a `b.caps.fork` added to `App.tsx`
passed every test in the repo. A rule that is stated in a note and checked nowhere is a rule that
holds exactly as long as the next session happens to read the note, which is the same argument
`CLAUDE.md` makes about itself. The repo's own answer to this shape is a lint rule
(`local/no-storage-key-literal` for storage keys, `local/no-draft-clobber` for sheet drafts); this is
that answer for the three optional caps. `OLD_HOST_CLAUDE` stays, doing the job it always did: it
states the trap (`assert.equal(OLD_HOST_CLAUDE.caps.fork, undefined)`) and proves `hasCap` resolves
it.

`sessionCants` is the strip as ONE builder rather than four `capReason` calls at the call site,
because two of its rows are conditional on another row. The fork sentence is shown **only where a
reader exists**: with no transcript at all, the transcript sentence already says there is nothing to
fork from, and a second line makes one absence read as two. For claude it returns `[]`, so
`Unavailable` renders nothing and the session screen is unchanged.

What the caps then re-gate, each one a control the host's capability flip would otherwise have
exposed: *pick an older conversation* in **Recently closed** moves to `resumePick`; the reader's
fork/reset disclosure moves to `fork` (the whole disclosure, never a dimmed pair inside it); the
context chip splits its two questions — **whether it exists** is `contextSeries`, **whether it may
print NUMBERS** is `contextMeter`, and a backend with the first and not the second gets the chip
BARE: the icon, the word *context*, a door to the graph, and no figure. A number there would be the
measurement that never happened. `ContextSheet`'s `unmeasured` moves to `contextSeries` for the
same reason — keyed on the gauge it would have refused a graph that exists. The launcher's outline
button and the terminal corner's reader/CLI switch stay on `transcript`, which is now exactly the
right flag rather than a proxy for three.

#### Which conversation a reopen reopens

`resumeSessionId` on a `session.create` is one wire field, and the id that belongs in it lives in one
of two places on the row: `claudeSessionId` (claude's own uuid, the basename of the jsonl it keeps)
or `backendSessionId` (the backend's own id — opencode's `ses_…`). Two fields on purpose, for a
reason `shared/wire/session.ts` spells out: every log reader in the daemon turns the first into a
path under `~/.claude/projects`, so an opencode id parked there is a reader aimed at a file that will
never exist. `opencode.mts` (`packages/extensions/opencode/host/`) declined to carry an id at all rather than write one into that
field.

All four reopen/resume taps read `claudeSessionId` alone — the launcher's **Recently closed** row,
its **Resume recent** row, the hidden-recent row and the ended-session overlay's *reopen*. For an
opencode row that field is always absent, so every one of them fell through to the directory's
`--continue`: with two closed conversations in one repo, tapping the OLDER row carried on the NEWER
one. Nothing on screen was wrong. The row said *reopen*, a session opened, the title matched, and
the only thing that had happened is that you were in a different conversation than the one you
pointed at.

So there is one reader, `resumeIdOf`, and every reopen site goes through it. Not `a ?? b` at four
call sites: four hand-written copies of a two-field rule is how one of them goes back to reading a
single field, which is precisely the state this was found in. The two fields are never both set on
one row, so the `??` is a choice between a value and an absence rather than a precedence rule.
`createOp.test.mjs` pins it as a fact about the source — no `openCwd` call may read either field
directly, and at least four must go through the reader.

Three things travel with that fix, each one the same bug wearing a different hat:

- **`conversationOpen` uses the same reader.** The launcher hides a closed row whose conversation is
  already open live; built from `claudeSessionId` alone, that set said every opencode session was
  id-less and fell back to "is anything open in this directory", hiding a genuinely-closed
  conversation behind an unrelated one in the same repo.
- **The React `key` on a recent row** was `claudeSessionId ?? cwd`, so two recent opencode
  conversations in one repo were handed the same key.
- **The ended-session overlay's *reopen* built its launch override from model/effort/permissionMode
  and no `backend`**, which reopened an opencode conversation under claude — the wrong binary, not
  merely the wrong conversation.

**And the row says when it cannot be exact.** `capReason`'s `resumePick` sentence — *no
"pick an older conversation" list this desktop knows how to drive; reopening carries on the folder's
own conversation instead* — was reachable only from inside a session, which is after the decision it
describes and on another screen. It belongs on the row, and it is drawn there (`reopenCant`,
`CantInline`) under two conditions: the backend has no picker to offer instead, AND this row carries
no id to resume exactly. A row that has an id gets an exact reopen and nothing to warn about; claude
and every host that never sent a `backends` frame answer null and keep their exact pixels.

The row `title`s that said `claude --resume` / `claude --continue` are gone with it. A title is
invisible on a phone anyway, but it was asserting a command the row would not run, and naming each
backend's own flag instead would put a second copy of the host's argv table on this side —
`opencode.mts` (`packages/extensions/opencode/host/`) spells it `--session <id>`. `resumeHint` says the EFFECT, which is true for
every backend and is also the part being decided.

#### A compaction is not a blank message

`TranscriptTurn.marker: "compaction"` is the backend's own record of a conversation being
summarised: a user-role row carrying a compaction part and no text at all (measured on a real
store — exactly the rows with a compaction part are exactly the user rows with no text). Rendered
down the ordinary path it is an empty `.tr-you` quote block, which reads as a person having sent a
blank message: a claim about somebody, where the truth is a fact about the tool. So it is a labelled
DIVIDER (`.tr-mark`, built on `.tr-newmark`'s shape but muted — the unread mark is news, this is
bookkeeping), and it says what it means for what sits above it.

The other half of the new source is a non-change worth writing down: the reader's one
approximate-source test is `doc.source === "history"`, an equality and not `!== "jsonl"`. `"store"` (spelt `"opencode"`
while that was the only store reader) is a backend's own dated record read out of its store — as exact as the CLI's log — and a `!== "jsonl"`
would have libelled it as reconstructed terminal text. It also means an older phone meeting a source
it has never heard of reads it as exact, which is the correct default: the approximate one is the
one this app builds itself.

#### `windowFrom: "config"` — attributed, never measured

`contextPlot.ts`'s `axisNote` is the sentence under every chart, lifted out of `ContextSheet`'s JSX
where it was four nested ternaries about truthfulness. Every other `ContextWindowSource` is
something that was WATCHED: the TUI printed the window, or a conversation was seen to hold it, or
(weakest, and measured wrong before) the model id implied it. `"config"` is none of those — it is
opencode's `/config/providers` `limit.context`, what the tool believes it is permitted to send. A
model running locally may be holding far less than the configuration claims, answer happily, and
truncate without saying so.

So the number is still drawn — it is the best axis available and an attributed axis is the truthful
maximum here — and the sentence says **whose claim it is**: *"100% is 128k, as opencode's
configuration states it — a setting this app read, not something anybody watched happen."* It
borrows none of the vocabulary of the observed sources, and `contextPlot.test.mjs` pins that it
does not. The backend's own label comes down as a prop and falls back to a neutral noun, so a third
backend needs no edit. **No percentage is invented anywhere in this change**: the chip stays bare
for a backend with no gauge, and the graph with an attributed axis is as far as the truth goes.

### The per-session ask — `LaunchAskSheet.tsx`, `shouldAskLaunch`

The new-session defaults are a good answer for the session you are not thinking about, and the
wrong shape for someone who runs a cheap model for a quick question and an expensive one for the
work after it. Doing that against a default is three screens — change it, open, change it back —
and forgetting the last step is SILENT: the session starts, looks exactly right, and is running the
wrong binary until something about the output feels off.

So `waterplane.launchAsk` (synced, **off by default**) makes a fresh open stop and ask which backend and
model to run, starting from the defaults. Three properties carry it:

- **The answer is for that launch only.** Writing it back into the defaults would make the NEXT
  session inherit a choice made for this one, which is the same silent drift the sheet exists to
  remove. The settings screen stays the one place a default is set, and the sheet says so.
- **…but it is REMEMBERED, and that is a different claim.** Not writing the defaults back is not the
  same as forgetting, and conflating the two is what made this sheet read as broken: with the switch
  on, every launch re-posed the same question with the same wrong-for-you answer pre-filled, so the
  decision was made again by hand every time. `LS.launchLast` (per device, **not** synced) holds the
  pair last answered here and `launchAskStart` is where the two controls start — pure and tested,
  beside `shouldAskLaunch` for the same reason. Two rules make it a pair rather than two fields: a
  model id belongs to the catalogue it came from (`opus` means nothing to a local runner,
  `ollama/qwen3-coder:30b` means nothing to claude), and a remembered backend THIS host does not
  describe is dropped with its model. That second one is not about the spawn — `launchFor` lets an
  unknown id go out on purpose so the host can name it in words — it is about the control: a
  `<select>` whose value matches no option renders as the FIRST one, so a remembered `opencode` on a
  claude-only desktop would read "Claude Code" while carrying `backend: "opencode"` into the create.
  Per device because it is where a control on THIS screen starts, and because a pair synced to a
  tablet paired with another desktop can name a backend that host has never had.
- **Its two controls are `.set-row`, not bare `<label>`s.** They shipped as unstyled browser widgets
  flush against the screen edge, because the labelled-control styling in this app lives on that
  class — the settings screen's own rows — and `.form` alone has no horizontal padding at all. One
  class rather than a second rule, so the ask and the settings screen cannot drift into two looks
  for the same two controls.
- **It is never asked on a resume, and never over a caller that already decided.** Both refusals are
  in `shouldAskLaunch`, pure and tested, rather than inline in `openCwd`: a resumed conversation
  carries the launch it was recorded with, so asking there offers to continue it under a different
  binary — not a resume, a new session wearing an old conversation's id — and the archive's explicit
  claude, a relaunch and a worktree row replaying its own opts have each answered the question by
  passing a launch in.
- **The gate belongs to EVERY fresh start, and this shipped wrong once.** It was written into
  `openCwd` alone — the function whose name says "open a session" — which is not the one the
  launcher's repo rows call. `openRepo` and `startSessionWithPrompt` build their own create, because
  each carries something the others do not (a toast about what is already opening in that repo; a
  prompt chain whose `needs` ride in the same lane), so the switch was on, the sheet existed, and
  the tap people actually use started on the defaults without asking. It is the same failure
  `createOp.test.mjs` was written for — a rule true at some of the call sites — so it is pinned the
  same way: `askLaunchFirst()` is the one gate, each caller hands over the rest of its own tap as a
  thunk, and the test reads the source and fails by name when a fourth start site appears or an
  existing one stops asking. Fan-out is deliberately outside this: a sweep is ONE decision over N
  repos, made in its own sheet, not N questions.
- **Nothing is queued while it is up.** The sheet stands between a tap and a `session.create`, so
  closing it starts nothing and a reload is an answer of "not now" — which is why `launchask` is
  kept out of `PERSISTED_OVERLAYS` along with the pending open it is scoped to. Start calls back
  into `openCwd` with the answer as an override, so the create still goes through the one
  constructor and `wireLaunch` still strips a backend this host never described.

### One set of launch controls — `LaunchPicker.tsx`

- **The ask and the fan-out drew two different controls for the same decision.** The ask had the
  backend drop-down, the wheel (model × effort) and *a specific version…*; the sweep's row was a bare
  model `<select>` that could pick neither a backend nor an effort, so the owner met a second look
  for one choice and could not run a sweep on fable at `high` without changing the defaults.
- `LaunchPicker` is the ask's set lifted out whole; both sheets draw it and own the pick. What is
  REMEMBERED stays each caller's: the ask writes `LS.launchLast`, the sweep `LS.fanoutModel`, which
  is `null` while it equals the defaults (so a later default change reaches the sweep).
- The sweep's stored pick is read through `launchAskStart`, the ask's own guard — a backend this
  host no longer describes drops the pick whole. A pick stored as `{ model }` alone predates the
  backend control and meant the default backend, so it is read as that.
- A backend the host says cannot start replaces Run with the sentence, as it replaces Start on the
  ask: N launches that would fail are not offered. *Later* stays — a schedule fires when it may.

### `SettingsKit.tsx` + `settingsIndex.ts` — eleven spellings of a boolean

Settings had grown to seventeen sections and sixty-odd controls, written one at
a time over as many months, and the drift was measurable rather than a matter of
taste. Counted on the screen before this change, **a two-state setting was
spelled eleven different ways**:

| on screen | shape |
|---|---|
| `data saver: on` / `off` | label, colon, state — the majority |
| `auto-continue on` / `auto-continue off` | the label itself mutates |
| bare `on` / `off` | no label at all; the section heading was the label |
| `Return sends` / `Return newlines` | a verb flip, no state word |
| `remote-control` | no state word at all — only the accent colour said it was set |
| `ask every time` / `use these silently` | two unrelated labels for one switch |
| `also gating Tailscale` / `gate Tailscale too` | statement ⇄ imperative |
| `auto-fire ON` / `ask me (approve each)` | label, case and meaning all flip |
| `weekly ceiling: 90%` / `weekly ceiling: off` | the value stands in for the state |
| `Background link: starting…` | a state machine wearing a switch |
| `OS push: blocked in browser` | a third state wearing a switch |

Picking one of N was four idioms — chips in a `.hint-modes` row, a `<select>`, a
−/+ stepper, and a range slider — chosen per row rather than per KIND of
question. And the one that actually cost something: **an action was drawn as a
bare `.key`, which is pixel-identical to a switch that is off.** `token
statistics` opens a whole other screen; `data saver: off` toggles in place; they
were the same rectangle. You could not tell a door from a switch without tapping
it.

So the kit is one component per kind of decision, and the kind is visible before
the row is read: `SetSwitch` (label left, `on`/`off` pinned to the right edge,
the whole row a 44px target), `SetChoice` (chips — never a `<select>`, which
hides the alternatives until you commit to opening it, which is how `localRt`'s
third mode was invisible), `SetPick` (the one place a `<select>` is right: model
ids and numeric caps, a long or open list), `SetStepper` (absent at the ends,
never dimmed), `SetSlider` (the two budget ceilings, always with its readout),
`SetAction` (never wears the accent — that colour means *on*, and an action is
never on — with a chevron **only** when the tap opens another screen).

Three rows used `disabled` to mean "not now": push-to-host with no link,
*explain them again* with nothing dismissed, the oracle key test while it runs.
The first two are now `cant` — the reason as a sentence where the button would
have been, which is `Unavailable.tsx`'s rule and also the more useful answer
(*nothing has been dismissed yet* says what the count IS). The third is `busy`:
a verb that is running says so in its own glyph. The LAN password's `disabled`
until four characters went the same way.

**Compactness was the second job and it is prose, not pixels.** Every row
carried its full argument as permanently visible text — several of them four or
five sentences — so the screen was about forty phone-heights of things you had
already read. `SetNote` keeps one line and folds the rest behind the same
`hint-more` disclosure the context sheet uses. What never folds is an ABSENCE or
a WARNING, which is why `SetWarn` is a separate component and not a flag: the
reason a control is missing, and the thing that will bite you, are the sentences
that must be read without being asked for.

**Search is `settingsIndex.ts`**, pure and node-tested: one entry per row with
the words somebody would actually type. The keywords carry the vocabulary the
labels do not — "dark" for the theme, "font" for text size, "password" for the
LAN gate, "battery" for the background link — because the failure this is
written against is a person who knows exactly what they want to change and
cannot find the word the app chose for it. Terms are **ANDed, not ORed** ("tab
order" under OR matches every row with either word and stops narrowing
anything), and matched as substrings so a query narrows while you are still
typing.

Two rules here exist because the first cut got them wrong, and both were found
by driving the real page rather than by reading it:

- **A group carries no keywords of its own.** It did, and every word in the list
  matched every row underneath: `gemini` on the Sessions group meant searching
  for it returned all fourteen session rows — the backend picker, the model,
  both budget ceilings — instead of the eight about the oracle. A group-level
  word is a word about a dozen rows at once, which is the opposite of what a
  query is for. The group's TITLE still matches its rows, because searching
  "notifications" is a person asking for the group.
- **A group never skips rendering its rows.** It did, and the rows inside a
  hidden group never counted themselves, so the filter bar's denominator
  silently became *rows in groups that survived* — it read **"1 of 8" on a
  screen holding 54**. Now every row draws and hides itself, and only the
  SECTION is hidden: `gone` for the query excluding the whole group (exact, and
  it works on a WebView with no `:has()`), with a `:has()` rule for the case the
  catalogue cannot see — every row in a group conditional on the host and absent
  right now.

The counts the filter bar prints come from the render pass itself, not from the
catalogue's length: a good third of these rows are conditional (no oracle key,
not the Android shell, tabs switched off), and a denominator counting rows the
screen cannot show is a denominator that makes the filter look broken. The rows
push their ids into a tally as they draw; `SetFilterBar` is drawn **last** in
the markup and floated to the top with `order: -1`, so it reads this render's
finished counts rather than being one render behind a `useEffect`.

`settingsIndex.test.mjs` reads `core/settings/` and every feature `*Settings.tsx` back and fails when a rendered row
carries an id the catalogue does not name, or when the catalogue names an id
nothing renders — the same shape as `claudemd.test.mjs`. The failure it guards
is silent and asymmetric: a row with no entry is on screen and unfindable, and
an entry with no row puts a heading over nothing. Neither is visible in a diff.

**The seventeen sections are seven groups**, ordered by what brings a person to
the screen: Sessions · Notifications · Appearance · Writing & reading · Offline
& data · Connection · Tools & diagnostics. Three of the old heads — "Usage",
"Usage limit", "Usage budget" — were one subject filed three ways, with the
oracle (the thing that answers questions on your behalf) three screens further
down. The three always-on strips (connection, local runner, session tabs) moved
out of "Tools" into Appearance: a strip costs a line of *this* screen, which is
the same question as the text size, not a diagnostic. And the nine diagnostics
are a rack of doors rather than nine full-width rows with a paragraph each — the
label is the only thing that tells them apart anyway.

#### A blanket rule about a class this screen did not invent

The group-hiding backstop shipped as `.set-group:not(:has(.set-item)):not(:has(.set-door))
{ display: none; }` — "a group whose rows are all absent draws nothing". True of
the settings catalogue, where `SettingsKit.tsx` writes every row as a
`.set-item` or a `.set-door`. Not true of `.set-group`, which is a SHAPE five
other sheets had been using for months with plain `.set-row`s inside it: the
per-repo download rules (`PullSheet.tsx`), the local runner, the network health
board, the speed test and the app-update panel. All five went `display: none` in
one commit — heading still there, every switch under it gone — and the report
came back as *"I can not find the auto download settings anymore"*, about
controls that were in the DOM the whole time.

Both selectors are scoped to `[data-group]` now, which `SettingsKit` writes and
nothing else does. The rule this is an instance of: **a selector whose subject is
a class the screen did not invent belongs to whoever did.** `.gone` and
`data-group` are this screen's own marks; `.set-group` is a shared one, and a
rule that reads it as "mine" is a change to five other screens that no diff of
this one shows. `theme.test.mjs` parses `styles.css` and catches a literal
colour; it cannot catch this, because the CSS is valid and the HTML it hides is
in another file.

#### Where the per-repo rules are asked for

The auto-download rules are per repo and stored with the project, and the only
door to them was the Downloads sheet's rules pane — behind a picker holding
every repo, reached from a sheet about files that have already arrived. The repo
row's `⋯` menu in the launcher is where the question is actually asked, so it
has a *download rules* entry that opens the sheet on the rules pane with that
repo already chosen (`PullSheet`'s `rulesFor`). Read at mount only, and cleared
in `App` whenever the overlay is not that sheet: an ordinary tap on *downloads*
must still open on the files, not on a repo somebody picked ten minutes ago.

## Plugins on the phone, and the decision log (`features/plugins`)

The Gemini decision oracle was core code with its own wire (`oracle.*`), its own settings rows, two
toolbar chips (`oracle`, `propose`), a row tag and a log sheet. It is a plugin now
([plugins.md](../plugins.md)), and the phone side became generic: `features/plugins` draws whatever an
installed plugin DECLARES, and the phone never runs a line of plugin code — a plugin cannot break the
app, and the APK's verified bundle stays the only JS it executes.

- **`PluginsSettings.tsx` — one catalogued row, a section per plugin inside it.** A plugin's fields
  are dynamic, and `settingsIndex.test.mjs` requires every rendered row id to be in the catalogue,
  so a row id per field cannot exist. The one row `plugins` (Tools, after the rack; keywords carry
  "oracle" and "gemini" so the old search still lands) holds the plugin sections as NESTED controls
  with no id, which `SettingsKit` counts under their parent. Per plugin: name, version, description,
  the source path (so "which copy is this?" has an answer), the state — a load error VERBATIM, never
  paraphrased — the enable switch, its status line, env names with set/unset (never a value), its
  fields drawn by kind, and its global actions. `plugin.set` carries ONLY the changed key, and
  nothing when the value did not change. A typed number outside its range is refused in words
  (`parseFieldInput`), never clamped into a number nobody typed; a host refusal (`plugin.error`)
  shows in the same place. Number and text fields are drafts until *save*, and a host push does not
  overwrite a draft being typed; *reset to default* arms twice because a stored text (a system
  prompt) may be the only copy. Empty: "No plugins installed", and where they go.
- **`PluginsToolbar.tsx` — the session menu's `plugins` entry**, where the oracle's chip was, and
  `PluginBadges` on a launcher row, where its tag was. Per ACTIVE plugin: its toggles, the core's
  own "let <name> answer" switch when the manifest declared `answers` (default off, and always with
  the sentence that core still refuses permission/plan/trust/destructive boxes — the gate is
  core's, `answerGate`, and the switch is only one of its conditions), and its session actions. A
  toggle flipped back onto its default is sent as `null`, so the session follows a later change of
  default instead of pinning today's. Switches never shut the menu; an action is a choice and does.
- **`DecisionLogSheet.tsx` — the decision log** (overlay `decisions`), the old oracle log made
  generic: usage-limit rows (blocked → attempt → resumed / gave up) and plugin rows (the plugin's
  own outcome word, coloured when known, shown as itself when not). The source chips are FILTERS,
  and the cut says "n of N" with a clear button (`cutDecisions`, one function feeding both the list
  and the numbers). Reached from the launcher menu (`decisions`) and Tools' rack.
- **`suggestionBy.ts`** — a suggestion says WHO suggested (`byName`), and the model only when the
  plugin named one. It used to be the model id alone, which named no one once anything but the
  oracle could suggest.
- Legacy: sent-log rows with `source: "oracle"` still render, labelled as legacy, beside the new
  `plugin` source; the notification kind `oracle` became `plugin`.

## Modules a skill names but this file never covered

Written from the modules' own headers, same rule as [host.md](../host/frame.md#modules-claudemd-links-here-for-and-this-file-never-covered).

### `hosts.ts` + `hostBoot.ts` — several desktops, one phone

`hosts.ts` is the storage half of `shared/hosts.ts`: one host ACTIVE (bare `waterplane.*` keys), every
other PARKED under `waterplane.h.<id>.` (`storage.ts`'s `KEY_SCOPE` says which keys follow the host and
which the phone). A switch is two phases split by a reload — the asking page only writes
`waterplane.hostSwitch` and reloads, so no pagehide flush of the OLD host's memory can land in the NEW
host's bare keys. `hostBoot.ts` is a side-effect module and deliberately the FIRST import of
`main.tsx`: the park/restore has to run before any other module reads a host key into memory, and ES
modules evaluate in import order, so being first is the whole mechanism. Removing a host never
deletes its words — its row moves to `waterplane.hostsGone` so re-adding the same address restores its id
and everything parked under it. Android shell only; a browser is served BY one host and this module
is never asked anything. Screens over it: `features/hosts/` (own [README](../../../packages/web/src/features/hosts/README.md)).

### `shellNet.ts` — which network the phone is on

The page's half of the Android `ShellNet` plugin (`packages/app`'s `ShellNetPlugin.java`, documented
in [`packages/app/README.md`](../../../packages/app/README.md)). `current()`/`requestLocation()` resolve
a `NetState` (`shared/lanroute.ts`'s contract); the Wi-Fi name needs the location permission, so
`ssid` is `null` without it, never a guess. `window.shellNetChanged(state)` arrives as a JS
OBJECT, debounced, only on change, and is re-dispatched as the `app:shell-net` DOM event so a
listener needs no import from here. Inert in a browser: no plugin, every read resolves `null`.

### `lanRoute.ts` + `lanLink.ts` + `deviceToken.ts` + `hostRoute.ts` — taking the LAN route, and saying so

`lanRoute.ts` is the pure evidence-gathering half of `shared/lanroute.ts`'s decision: saved LAN +
auto on → matching SSID → a device token → the LAN identity → an `/api/health` probe →
`/api/lan/verify`'s HMAC, checked with WebCrypto — stopping at the first "no". `lanLink.ts` is the
runtime wiring: triggers (start, a shell net-change event, every socket reopen, a LAN failure), a
verified LAN is the only way onto the LAN, and a socket that drops while on the LAN reconnects to the
tailnet first and re-runs the ladder on that `welcome` — so the MAC is checked before every LAN
connect, not once per install. `deviceToken.ts` holds this phone's token for the active host (minted
over the tailnet, never sent to any origin but the host base, and never before the LAN address's MAC
checked out) and carries it as `Authorization: Bearer` and a `waterplane-tok.<tok>` WebSocket subprotocol.
`hostRoute.ts` is the one-writer store (`lanLink.ts` writes it) the route chips read: the connection
strip, the health sheet, and `features/hosts`' launcher menu row and switcher sheet.

### `features/hosts/` — the screens over the multi-host and pairing state

Host switcher, launcher menu row, session-header host name, Settings → Connection's "hosts" /
"pair another phone" / "paired devices" rows, the QR sheet (`HostQrSheet.tsx`, `qrcode-generator`)
and the paired-device list with revoke (`PairedDevicesSheet.tsx`). The folder documents itself —
read its own [README](../../../packages/web/src/features/hosts/README.md) first, per the router's rule
that a feature folder takes the sub-skill of the module it wraps.

**Why the phone polls the other desktops (2026-11-03).** A vault card raised by a paired desktop the
phone was not switched to never reached the person and timed out as a denial: the WebView's socket
and the APK's notify link both watch only the ACTIVE host. A host-to-host relay was rejected —
which desktops a phone has paired is a PHONE fact, peering is optional, and a peer token must never
reach device scopes — so the phone is the hub: `GET /api/attention` (read-only, token- and
Origin/Host-gated, refused to a passive token) on each other saved desktop, every 45 s while the
app is visible. Two rules carry the weight. The token is that desktop's own PARKED token and goes
only to its saved tailnet origin (`bearerForSaved`), because the patched `fetch` keeps an explicit
`authorization` header on any URL that is not the host in force. And a number is shown only from a
fresh read: an offline desktop keeps a sentence, never yesterday's count. The predicate behind the
count is `sessionWaits` in shared, the same one the launcher's own "N waiting" bucket calls, and a
waiting session's own `prompt` item is folded into it so a box is not counted twice. Chromium freezes
a hidden page after 300 s, so this covers the app on screen; the pocket case is the APK's (stage 2).

### `secretAsk.ts` — a password asked on a shell's screen

Reported from a phone: `sudo` printed `Password:`, the password was typed into the ordinary compose
box — in clear, with the keyboard capitalising its first letter — and then sat in the up-arrow
history (and, until acked, in the outbox and the saved draft). `secretAsk()` reads the cursor's row
up to the cursor (`Terminal`'s `onCursorLine`, at the same settle as the screen snapshot) and answers
only when that row ENDS with the ask — a program waiting on the line it just printed; a mention
mid-sentence or a prompt scrolled up a row is not one. While it answers, `useCompose` swaps the
draft box for a masked `<input type=password>` (an eye reveals it; `autocapitalize=none`, no
autocorrect) whose words are its own state: never `compose`, never `saveDraft`, never
`pushHistory`, never an outbox row. They go as raw keys through `sendInput` — the CLI pipe's path,
not a new one — because a password is the answer to a prompt that is waiting NOW: queued behind a
dead link it would be typed into whatever is on screen when the link returns, so offline refuses in
words. A false hit only masks a box, and `not a password` hides it until that ask goes. Shell
sessions only: claude's TUI draws the typed words on its own cursor line, so a prompt ending in
"password:" would read as an ask there. Shell composers also drop autocapitalize/autocorrect — a
shell takes commands, not sentences.

### `strayKeys.ts` — a desktop key typed at nothing goes to the terminal

The owner, on a 1430px window: *"if the user is on a pc with a keyboard he will expect that his key
strokes also work and not only the on screen buttons."* xterm already piped its OWN keys
(`Terminal.tsx`'s `onData` → `sendInput` → `session.input`) — measured in the demo, a click on the
grid and typing reached the CLI. What went nowhere was a key that landed on NO field: focus on
`<body>`, or on a sidebar button just clicked. That key now takes the same raw pipe (no new send
path; deliberately not durable, same as every other keystroke) and the terminal then takes focus,
so the rest of the word is xterm's.

What is never forwarded, and why: a stray **Esc** or **Ctrl+C** interrupts a running turn, and a
desktop hand presses Esc out of habit (the reason `Workspace.tsx` keeps Esc from leaving a
session) — so every Ctrl/Alt/Meta chord and Esc reach the CLI only from the FOCUSED grid. **Tab**
stays the browser's focus navigation, **Enter/Space on a button** activate it. The decision runs
after every other keydown handler (`escape.ts`'s `setTimeout(0)`), so a component that answered the
key has called `preventDefault()` by then, and it stands down while a side panel, a dialog or a
confirm is over the grid. Mounted by `TermArea.tsx` only while the grid is the view (not the
reader, not a pending session) — on a phone the session screen unmounts under a sheet, and a soft
keyboard cannot type at `<body>`, so the phone never meets it.

Two companions: the focused grid says so in words in its corner (wide CSS — a ring alone does not
say what the keys will do), and Ctrl+C over a SELECTION copies it (`attachCustomKeyEventHandler`)
instead of interrupting — what every desktop terminal does. Pure decision + listener tested in
`strayKeys.test.mjs`; the desktop journey asserts the hand-off.

## Billing profiles and dollar periods (2026-10-15, plan: docs/plans/billing-periods.md phase 3)

An API-key, Bedrock or Vertex account has no 5-hour or weekly window, so `?` chips and an empty weekly
card were a lie by omission. What the phone draws is decided by `hasScrapedWindows(profile)` (shared):
subscription, `unknown` and an older host that never sends `billing.status` keep the two windows
pixel for pixel; api/cloud draw the primary dollar period instead.

- **The chip** (`features/tokens/logic.ts` `usageFace`, `periodWords.ts` `periodChip`): `Oct $412 / $2000 ·
  on pace`, from the primary period (`primaryUsdPeriod`: capped before uncapped, then month, rolling 30
  days, week, day, span). A period nobody measured has NO chip; with none measured the chip is the bare
  gauge, a door into token statistics. Never `?`, never `$0`.
- **The card** (`PeriodCard.tsx`, token-stats extension): the host's cost window over the period (the
  host reads at most 35 days; a longer span says so in words). The hero is the document's own total, the
  composition strip is its split, and the repo and model rows fold the host's capped `rest`, so every row
  list adds up to the hero. Pacing (`pacing`, `pacingLine`) is shared's `linearPace` / `perDayLeft` /
  `projectedEnd` and is absent without a cap, without a reset edge, or in the first tenth of a period. The
  caveat that this is the local ledger at list price and not the invoice is the caption, once. On an
  api/cloud account with no configured period the card falls back to the calendar month in the phone's
  zone, uncapped, so it answers before anything is set up (the chip waits for a measured period).
  The week card and limit bars are not drawn on such an account; on a subscription host with a dollar
  period both cards show.
- **Settings** (`features/tokens/BillingSettings.tsx`): the profile (auto-detect or override; the note says
  what was detected) and the periods + caps form. Caps go out through `withLimit` / `withoutLimit` as a
  whole `budget.set`; a refusal is a sentence beside the field, never a clamp. The percent budget rows
  (session, weekly, leftovers) are absent on api/cloud. A cap holds automatic work only.


## Moved out of skill `web-config` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

### LocalRtBar.tsx + sysStat.ts — the free-memory caption

the caption **leads with AVAILABLE and still names FREE** (33 GB against the 1.1 GB that started this) with one wording per `source`

### ModelField.tsx + LaunchAskSheet.tsx — why the ask gates every fresh start

 — `openRepo` and `startSessionWithPrompt` build their own
  create, and gating only `openCwd` left the switch doing nothing for the launcher row.

### SettingsKit.tsx — the group that skipped its rows

— one did, and the rows inside never counted
  themselves, so the filter bar read **"1 of 8" on a screen holding 54**; only the SECTION hides

### HintChip.tsx — why a visible chip beside the long press

Long press is the right affordance for a
  toolbar, where an icon you cannot guess is one you will probe, and the wrong one for a screen of
  TERMS, where nothing suggests an explanation is there to hold down for. It carries

### `CliHealthChip.tsx`, `ModelWheel.tsx`, `ModelSheet.tsx` and `SettingsGroups.tsx` — files the config skill now names

- `features/cliHealth/CliHealthChip.tsx` is the launcher topbar chip over the health rollup; `healthy` and `unknown` render nothing (`chipShown`). It sits on the topbar, not beside "N blocked", because that chip lives inside a section that is absent when no session is live.
- `core/session/ModelWheel.tsx` is the live session's model + effort wheel popover (Apply lands it; `planPick` types `/model` and `/effort` through the queue where the CLI has them, `launch.relaunch` only where it does not). `core/launch/ModelSheet.tsx` is the "Switch model" overlay for the session on screen, chosen by what the backend HAS.
- `core/settings/SettingsGroups.tsx` holds the bodies of the three device-preference Settings groups (appearance, typing and reading, offline); the `<SetGroup>` tags and their ORDER stay in `SettingsSheet.tsx`, which `settingsIndex.test.mjs` reads.

### `brandMigrate.ts` — the rename's one-shot copy

`boot/brandMigrate.ts` runs first in `hostBoot.ts` (`runBrandMigration()`): every legacy-prefixed localStorage key is COPIED to the new prefix (never moved, never over a key the new name already has) and the `syncTs` stamps are rewritten to match; `copyLegacyStores()` does the same for the IndexedDB stores, awaited by `idb.ts` before it opens, and lists a target only after its copy finished so an interrupted run repeats safely. The copy itself is shared `brandmigrate.ts`.

### `pqKem.ts`, `nativeKeystore.ts` and `PairForm.tsx` — pairing and keys

`pqKem.ts` is ML-KEM-768 (FIPS 203), generic: key pair, encapsulate, decapsulate, knowing nothing about what the secret is for; the caller hybridises it with an ECDH exchange so the result holds while either holds. WebCrypto's own ML-KEM when the WebView has it (feature-detected by making a key), else `@noble/post-quantum`, a lazy `noble` file of its own (off the preload list, which pairing's `@noble/curves` would have grown by 32 KB) that the shell holds in its bundle, so it is on the phone with the link gone. The private half stays in the closure. `nativeKeystore.ts` is the page half of `ShellKeystorePlugin`: an AES-256-GCM key in the Android Keystore bound per use to a strong biometric, wrap/unwrap bytes only; every refusal is a `KEYSTORE_CODES` word, and a browser or older APK says `unavailable`. `PairForm.tsx` is the form that redeems a pairing code (`pairRedeem.ts`) and switches to the new host.

`pairPake.ts` is what runs before that form stores anything: PAKE first on every address, so a pairing with a new host is sealed even over the tailnet. What happens when it does not end in a seal turns on whether the address asked is plain. A protected one may go on to `redeem` with no question, because `no-password` is the normal state of a tailnet-only desktop and `closed` codes are meant to keep working there, and that reply is unsealed so Rule 1 holds. A plain one stops on any typed refusal, in the phone's own words, because nothing an unauthenticated reply says belongs on screen. Only a 404 or 401 at `start` reads as an older desktop and gets the one `Confirm`, worded for both readings; `s=1` takes it away, and an answer after a good `start` never counts, or a relay could let `start` through and force the question at `finish`. A code that went out plain is marked first, as a hash, in storage that outlives a killed app, for as long as a code can live: a relay that forced the `Confirm` knows it and could then play the PAKE host. `storeSealed` adds what a seal proves and still takes the address from `asked.base`; `sealedAsk` is the second question when a known desktop answers at an address its row does not hold, or a new desktop answers at one it does. Which desktop answers is `sameDesktop`'s to say, by the LAN secret this phone holds for the row and not by the id: a desktop states its id and its Wi-Fi address itself, and one that stated another's got that one's sign-in when it was paired at that address. With no secret to compare, a row's Wi-Fi address is a question of its own. For the same reason the box names the sign-in a re-pair ends by its hash (`pairBox`): it opens for whoever made the code. The desktop ends that one when the new one is first used (`settle` in `deviceledger.ts`), not when it hands the new one out: `sealedAsk` comes after the seal and can still be answered no, which keeps the old sign-in, and a reply can be lost on the way. `pairNative.ts` is the shell's half, and holds two different ids on purpose: a TLS pin is keyed by the row, because the native link and pull hold only that, and the update key by the desktop's own `hostId`, which is checked against `signed.hostId`.

`features/appLock` uses the same plugin for an optional app lock: a fingerprint card over the Android app at start and after a minute away (`appLock.ts` holds every decision, pure and tested). `AppLockSettings.tsx` is its Settings › Connection row, shown in the native shell only. Turning it on or off takes one authentication each way and the pref is written only after the sheet passed; where it cannot be turned on the row says why in a sentence (`lockRowCant`: old app, no sensor, nothing enrolled, no screen lock, or the old key path on a plain-HTTP route), never a dimmed switch. A lock that is on always shows its switch. Turning off from a key the phone already reset needs no sheet (`lockVerdict`), any other refusal keeps it on.

### `askRules.ts` and `AskRulesHere.tsx` — ask rules on the phone

The list of ask rules lives on the desktop (`GET/PUT /api/askrules`; the PUT is bound to the list's `rev` and confirm-gated); the phone edits a copy and sends the whole list back. `askRules.ts` is the pure half: every function returns the NEXT list for a tap to send, and suggested rules are added only by a tap. `AskRulesHere.tsx` is the per-repo half in Repo readings (one on/off per rule, written as `offIn` with the repo's `worktreePath`). A running session keeps the rules it launched with, and a refusal is the host's sentence verbatim. Plan: docs/plans/agent-authority.md section 2.

### Second trim pass: measured numbers and incident stories cut from the skill (verbatim)

- SettingsKit.tsx (full original bullet): - `SettingsKit.tsx` + `settingsIndex.ts` — **the Settings screen: one component per KIND of   decision, and a catalogue of what is on it.** A boolean was once spelled eleven ways and picking one of N four ([web.md](#moved-out-of-skill-web-config-2026-10-17)); and **an ACTION was   a bare `.key` — pixel-identical to a switch that is off**, so `token statistics` (a door) and   `data saver: off` (a switch) were the same rectangle. Now: `SetSwitch` (label left, `on`/`off`   pinned RIGHT, whole row the target) · `SetChoice` (chips, never a `<select>` — a drop-down hides   the alternatives, which is how `localRt`'s third mode was invisible) · `SetPick` (the ONE place a   `<select>` is right: a long or open list) · `SetMulti` (SEVERAL of a closed set — chips that latch; what an empty pick falls back to is in the NOTE, never a dimmed chip) · `SetStepper` (absent at the ends) · `SetSlider`   (always with its readout) · `SetCustom` (a body no kind fits; still a catalogued row) · `SetAction` (**never wears the accent** — that colour means *on* — and   a chevron ONLY when it opens another screen). `disabled` is gone from three rows: `cant` draws the   REASON where the button was (`Unavailable.tsx`), `busy` is a running verb in its own glyph.   **`SetNote` folds all but one line** into `hint-more`; **`SetWarn` never folds** — an absence and   a warning are what must be read unasked. **Search is `settingsIndex.ts`** — keywords carry the   words the LABELS do not; its matching rules (AND, substring, no group keywords, group title   matches) are pinned by `settingsIndex.test.mjs`.   **A group never skips rendering its rows** (one did, and the filter bar read "1 of 8" on a screen holding 54); only the SECTION hides   (`gone`, exact and `:has()`-free, plus a `:has()` rule for a group whose every row is absent).   **The counts are the RENDER's, never the catalogue's length** (a third of the rows are   conditional): rows push their ids into a tally, and `SetFilterBar` is drawn LAST and floated up   with `order: -1` so it reads this pass rather than trailing a `useEffect`. Screen ⇄ catalogue   ⇄ manifest group agreement is `settingsIndex.test.mjs`'s. The screen is SEVEN groups (`SETTING_GROUPS`; their ORDER is `core/settings/SettingsSheet.tsx`'s, which `settingsIndex.test.mjs` reads); the three always-on strips live in Appearance.   **`local-sessions`** (*local model sessions at once*: desktop default · 1 · 2 · 3 · no limit) writes the synced `LOCAL_SESSIONS_KEY` (`localSessionsSetting`, `""` deletes the key ⇒ the desktop's `WATERPLANE_LOCAL_SESSIONS`, else 1); the host's `localslot.ts` reads it.
- LocalRtBar.tsx (full original bullet): - `LocalRtBar.tsx` + `localRt.ts` + `sysStat.ts` —   **the local runner as a strip**, the link store's shape: one store,   one writer, **observes and never steers**. **FIVE states worded apart, never collapsed** (holding ·   up-and-holding-nothing · did-not-answer · polling-off-here · this-desktop-never-answered); **misses   DRAWN never averaged or bridged**; **ring is MEMORY-ONLY**, only the last sample persists so an   offline open says its age. **THREE modes** (`off`/`while a model is loaded`/`always on`): `always`   is its OWN choice, not a stronger `auto` — auto's vanishing act makes watching a model NOT be there   impossible, and a bar that hides for both can only report good news; auto LINGERS past an eviction;   the row SAYS auto still polls. **Strip the provider prefix at the FIRST `/`** or the resident model   looks absent and the pressure note lies. The pressure note is a SENTENCE, never a block.   **Tokens/sec absent, no placeholder.** `sysStat.ts` is the DESKTOP half of the sheet   (`host/sysstat.ts` measures it): **the memory bar always adds up to the machine** — slices against   the total, remainder as one explicit *available*, an overshoot CLAMPED never drawn past the end —   **a slice nobody measured is not drawn** (no 0-byte row standing for an absent reader), the caption   **leads with AVAILABLE and still names FREE** with one   wording per `source`, **CPU busy and the load average are BOTH drawn and worded apart** (busy names   its interval; the first sample of a watch has no delta and falls back to load), **process rows are   a FOLD** (`23 processes`, never a pid standing for one) with `rssSumText` saying the column   overlaps, the slow readers **say their age** (`slowAgeSec`), and an absent temperature is a   SENTENCE naming the helper, never a blank. `sysStat.test.mjs`.
- ModelField.tsx / LaunchAskSheet.tsx (full original bullet): - `ModelField.tsx` + `LaunchAskSheet.tsx` + `LaunchPicker.tsx` — **choosing a model, and choosing WHEN to be asked.**   (The live session's switch is `core/session/ModelWheel.tsx` and `core/launch/ModelSheet.tsx`.)   `LaunchPicker` is the backend/wheel/effort/version set, ONCE: the ask and the fan-out's sweep row   both draw it (they were two looks for one decision); the caller owns the pick and what is remembered.   `ModelField` is the one model control before a session exists (new-session defaults + the ask):   ONE drop-down with *Aliases* and *Versions*, the typed field only for a genuinely empty catalogue,   and **a stored id the catalogue does not name shown as ITSELF** — a `<select>` whose value matches   no option renders as the first, so it would otherwise read back as "default". `LaunchAskSheet` is   `waterplane.launchAsk` (synced, **off by default**): a fresh open stops and asks backend + model,   starting from the defaults. **The answer is for that launch only** — it never writes the defaults   back — **but it IS remembered**: `LS.launchLast` (per DESKTOP — class `host` in `storage.ts`, parked on a host switch — not synced) holds the last answered   pair and `launchAskStart` starts the controls on it, dropping it **as a pair** when the backend is   one this host does not describe (a `<select>` off its options renders as the FIRST, so the control   would say claude while the create carried opencode). Its controls are **`.set-row`, never a bare   `<label>`** — that class is where labelled-control styling lives and `.form` has no gutter.   **Never on a resume and never over a caller that already decided** (`shouldAskLaunch`, pure   and tested; a resumed conversation carries its recorded launch). **Nothing is queued while it is   up**, so closing starts nothing and the overlay is deliberately not reload-restored. **The gate is   EVERY fresh start's, not `openCwd`'s** (`openRepo` and `startSessionWithPrompt` build their own create). One helper   (`askLaunchFirst`), callers hand over the rest of their own tap; `createOp.test.mjs` fails by name   on a fourth start site. Fan-out is out of scope: a sweep is ONE decision over N repos.
- resumeIdOf: read as `claudeSessionId` alone (all four taps were), an opencode row names no id, falls through to the directory's `--continue` and, with two closed conversations in one repo, the OLDER row reopens the NEWER one — silently.
- PluginsSettings.tsx: a plugin's fields are dynamic, so a new catalogue row per plugin would fail `settingsIndex.test.mjs` and could never be searched.
- ModelField disclaimer: the second trigger (the current value is hosted) is the case that matters; a restated third-party data policy changes, and the app would be asserting something untrue about code already sent.
