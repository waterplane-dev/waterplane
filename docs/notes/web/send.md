# Web notes — send

_Moved verbatim out of [web.md](../../web.md) (compose, queue, outbox, attachments, pad, send sheet, dictation). Old deep links: see the index there._

> The queue sheet (`QueueSheet.tsx`), the Activity and Schedules sheets and the Backlog's rows that this
> page names are gone: waiting work is one list ([what lives where](../backlog-architecture.md)), and what
> the queue sheet did is on its "Not sent yet" page (`features/waiting/`). The reasons below still hold.

- `ws.ts` — `HostConnection`: single WebSocket, message queue while reconnecting, JSON encode/decode of shared types.
- `dialFuse.ts` — **a dial that never completes is cut and dialled again.** A WebSocket handshake stuck in CONNECTING fires no `onclose` until the browser's own TCP connect timeout (minutes on a phone whose 5G path was swapped under it), and `ws.ts`'s 1 s retry runs only after a close; the reload watchdog is armed by a wake or a tap, not by a drop while the app is in front. Observed 2026-10-27: tailnet ping direct at 240 ms, an upload landing over HTTP, and the socket on *connecting* until a manual reload. So every dial arms a fuse — 10 s, doubling per consecutive cut to 40 s so a link that is merely slow still gets a dial long enough to finish, reset when a socket opens — and on expiry the socket is detached (a late open or close from the abandoned handshake cannot touch its replacement) and the ordinary retry dials again. The first fuse outlasts `RELOAD_AFTER_MS`, so a wake's reload is never pre-empted. Nothing is re-sent from the fuse: frames wait in the RAM queue for the next `onopen`, and the outbox retries with the same ackId. Pure timing in `dialFuse.ts` (node-tested); the wiring in `ws.ts` is pinned by source in `dialFuse.test.mjs` because `ws.ts` cannot load under node.
- **A resize repaints the whole screen — so layout churn IS the flicker** (`Terminal.tsx`, `sessions.ts` `resize`, `useLinger.ts`). `.term-wrap` is `flex: 1`, so every strip that mounts above or below the terminal (the queue bar, the composer's upload row, the connection banner) takes height from it; the container resize refits the xterm grid, the fit reports new geometry, the host SIGWINCHes the PTY and the claude TUI answers a SIGWINCH by CLEARING and redrawing everything. That is why the flicker was never confined to the strip that caused it, and why it appeared exactly during sends and reconnects — the moments when those strips come and go. Four rules keep it down: geometry is reported only when cols/rows actually CHANGED (a keyboard closing, a re-fit, a reattach mostly land on the same grid), `sessions.resize` no-ops on an unchanged size (the one place every client and every reattach passes through — `repaintTerminal`'s deliberate rows-1 jiggle still differs, so it still forces its redraw), transient strips LINGER (`useLinger`) so a burst of sends or a retrying upload is one mount instead of one per attempt, and their height is stable across states (`.outbox-recover`'s `min-height`, the upload track always rendered, a "sent"/"uploads done" frame of the same shape). The connection banner does not participate at all: it FLOATS inside `.term-wrap` (`.conn-banner.floating`), because a flapping tunnel is precisely when it mounts and unmounts, so the indicator for a bad link was repainting the screen twice per blip.
- `LinkActions.tsx` + `BlockBar.tsx` + `openExternal.ts` — **signing in, from a phone.** The host publishes the rejoined sign-in link (`host/login.ts`); this is the part you can press. Rendered above the approve bar in the terminal view, amber rather than the approve bar's alarm-red — nothing is broken and nothing is blocked, there is a link to open. Three actions in the order the flow needs them: **open** (hand it to the phone's browser), **copy** (the fallback for a phone whose browser hand-off does not go where you want, and the only path that works with no hand-off at all), and **paste code**, offered ONLY while `awaitingCode` — outside that window the same keystrokes land in the composer as a prompt. Under a disclosure sits the URL itself, wrapping anywhere and selectable: every automatic path here can fail (a blocked popup, a clipboard that needs https, a browser that refuses the intent), and the last resort has to be the text in one piece rather than the six fragments on the terminal. It scrolls rather than growing, for the reason the approve bar's own height is capped — the bar takes its space from the terminal, and a bar that grows makes the CLI repaint. **The code goes in on the RAW, undurable path, on purpose.** `deliverPrompt` proves a delivery by watching for a turn to start, and a login code starts no turn: it goes into the CLI's login field, not the composer. The verified path would therefore conclude the Return had been swallowed and press it up to five more times into whatever the flow moved on to. Queueing it is meaningless for a second reason — a login code is short-lived, so a send saved for a later flush is a send that will be refused when it arrives. Text and Return are two writes with a gap, per the raw-input rule: sent as one chunk the TUI reads them as a paste and the Return becomes a literal. Clipboard content is sanity-checked (non-empty, no whitespace) and every refusal says which wall it hit, because a clipboard read fails silently as an empty string in three different ways. **`openExternal` is the shell split, and getting it wrong is silent in both directions.** In a browser tab it is `window.open(url, "_blank")`. In the Android shell that is the wrong call: Capacitor turns multiple windows off, so `_blank` either no-ops or punts the URL to the phone's browser, where it resolves against Capacitor's own local asset server and loads nothing — the same trap `Markdown.tsx` and `routing.ts` each document from their own side. What works there is an ordinary main-frame navigation: assigning `location.href` is the only form that reaches `MainActivity.guardNavigation`, which sees another origin, asks "open in your browser?" and fires an `ACTION_VIEW` intent while the WebView itself never navigates. Only `http(s)` is handed to the platform — a `javascript:` or `intent:` URL scraped off terminal text is not a link, it is an injection — and a refusal or a blocked popup is reported, never swallowed. The **Terminal text sheet** lists every link on the screen through the same `findUrls`, which is what makes a non-login URL reachable too. `e2e-login.mjs`.
- **CLI mode — the compose box as a key pipe** (`cliKeys.ts`, the `CLI` toggle at the end of the special-keys row, `waterplane.cliMode`). The send path is deliberately heavy — queued in `outbox.ts`, carried on an ackId, typed host-side by `deliver.ts`, echo-checked against the rendered screen and submitted with a verified Return — and all of that is what makes a prompt survive a dead tunnel. It is also exactly wrong for *driving the TUI*: picking a file in `/resume`, walking a menu, answering a free-text box, typing `y`. There the keystroke IS the interaction, the CLI echoes it itself, and a queued-and-confirmed delivery of the letter `y` is slower AND less correct than sending the byte — which is why the Esc/Tab/arrow row has always been undurable (`sendInput`), and why the alphabet had no way in at all: the only route for a letter was the composer, which would have run it as a prompt. In CLI mode every keystroke goes straight to `session.input`, raw, on that same undurable path and for that same reason (a key aimed at what is on screen right now is meaningless replayed onto a screen that has moved on). The phone is why `cliKeys.ts` exists rather than a `keydown` handler: **Android soft keyboards do not report `keydown` for letters** (keyCode 229, or nothing), only `input` events on a focused editable — so the box holds a PAD of spaces and every input event is DIFFED against it (`decodePipe`): text appended is text typed, characters missing are backspaces (`\x7f`), a rewritten tail is delete-then-retype. Padded rather than empty because Backspace in an EMPTY field is the one keystroke Android may not report at all — there has to be something to delete for the deletion to be observable — and SPACES rather than zero-width characters, which the IME folds into the word it is composing and hands back as autocorrect. The DOM value is reset synchronously inside the handler (React would restore it after the event anyway, but two events landing before that restore would both measure against the pad and double-count deletes), the baseline is deliberately NOT advanced mid-composition (`compositionend` diffs the finished word whole), and autocorrect/autocapitalize are off — a rewritten word is an invented keystroke, and half of what gets typed at a TUI is not a word. `keyToBytes` covers what no diff can see (Return, Tab, Esc, arrows, `^<letter>` from a hardware keyboard); Backspace is left to the diff, since it already shortens the pad. The box shows the pad and nothing else (`.pipe`, transparent text, accent caret): what you type is already on the screen above, echoed by the CLI, and a second copy down here is only a second place for it to get out of step — the compose draft is untouched underneath and comes back when the mode is off, because losing a half-written prompt to a mode toggle makes the toggle something you think twice about. A tap on the terminal focuses the pipe (the gesture anyone who has used a terminal already has — xterm's own hidden textarea stays pinned `inputmode=none`, which is what stops a special-key tap from summoning the keyboard). The compose bar loses Send, Queue, when-idle and later — there is nothing sitting in the box to aim anywhere, it already left — and says the one thing the durable path guarantees and this one does not, naming it outright when the socket is down: these keystrokes are dropped, not held. Not on the synced allow-list: it is not a taste but which way you are driving THIS device, and a desktop with a real keyboard and a phone in a pocket want opposite answers.
- **Local scrollback — the pan that needs no socket** (`shared/screenlog.ts`, `web/screenlog.ts`, `ScrollbackSheet.tsx`, `idb.ts` store `screenlog`). `claude` draws in the ALTERNATE screen buffer, so xterm has no scrollback of its own and `Terminal.tsx` translates an upward pan into SGR mouse-wheel bytes for the TUI to consume — a REMOTE scroll. With the tunnel down those bytes went nowhere and the gesture did nothing at all: no movement, no message, the one thing a phone is picked up to do when the link is bad. Nothing local can recover the TUI's own buffer, but every line that was ever DISPLAYED passed through this client, so it is kept: 400 ms after the writes settle the visible grid is read (`gridText`) and diffed against the last one, and the lines that scrolled off the top are appended to a per-session archive (capped at 4000 lines, persisted to IndexedDB, newest 12 sessions — the one cache here that cannot be re-fetched, since the wire never carries the TUI's scrollback). **The diff anchors on the TOP of the new grid**, never on whole-grid equality: the bottom of a claude screen is a composer, a spinner and a token count that redraw several times a second whether anything scrolled or not, so any bottom-sensitive rule reports "everything changed" continuously and fills the archive with near-identical screens. Leading blank rows are skipped (their count moves between repaints) and an all-blank grid is treated as a repaint in progress, never as a scroll of everything. A grid with no anchor at all IS a full repaint — a view opening (`/usage`), a `/clear` — and the outgoing screen is archived whole, which duplicates a conversation screen when the view is closed again: the deliberate trade, since dropping it would lose content. An upward pan with the socket down opens `ScrollbackSheet` on that archive (also on the `scrollback` toolbar item and a button in the offline chip): plain wrapped text in a native scroller, opened at the bottom where the terminal was, with find/next/prev, and labelled as a reconstruction of what THIS device rendered — output that scrolled by while the app was closed was never here, and the reader view (cached transcripts) is where older conversation lives. The live grid is snapshotted BEFORE the sheet renders, because the sheet unmounts the terminal. Wheel sends are also batched into ONE write per flick instead of one frame per line — a dozen round trips on a bad link is the other half of why scrolling felt broken. `packages/shared/test/screenlog.test.mjs` pins the rule, including the round trip: a document walked through a scrolling window must come back whole, in order, once.
- `headerCmds.ts` — **header commands**: user-configured one-tap chips between the session title and the view controls. They are in the HEADER rather than the terminal toolbar because the header is the one bar that survives `headerCollapsed` (the collapse toggle was removed 2026-10-07, 1e7e94743) and reader view — a `/compact` you fire every few minutes should not cost an expand, a sheet and the keyboard. A tap goes through `submitInput()` (outbox + ackId), never a bare socket write, so a chip tapped on a dead tunnel queues like anything else. Storage is `{ list, removed }` in `waterplane.headerCmds` (synced through the host, like snippets/presets/toolbar cfg — see `web/settings.ts`) so a later build's NEW default can appear without resurrecting deleted ones, and an emptied list stays empty. The editor is `SnippetSheet` reused (same `{id,title,text}` shape) — do not fork it. Entry points: the pencil/`+ command` chip at the end of the row, and the customize-toolbar sheet.
- `toast.ts` / `ToastLayer.tsx` / `ToastLog.tsx` — the one-sentence reply. Module-level state, mounted once beside `App`; see the `HintLayer` note below for why neither may live inside `App`. **Two later fixes, one report** — *"toast like notifications that disappear too fast to read and also don't list in the notification list"*. Both halves are the same bug: a sentence this app judged worth saying was reachable for 2200 ms, once, and then existed nowhere. So (1) the clock is the LENGTH OF THE WORDS — `toastMs()`, a base plus reading time per character up to a ceiling, pure and node-tested, and deliberately base PLUS rather than the larger of the two, since a `max()` gives "copied" and a forty-character explanation the same three seconds, which is the complaint; the toast became a BUTTON so the ceiling costs nobody anything, and the tap only takes it off screen. And (2) every toast is also a ROW, in a bounded durable log the notification feed renders under its own heading. Durable because the failure mode is a reload — the watchdog's, an update's, or the one a person does when the tunnel looks dead — and the sentence being re-read is usually the last thing before it; bounded and repeat-collapsed (identical words inside a minute bump a `×N` count) because ten "queued" rows push the sentence you were looking for off the bottom. The log is NOT the host's feed and is not merged into it: a host notification is something that happened on the DESKTOP while you were not looking, is mutable per kind, can carry a file and is pushed to the OS, whereas these are local sentences about a tap you just made. One merged stream would put "copied" between two prompts that need a person, which is what the notification kinds exist to prevent — so two labelled halves (*From the desktop* / *On this phone*), cleared apart, and **only the desktop's half moves the unread badge**: a badge that counts "copied" is a badge nobody reads. Not synced, for `activityDismissed`'s reason — every row is a thing that happened on THIS screen.
- `hints.ts` / `HintLayer.tsx` — **what this button actually does**, answerable on a touchscreen. The explanations were already written and already good: ~290 `title=` attributes, several of them two sentences. A `title` is a POINTER tooltip, so on the phone this whole product exists for, not one of them has ever been rendered — the UI reads as a row of unlabelled icons (`↑ ↓ ⧗ + ➤ ↵ 🗑`) with the answer sitting in the markup, invisible. Two ways in, because they answer different questions. **Long-press anything** asks "what is this?" before committing — which is exactly why a first-tap dialog cannot be the only route, since the destructive buttons are the ones you least want to probe by tapping. **Explain-then-confirm on first use** covers the curated `confirm` set (~13 of the catalog's 54): the actions whose icon genuinely cannot be guessed — hold, re-aim, chain-a-prompt-behind-a-queued-create, keep-only-the-newest, fork — or whose first tap is expensive to get wrong. Plus **explain mode**, a global "the next tap explains instead of acting" toggle (the `?` chip in both headers, or Settings), which is the relearn path once everything has been dismissed and therefore the reason a permanent dismissal is safe to offer at all; it outranks even `off`, because it is the way out of `off`. Three things are load-bearing. The handler is **DELEGATED at the document, not a wrapper component**, and falls back to the element's own `title` — the app has ~290 of these across a dozen files with new ones landing constantly, so a rule that only holds where somebody remembered a helper would break silently three edits later into *precisely the symptom it fixes*; same argument `settings.ts` makes for patching localStorage and `hostUrl.ts` for patching `fetch`. **A long-press never performs the action** (the click it becomes is swallowed), which is what makes it safe on a red button, and `data-nohint` opts an element out where press-and-hold already means something — the session rows, which use it to drag. And **disabled controls get `pointer-events: auto` in CSS**: "why is this greyed out?" is the question the hints most need to answer, and a disabled control dispatches no pointer events at all, so the press never starts; re-enabling them costs nothing because the engine still suppresses `click`. Dismissals live in the synced `waterplane.hints` key, so being re-taught on the desktop what you already read on the phone — the exact annoyance the feature removes — cannot happen. Verified by `packages/shared/test/hints.test.mjs`. **The layer is mounted beside `App` in `main.tsx`, not inside it** — the same arrangement `NetPulseBar` uses, and for a reason the strip only had to argue theoretically: `App` returns early from a dozen places, one per sheet, and the two `<HintLayer />` renders it did have were on the launcher and terminal branches only. So inside any sheet a long-press explained nothing, and — much worse — a `confirm` hint still SWALLOWED the tap it was explaining (`preventDefault` + `stopPropagation`) to show a card that was never mounted, which made every hint-gated button in a sheet a permanently dead button: only reading the card marks the hint seen, so the next tap was eaten the same way. That covered `queue.hold` / `queue.serial` / `queue.retarget` / `queue.addprompt` / `queue.resend` / `queue.moveup` / `queue.movedown`, `schedule.toggle`, `limit.first` / `limit.resumeone` / `limit.starredonly`, `fanout.run` / `fanout.followup`, `backlog.fire` / `backlog.refire` / `backlog.done`, `gallery.pull` / `gallery.fullres` and `pull.supersede`. Hint state is module-level, so one mount serves every screen. **The toast had the identical hole** and was moved the same way (`toast.ts` + `ToastLayer.tsx`, also mounted in `main.tsx`): it was `App` state rendered on the launcher and terminal branches only, so every sentence a sheet fired — a queue row refusing to send, a save declined, a mode switched — was painted for nobody, and a control that neither acts nor explains is a dead button. Call sites are untouched: `showToast` is still one function taking one string, it just no longer belongs to a component that returns early.
- `fileRefs.ts` — recognises **transport-dir file mentions** in conversation text (`.claude/inbox/…`, `.claude/outbox/…`, a top-level `.outbox/…`, with or without an absolute/`~` lead-in). Deliberately narrow: only paths containing a transport dir, so an ordinary source path in a diff stays plain text. `parseFileRef` strips trailing sentence punctuation and slices the path down to repo-relative — which is exactly what the artifact endpoint takes.
  **`bareFileRef` is the one deliberate exception to that narrowness.** The commonest way an agent lists what it made names the dir once and then the files ("GIFs (in `.claude/outbox/`): `flow.gif`, `highball.gif`"), and every one of those came out as dead text with the pictures one tap away in the gallery. So a BARE name resolves too, under three conditions that between them leave no room for a guess: **code spans only** (the caller decides — prose is untouched), **media extensions only** (`.md`/`.ts` are the file types a repo is full of, i.e. all of the false-positive risk), and **it must exist in this repo's transport dirs, exactly once** — an unknown name is not a reference and a basename in both inbox and outbox is refused rather than resolved to a coin flip. The listing comes from `transportIndex.ts`; with none, nothing resolves, which is exactly the behaviour that came before. The written-out path stays the convention the repo asks agents for (`CLAUDE.md`), because it is the only form that works in prose, in a listing this device could not read, and offline.
- `UploadScalePicker.tsx` / `uploadScale.ts` — **upload sizing**, the mirror image of `media.ts`. Downloads had server-made thumbnails; uploads had nothing, so the annotator's full-resolution PNG went up whole and the compose bar sat blocked ("Send waits for uploads") for tens of seconds on a roaming link. `scaleForUpload()` re-encodes to a max width (JPEG, canvas) and returns the ORIGINAL whenever shrinking wouldn't help (already narrow, unsupported type, decode failed, result bigger) — the feature degrades, never breaks. The width comes from `auto` by default, which reads an EWMA of the **measured** upload rate (`noteUploadRate`, fed by every completed upload) before falling back to `navigator.connection`: the radio's "4g" says nothing about a Tailscale path through a DERP relay. Explicit widths exist because auto can't know the content — a 4K UI screenshot with 10px text is only readable at full size. The picker renders above the annotator's send buttons (the last moment before the bytes commit) and in Settings → Data usage; the preference is per device.
- `Markdown.tsx` — the shared markdown-lite renderer (headings/lists/quotes/GFM pipe tables/fenced code/inline code/bold/autolinked URLs, plus find highlighting via `hl()`). React nodes only, never `dangerouslySetInnerHTML` — an agent-written doc can't inject HTML. Used by `TranscriptView.tsx` (reader view) and `Gallery.tsx` (document preview); extracted from the former when the latter needed it. The optional **`files: FileRefCtx`** prop (supplied by whoever knows which repo the text belongs to) turns every `fileRefs.ts` match into the file itself — a thumbnail for an image, a chip otherwise, both tapping through — including code spans and markdown link targets that are wholly a transport path. The ctx carries the **`repoId`** and takes an **`mtime`** on `url()` because an inline thumbnail is subject to the same rule as every other picture in the app: only an mtime-versioned URL may be cached (see **Path-only pictures** below), and the bytes are resolved through `useThumbSrc()` like the gallery's, so a transcript read with the tunnel down still has its screenshots. Omitted ⇒ paths stay text, which is what every other caller gets. The ctx also carries optional **`known`** — the repo's transport listing — which is what lets a code span holding a bare media filename resolve (`bareFileRef` above); the gallery's document preview passes the listing it is already sitting on (same repo only: a basename is not unique across repos), and the reader passes `transportIndex.ts`. The URL branch of the inline regex is matched BEFORE the file branch, so a URL containing `.claude/outbox/` stays a link.
- **Remarks on a file** (`FileReview.tsx`, `fileRemarks.ts`): the image annotator's round trip for a file somebody is READING. A README that does not say what it should was a screenshot, a red circle and a sentence about pixels — when the thing being pointed at was text the agent could open. Review mode marks lines in the source view and blocks in the rendered view (`Markdown`'s opt-in `lineTag` tags every top-level block with the SOURCE lines it came from, because a source line is what the agent can act on and a rendered paragraph is not), takes a comment per mark — typed or dictated through the one dictation chrome (`DictateButton`, given its own `boxKey` so a held recording made for a remark never lands in some other box's turn 1) — and sends every remark on the file as ONE message: `path:from-to`, the lines as quoted when marked (elided past four, cut past 160 characters, since the file is on the desktop), and the words, never clipped. Two taps make a range because a phone has no shift key; a tap on the same thing again takes the mark away. One ordering (`orderRemarks`) numbers both the badges and the message, the annotator's `visibleMarks` rule. The remarks and the comment being written are the last copy of typed words, so they persist per repo + path (`LS.fileRemarks`, kept by the hard reset like the drafts) and cancelling written words or deleting a remark asks once. An agent is likely editing the very file under review, so on every open a remark is re-found by its quoted lines (`relocate`): kept where they still stand, moved to the nearest copy, or left in place and flagged *changed since* in the message — never silently re-pointed at whatever now occupies its old line numbers. Sending goes through `remarksToChat`: the session on screen if it is the file's repo, else a live one there, else a new one picking up its last conversation, and the block is APPENDED to that session's draft, never submitted — the person reads it over and decides *now* or *when it's free* where every prompt is decided.

  **Saving is never queued**, which is the deliberate exception to this app's "everything goes through the outbox" rule. A write composed now and flushed on reconnect an hour later carries a base the file left behind long ago; the host would refuse it `stale`, and the queue row would be a gravestone for a save the user believed was in flight. So the save button is disabled while the socket is down and SAYS why, rather than accepting a tap it cannot honour. When a save IS refused stale — an agent wrote the file while it was open here — the typed text is kept and the only offered moves are "reload from disk" (losing the edit, explicitly) and copying it out. It never re-arms with the fresh base and re-sends: that is the single action that would overwrite whatever the agent just produced, and it is exactly the action a naive retry would take. Entry point is the `browse` toolbar item (repo-scoped — a tree is a worktree's tree; the cross-repo question is what the gallery's all-repos search already answers).
- **Gallery listing states** (`Gallery.tsx`): a filter chip tap fires a listing fetch, and on a slow link the grid kept showing the PREVIOUS tab's files while the chip un-highlighted itself on release — the honest reading of that screen is "the button is broken". The tapped chip now keeps its highlight and carries a spinner for as long as its listing is on the wire (scope/kind/since are set synchronously, so the active chip IS the tapped one), stale rows dim during a refetch instead of being wiped, a first load with nothing to keep paints skeleton tiles, and the head's count is replaced by a spinner. **A failed listing is its own state**: it used to render the same "Nothing here yet." as an empty one — a lie that costs a trip to the desktop to disprove — and now shows the error with a Retry while KEEPING whatever rows were already there. The download tap — one button now, not a browser download beside a queue (`download.ts`) — confirms inline, because an unconfirmed tap gets tapped again and two transfers on a bad link both finish later than one.
- **Gallery offline** (`Gallery.tsx` + `shared/gallery.ts` + `offlineCache.ts`): the grid was pure HTTP — four filters (tab, kind, window, search) that each fire a listing fetch — so with the tunnel down it was eight skeleton tiles for ever, while the phone already held the answer twice over: it painted that listing minutes ago, and it has the thumbnail bytes (see **Thumbnail bytes on the device** below). Every unfiltered listing is now cached in IndexedDB (store `gallery`), keyed by TAB (`galleryScopeKey` — the all-repos tab keys on the repo set, because adding a repo changes the listing) and by COVERAGE (kind + window), and a cached listing is re-filtered locally to answer the question actually being asked. The coverage rule is strict containment, never a broadness score: an all-time listing answers "last 4h" by filtering on mtime, a 4h listing may NOT answer "all time", and an images listing may never answer "docs" however wide its window — images-all-time and everything-4h are genuinely incomparable, and a scalar rank would happily serve one for the other. Getting that wrong is silent and looks like data loss (files that exist stop being listed, files that were filtered out on purpose appear), which is why the rules are pure, live in `shared`, and are pinned by `packages/shared/test/gallery.test.mjs`. The local filter mirrors the host's own (`files.ts discoverArtifacts`): the window cuts on **mtime**, and `kind=image` INCLUDES video, so a chip cannot mean two different things depending on whether the link was up. Only unfiltered listings are cached — cached search hits are a subset, and answering the next search from them would be right by luck. The cache is also a SEED on every load, not just a fallback: it paints before the live listing lands (invisible on a good link) and is replaced when the fetch resolves, with a `live` guard so a slow IndexedDB read can never paint over fresh rows. Rows from the cache always say so and say how old they are — a stale list presented as current is the only real failure mode here — and the failure reason moves into that banner (`isOffline` ⇒ "the host didn't answer") instead of being the headline, which it stays when nothing was cached. Two more halves make the offline gallery an actual reader rather than a list: an opened text/markdown document is kept per path **and mtime** (store `artifacttext`, newest 40 — a regenerated report at the same path is a different document), so the outbox report you opened on wifi is readable on the train; and a file whose auto-download finished is rendered in the viewer straight from the bytes in the `pulls` store, which needs no host and is full-res for free (only `done` records — a partial blob would paint as a corrupt file rather than an interrupted transfer). Deletes are the one thing with no offline half: they are writes against a file on the desktop, so a failed one says the host didn't answer instead of leaving a button that looks dead.
- **Gallery document preview:** opening a `.md`/text artifact RENDERS it in the viewer (markdown formatted, with a source toggle; everything else as monospace source) instead of only offering an "Open …" link — an outbox drop is a report meant to be read on the phone. The text is fetched only when a file is opened and capped at `PREVIEW_MAX` (400 KB) with a note. Every open file also gets the app's one download button (`DownloadButton.tsx` → the queue); `?download=1` — the host's `Content-Disposition: attachment`, on both the artifact and inbox GET routes — survives as the URL that queue itself fetches.
- **Artifact read/download marks** (`artifactMarks.ts`): the gallery grid badges each file `new` / opened / downloaded so an outbox stream shows what's already been worked through. Per-device localStorage (`waterplane.artMarks`), keyed repo+relPath and validated against mtime (a regenerated file at the same path is `new` again) — deliberately no host state: it's a per-phone reading position, like the reader view's `waterplane.trSeen.<sessionId>`. Set on open in the viewer; the `downloaded` mark is written when a transfer FINISHES (`download.ts`'s watcher), never on the tap — a transfer that fails must not leave the grid claiming the file was downloaded. `new` renders only in the outbox scope; repo/all-repos scopes show only positive marks, because "never opened" is the default for every file in a repo. **A second, separate badge shows auto-download state** (`pull.ts` records matched on repo+path+**mtime**, so a rebuilt file at the same path never inherits the old build's "on phone"): a phone icon for bytes already here, a spinner+percent while they arrive, `queued`/`stalled` otherwise. It is deliberately not the read mark's eye/`Download` vocabulary — "did I read this" and "do I have this" are different questions, and one badge answering both is what got a 90 MB APK queued twice. The badge and the viewer's single download button read the same `downloadStatus()` (`download.ts`), so the grid cannot say "on phone" about bytes the eviction sweep cleared while the button under the file says otherwise.
- `ZoomableImage.tsx` — the shared pinch/pan/double-tap zoom stage (pointer events, no library). At fit scale a horizontal drag past ~60 px fires `onNav(±1)`, so the same component gives swipe-between-images wherever a list exists. Used by the gallery viewer and `ImageSwiper.tsx`. **Three anti-black-screen invariants** (the symptom was: pinch an outbox image on Android Chrome → all black, browser Back the only way out): the pan is CLAMPED to the stage so the image can never be dragged off it (a near-black overlay with the image gone looks exactly like a crash); the scale ceiling is derived from the GPU's `MAX_TEXTURE_SIZE` (probed once via WebGL, 4096 fallback) because a composited layer past that limit renders black on many Android GPUs; and `will-change: transform` is applied ONLY while a gesture is live, never as a standing CSS declaration that pins an oversized layer for as long as the viewer is open. Pinch is anchored at the finger midpoint (which also carries two-finger pan), and a `zoom-reset` chip is always visible while zoomed — double-tap alone is undiscoverable when the screen looks broken.
- `useViewport.ts`, `useVoice.ts` — mobile keyboard / viewport quirks, and the microphone: two engines (the desktop's whisper, the Web Speech API) over one button. `dictateHold.ts` + `dictateQueue.ts` are what make a recording survive a bad link — parked before the first attempt, retried for as long as it takes, landing in the box that asked or on the pad. A *Send unread* rides ON the clip (`core/compose/useUnreadSend.ts`): it used to live in the compose bar's memory, and a reload or a walk to another session meant the words came back to a box nobody would send — the prompt the person had sent, lost to them (2026-12-04). With the box gone, the words now go as the send aimed them: a work item pinned to that session (or the one the bar was aimed at; a new-session aim files the repo's row), the desktop running it when the session is free. A picture's submit arms the same way — it only asks once its bytes have landed, so its paths are already in the box the row carries. The phone's recogniser has no clip to carry anything, so its waiting send is filed from the box the moment the page goes hidden (`hiddenFlush`), and the recogniser is cut so no late result rewrites a box that was just sent.
- `QueueSheet.tsx` (screen gone, now "Not sent yet") — **manage the offline queue**: every queued/in-flight/failed send, grouped by session in delivery order, each entry editable in place (offline text goes stale — the agent may have done half of it by the time the link is back), reorderable within its own session, sendable on its own, restorable into the compose box, or discardable. A `pending` entry is read-only — it may already be on a live PTY. **Retarget** moves a queued send to another session/repo (or flips input↔backlog) and MINTS A NEW ackId, because the old one may already hold a host ledger verdict for the old target; **hold** (`Hourglass`) parks an entry until that session's turn ends. `op` entries are edit-restricted: a fan-out prompt is free text and editable, a `build.run` payload is not, and neither can be "restored into the compose box" — their `text` is a label, not something to paste. A `session.create` row is the exception in both directions: tapping it rewrites the **prompt** that runs once the CLI is up (`op.prompt`), and a `+` button appends further prompts to its chain — a queued open with nothing behind it delivers an empty terminal, which is never what anyone queued. Those chained rows read "runs once that session is open"; discarding the create (or its delivery failing/ageing out) fails them with a reason rather than leaving them parked on a session id that will never exist, and one whose create is gone entirely (the outbox cap evicts oldest-first, and the create is the oldest entry in its lane) is caught by a mount sweep. The queue bar itself carries an **`auto` toggle** next to "Send now": it drives BOTH switches that decide whether queued work leaves on its own (auto-send, and the ask-on-reconnect confirmation), because either one left in the way turns "sends the moment the link is back" into another tap. Same state as the Settings pair, not a third setting. Reached from the "Manage" *Review* button on the reconnect prompt (the "these were typed offline — send, review or hold" bar) and from Settings → Install & offline, whose *manage N queued* button only appears when there is something queued. The standing queue bar it used to hang off is gone: `ActivitySheet` is where a posted piece of work is now followed for its whole life, and this sheet is kept only while that proves out.
- **An explicit send beats the park** (`sendQueuedNow` / `flushOutbox(armAll)` / `holdWall` / `unpark` in `core/queue` (`verbs.ts`, `send.ts`, `logic.ts`)). `holdUntilIdle` is one flag over four different facts (`laneBusy`), and only three of them survive a decision made by a person. A turn in flight is the ordinary case — typing into a working session is what every UN-parked entry does — so "send this one now" and "send all" already cleared the retry backoff and `serial` on exactly that argument, and quietly did not clear the park: the row said *waiting until the session can take it*, the tap armed it, `selectSendable` blocked it `held` again, and the flush sent nothing. With the toast invisible inside the sheet (above) that was a button with no effect and no explanation — the reported bug. The other three facts are not a wait but a WALL: prose delivered into an open question box goes INTO the box (it neither runs nor answers) and one delivered into a limit-blocked session is typed at a menu, so those keep the hold and are named instead ("a question is on screen in that session — answer it first"), because "nothing happened" is the one answer a tap must never give. Two details are load-bearing. The entries AHEAD of the tapped one in its lane lose their park too — a lane is delivered in order and a held entry HOLDS it, so releasing only the tapped one leaves it queued behind a message that is still waiting, i.e. the same dead tap one row up. And a `pendingCreate` entry is the exception in both paths: its lane is a session that does not exist yet, so its park is not a wait it is serving now but the flag it needs AFTER `bindPendingSession` gives it a real id — stripping it would let a chained prompt be typed while the CLI is still starting up.
- **Messages from this phone wait their turn**, one session at a time per repo (`serial` / `busySerialGroups` / `applyHold` in `shared/queue.ts`, `isSerializable` in `outbox.ts`, the `waterplane.serialSessions` switch). The lane rule stops two messages being TYPED into one composer at once; it says nothing about the work they START. `op.ack` means *accepted and started*, and a `session.create` is acked the moment the host has spawned the CLI and typed the first prompt — so a lane holding five queued opens for one repo drains in seconds and leaves five agents running at once. Observed exactly as designed and exactly wrong: prompts written on a dead tunnel, the link comes back, one account's usage limit is spent five ways in parallel, nothing finishes, and five sessions edit the same working tree. A serialized entry therefore waits for its GROUP, not just its lane. The group is the **cwd** (`serialGroup`), which is the whole reason a worktree exists — `parallel` backlog mode makes one per item precisely so the checkouts can't collide — so two opens in two worktrees remain independent, and the setting is about a repo, not about the app. Busy is `laneBusy` folded up to the directory: the same three facts (mid-turn, parked on a question, blocked on a usage limit) that the host gates auto-fire on and that `holdUntilIdle` already waits out, over ANY live session in that directory, including one opened by hand — "don't edit this repo from two agents at once" is not a statement about who started them. Three things make it hold in practice. (a) An entry still on the wire marks its group busy, not just its lane: between the write and the ack there is no session yet to look at. (b) `SerialWatch` covers the next gap — between `op.ack` naming the session and that session reporting its first turn the CLI is still coming up, so the live session list says *idle* and the next open would start a second later; the watch holds the group until the session has a `turnStartedAt` or `SERIAL_STARTUP_MS` runs out, so a session that never comes up cannot wedge the queue for ever. (c) The TTL is split, which is the part that is easy to get wrong: waiting is the behaviour that was ASKED for and routinely outlasts `QUEUE_TTL_MS` (ten queued opens at ten minutes each is over an hour), so a never-attempted entry is parked BEFORE the clock is consulted and handed back in `plan.hold` for `applyHold` to push its `ts` forward — but an entry that has already been on the wire falls through to the ordinary expiry, because the host's ack ledger forgets a verdict after 45 minutes and a retry outliving it is a prompt typed twice. Scope is deliberately narrow: only a `session.create` that CARRIES A PROMPT is serialized. A bare "open a CLI here" runs nothing and edits nothing, and making an interactive tap wait for another session to finish would be an obstruction rather than a safeguard; a fan-out is parallel across repos by definition and has its own host-side concurrency cap; ordinary text is already serialized by the lane of the session it names. Overridable at both altitudes — the sheet's switch decides the default for what gets queued next, the list icon on a row flips one queued open either way, and "send this one now" clears `serial` outright, because a tap is a decision about this message and a default is not.
- **What became of a delivery nobody could confirm.** This used to be the phone's job: `settleFailed`/`applySettled`/`retireStaleFailed` swept `failed` rows on a client timer, asked the host `input.settle`, and `retireToPad` moved a row's words to the prompt pad `FAILED_RETIRE_MS` after it failed with nothing resolved. That was the wrong end of the wire — the sweep only ran from a tab that reloads on the worst link, so on a bad day nothing ever revisited the row. **The host holds the question now** (`opendeliveries.ts`): it re-asks the CLI's own conversation log on its own sweep whether or not anybody is connected, re-sends a provably-absent prompt exactly once, and broadcasts the resolution as `input.settled`. All the client does is apply the verdict to the row it names (`applyDeliverySettled` in `core/queue/useQueue.ts`) — `landed` drops the row and says it ran after all, `composer`/`unknown` restate the row with the host's current sentence, `absent` re-sends once under a new ackId. Nothing retires a row on a clock any more: a failed row keeps its own row, its full words and its `cwd`, for as long as it takes, and Activity is where it is triaged.
  - **One delivery in flight per session** (`shared/queue.ts` `selectSendable`; the flusher only picks the head of each free lane, the ack handler releases it `LANE_GAP_MS` later). Writing two queued messages for the same session at once concatenates them in the PTY composer and the trailing Returns submit the mush — which is exactly what "typed three things while the tunnel was down" produced before. Lanes for DIFFERENT sessions still drain together.
  - **A flush that sends nothing SAYS WHY, and the reason comes from the ladder that decided.** `flushOutbox()` returning 0 was read by every caller as proof the link was down — "still offline — staying queued" — on a screen whose own header simultaneously read `open · 100.64.0.5` and whose queue bar said "going out one per session" while nothing went out. Three statements about one instant, two of them false, and the true one (the queue was held / backing off / behind another send / waiting for a session to open) discarded. Zero-sent has at least seven causes and the dead link is only one of them. So `selectSendable` now emits `plan.blocked` — one `{ ackId, sessionId, reason }` per queued entry it refused, tagged at the `continue` that refused it (`inflight` · `pendingCreate` · `held` · `backoff` · `lane`), with the sixth (`gate`, the user's own auto-send/reconnect switches) appended by `flushOutbox` since `sendEligible` is deliberately a separate question ("did the user mean to send it?" vs "would it corrupt the session?"). `queueIdleReason` picks one sentence, ordered by what a tap can FIX rather than by queue position, so the switch outranks facts about a session; `App.tsx` parks it in `flushIdleReason` for the four "Send now"-shaped call sites and the queue bar. Same rule as the backlog's `waiting()` and `pulls.whyIdle()`: an explanation re-derived from a second reading of the state drifts from the behaviour it describes, which is worse than saying nothing. Verified by `e2e-queue.mjs` (every parked entry is accounted for, a sent one is never "blocked", and with the socket open no reason may claim the link is down).
  - **`mode: "backlog"` entries are the same queue.** The compose bar's queue buttons ("queue for this session" / "add & run now"), the image-attach queue AND the Backlog sheet's own add used to write `backlog.add` straight to the socket, and the ws layer drops sends it can't deliver — so a work item queued offline was lost outright. (The sheet's add was the one left behind by the first pass, while its offline banner already promised the opposite — add is the one control that stays enabled there.) They go through the outbox now and are acked via `backlog.ack`.
  - **`armed` vs auto-drain.** An entry is eligible when it has already been attempted (a retry is the same message), when the user explicitly released it (`armed`: tapped Send with the link up, "Send now", "Send all"), or when auto-send is on and no reconnect confirmation is pending. `waterplane.confirmQueue` (default on) makes a reconnect ASK before draining offline-queued text, because that text was written against a session state that may be long gone; the hold only ever covers entries queued while offline. **Releasing is per LANE, never per message** (`armLane`): a lane is delivered head-first, so arming one entry while an unarmed one sits in front of it would strand the send silently — sending to a session (or tapping send on one of its queued messages) therefore releases everything queued for THAT session, in order, and says so; other sessions stay held. A hold is also cleared on any reconnect that has nothing to ask about, so a stale hold can't park the queue with no prompt to release it. The queue is a **store** (`core/queue/store.ts`): `writeOutbox()` sets localStorage, then `outboxStore`, and `outboxRef.current` is a read-only view of it. Every mutation derives from that list and is written whole, never through a functional updater — one writer, one derivation; the store assigns before `set` returns, so the flusher on the next line sees the new entry.
- `attachments.ts` / `AttachStrip.tsx` / `ResendSheet.tsx` (absorbed and deleted by the send-surface unification, below — its file-repair job is now the Send sheet's `repair: true`) — **the files a prompt names, and whether they will be there.** An attached photo is written into the text as `.claude/inbox/<stem>-<ts><rand>.<ext>` BEFORE its bytes move (`plannedInboxPath`), because the prompt and the upload are queued in the same breath and the path cannot wait for an answer. Two consequences, both silent. The name is built to never collide, not to be recognised — a camera counter plus six random characters — so a queue holding three of them cannot be read: “which of these is the crash screenshot?” has no answer short of sending them and looking. And the path says nothing about existence: the upload is a separate queue entry with its own retry budget and its own verdict, so it can fail, be discarded or age out while the message naming it survives intact, reading perfectly and pointing at a file nobody is uploading. `AttachStrip` answers both for any text — a thumbnail per mention, drawn from whichever copy exists (**local bytes first**: they need no link, and while the upload is still queued they are the ONLY copy), plus one sentence of state. The state itself is pure and lives in `@waterplane/shared`'s `attach.ts` (`packages/shared/test/attach.test.mjs`), which ranks the host's own listing over the send queue over bytes retained on the phone over a local “that upload died” record; the ranking matters because a file can arrive by a route this device never saw (a late-landing attempt, the agent writing it, a second phone) and a stale local record must not veto a prompt that is fine. It is equally deliberate that `unknown` (the host could not be asked) is never reported as `missing` (the host was asked and has not got it): the first is a dead tunnel and the second is a lost photo, and telling someone their picture is gone when the tunnel is merely down gets a second copy uploaded. Shown in the compose bar (behind a 700 ms debounce — the alternative is a repo listing per keystroke), under queue rows, and under pad notes; the pad can resolve paths at all because `retireToPad` now keeps the entry's `cwd`. `ResendSheet` is the missing third button next to try-again and discard on a send that gave up: **retrying re-sends the same words to the same session naming the same attachments, which is exactly what already failed.** It opens the text for rewriting (twenty minutes of dead link is enough for half of it to be overtaken), checks every file, and offers per file the action that fixes it — re-attach the copy still on this phone, pick a different file (its own hidden input, so the shared picker's annotator/backlog state machine gains no rarely-taken branch; the new mint is substituted into the text), or drop the mention and send the words alone. Sending mints a NEW ackId and goes through `submitInput`/`queueBacklog`, so there is no second send path and the at-most-once ledger and lane rules stay the ones `e2e-queue` pins; the original row is retired only AFTER the replacement is queued. The enabling change is in the queue (`core/queue/send.ts`'s `retainUploadBytes`): the bytes of a dying upload are **moved aside rather than deleted** (`retainUploadBytes` → `keepUploadBytes`, keyed by the path, bounded oldest-first at `KEEP_CAP`). Erasing the only copy of a photo from the only device that had it — which is what `dismissOutbox`, `removeQueued` and `retireEntry` all did — is what made a failed upload unrecoverable and left `noteDeadUpload` with nothing to offer but a refusal. `NetHealthSheet` gets the same treatment from the other end: it counted the sends that gave up and then said their text was “in the recovery bar” — true, and useless on a screen that is not this one. The count is a button now.
- **Upload progress**: `api.uploadInbox` uses XHR, not fetch, for exactly one reason — `upload.onprogress`. The compose bar blocks until uploads land, and a bare spinner is indistinguishable from a stalled uplink; the strip shows percent / bytes / rate / ETA over a determinate bar, and each finished upload feeds `noteUploadRate()` so the next `auto` width is better informed. (Streaming request bodies would give fetch the same thing but need HTTP/2 + duplex, unavailable on these browsers.)
- **An `unconfirmed` verdict is the desktop's QUESTION, not a failure** (`sendConfirm.ts`,
  `hostStillConfirming`, the strip's `confirming` branch, `activityRows.queueRow`,
  `OutboxEntry.hostSettled`). `deliver.ts` gives up reading the screen after four seconds and the log
  after two and a half, and the phone applied that verdict to the row as a FAILURE — so seven
  seconds after tapping Send the strip above the composer went red, read "1 message not delivered —
  nothing ran", and offered Restore / Manage / Dismiss. Timed on a phone, complained about with a
  screenshot. Every word of it was premature: the host had at that moment only written the row down,
  and it goes on to re-ask the CLI's own conversation log on a doubling sweep and to retype a
  provably-absent prompt up to `RESEND_TRIES` times — about the first minute — before anything is
  settled. Worse than premature, it asked for the one action nobody may take: re-sending an
  `unconfirmed` prompt by hand is how a prompt runs twice, which is the failure the whole verdict
  exists to prevent. So the row now has a third state on this side — typed, and being confirmed —
  drawn MUTED (never amber, never the failure red), with no warning triangle and no recovery
  buttons, offering only *Which* (the words, so they can be found) and nothing that acts. Activity
  reads it as `running` with its own sentence, and "try again" is refused there with the confirming
  reason rather than the settled one, so the failure count and the *needs you* chip stop claiming a
  row nobody can act on yet. It ends three ways: `delivery.settled` drops the row (`landed`) or
  restates it with the host's own sentence, both of which stamp `hostSettled`; or `CONFIRM_WINDOW_MS`
  (150 s — the host's whole ladder plus slack) runs out with no word at all, and red is finally the
  honest colour. **`unsubmitted` is deliberately NOT in this state**: the host SAW the words in that
  composer, so the fact is known, the action is a person's (press Return there) and the host never
  re-sends one — hiding it behind "confirming" would bury the one send that really is waiting on
  somebody. `sendConfirm.test.mjs`, plus the two Activity cases either side of the window.

- `pull.ts` / `PullSheet.tsx` — **auto-download**, the read-side twin of the send queue. `outbox.ts` makes text survive a dead tunnel on the way UP; this makes bytes survive it on the way DOWN. The host says what is worth having (`host/autopull.ts`); this fetches it and keeps the byte offset across a dropped link, a reload, and the app being killed. Two engines: **Background Fetch** (`registration.backgroundFetch`, Chromium + installed PWA + secure context) hands the transfer to the browser, which keeps going with the app CLOSED, shows an OS progress notification and retries by itself — this is why no APK is needed on Android, and it is started from the SW's **push handler**, the one place that runs with nothing open; and a **chunked Range loop** everywhere else (iOS has no Background Fetch), which reads the body in slices and persists the accumulated Blob **plus its offset in the same IndexedDB record** (`pulls` store) so the two can never disagree — a stored "received: 40 MB" against a 12 MB blob would append the wrong range and produce a corrupt file that looks complete. Every resume branch exists for a specific failure: a server that ignores `Range` answers 200 with the whole body (the stored prefix is thrown away, never prepended), a file rewritten between attempts has a new ETag (`if-range`, restart), and a stream that ends early without an error is still incomplete (`received < total` throws rather than marking done). Downloads run ONE at a time — two transfers on a bad link both finish later than the same two run in sequence, and a half-downloaded APK is worth nothing. The finished bytes are handed over via **Cache Storage** (`waterplane-pulls-v1`), not written to IndexedDB by the worker: a worker opening the app's DB *by version* can collide with a page holding the previous one, and *versionless* would find no `pulls` store on a client that hasn't upgraded — either way the download would be lost at the last step. `sync()` reconciles with the host queue but never deletes a record whose bytes we already hold: dismissing a queue entry must not delete the file you came for. **A superseded item is cancelled, not finished**: an item's `supersedes` ids (and, on reconnect, any local record whose `family` matches a live item with a newer mtime — the host drops each older entry as the next lands, so the ids item N-1 superseded are on nobody's list) are deleted and their partial bytes discarded, ABORTING the transfer if it is the one running, because those bytes are a build that has already been replaced. A `done` record is exempt in both paths — the file is on the phone already, and deleting something the user waited for because a newer one exists is the one move this must never make. The sheet carries the queue AND the per-repo rules, because "why hasn't it downloaded?" is answered by one or the other. **Saving the finished bytes OUT of the app is two paths, not one** (`nativeSave.ts`): in a browser a hidden `<a download href="blob:…">` is exactly right, and inside the Capacitor WebView it does **nothing at all** — no download listener, no error, no file, so "on phone · save" appeared to work in the APK while the 23 MB the phone had spent an hour pulling stayed locked in IndexedDB where nothing else on the device can reach it. A native `DownloadListener` cannot rescue it either: a `blob:` URL lives in the renderer and can't be handed to Android's `DownloadManager`. So the blob is sliced (512 KiB) across the Capacitor bridge to `ShellSavePlugin`, appended to a staging file, and published into Downloads only once complete — `MediaStore` on API 29+ (no permission, `IS_PENDING` until the last byte), the public directory behind `WRITE_EXTERNAL_STORAGE` (declared `maxSdkVersion="28"`) below it. **The destination is read back and shown**, on the toast and on the row (`savedTo`), because MediaStore renames a collision and "saved" without a *where* is the bug this path exists to fix.

  **Nothing may go quiet, and nothing may stay stuck.** A bad link does not fail, it goes SILENT: a `fetch` against a dead Tailscale path hangs indefinitely, and a hung fetch pins `active` — which stops the queue AND makes the retry button provably do nothing, since `pump()` refuses to start a second transfer. So there are two fuses (no response headers in `HEADERS_TIMEOUT_MS`, no bytes for `STALL_MS` mid-stream, both re-armed per chunk) plus a `watchdog()` for the case the fuses themselves were frozen with the page (Android backgrounding the WebView): on any wake, a "downloading" record that has been quiet for twice the stall window is aborted back into the queue. `start()` also revives records left `downloading` by a killed page — `pump` only ever picks `queued`, so those used to spin forever. `navigator.onLine` gates only the AUTOMATIC path: it is true the whole time a tunnel is dead and false in some WebViews, so a user tap always gets a real attempt (`pump(force, preferId)`), and `TICK_MS` re-tries on a timer because a phone moving between cells fires neither `online` nor `visibilitychange`. The socket coming up (`welcome`) pumps too — that is the best evidence the link is actually back. **Attempts that moved bytes reset the attempt count**, so `MAX_ATTEMPTS` only ever counts attempts that transferred NOTHING: a link handing over 40 KB per try is awful but is finishing the file, and giving up on it is the one thing the queue must not do; only an HTTP verdict the host will never change (403/404/410) fails immediately. `pause()` has its own state — parking it back in `queued` meant the next pump restarted it, so Pause visibly did nothing — and `evictOld` keeps an aged-out download `done` + `evicted` instead of re-queuing it, which is what silently re-downloaded a week-old 24 MB APK. Flushes are 1 MB *or* 1.5 s, so both the resume offset and the on-screen percent move on a slow link.
  **The row states what it knows, always.** It used to read `<repo> · <size>` and nothing else unless bytes were actively arriving — so a queue waiting out a backoff, paused, given up, or held by the auto switch was indistinguishable from a broken button, and "24.0 MB" never revealed that 18 of them were already on the phone. Every row now carries a status sentence (percent + `received of total` + measured rate + ETA while running; `retrying in 12s`; `paused · X kept`; `stopped at 63% · tap to retry`; the error and the try count when there is one), a progress bar whose fill is animated ONLY while bytes are moving (a parked bar and a filling one otherwise render identically), and a `stalled` reading taken off the clock (`lastProgressAt`) rather than a flag. The sheet head sums it (`3 · 41.2 MB of 96.0 MB`), offers `resume all`, and `pulls.whyIdle()` says in words why nothing is moving. A 1 s ticker repaints while anything is in flight or counting down — every one of those numbers is a function of the clock, and the records stop changing exactly when the link is worst.

  **The sheet is two panes, and the rows carry words.** It grew by accretion into three stacked sections — queue, finished, per-repo rules — which is fine at four downloads and unreachable at forty-five: the rules sat under eleven thousand pixels of finished APKs, and the report was *"I cannot find the auto-download settings any more"*. Two subjects, two panes (`files` · `rules`), and the tab you are not on says its own state: `rules · auto off` is why nothing is downloading, readable without opening it. The file count on the other tab is a COUNT ON A CONTROL and opens exactly those rows. The rules pane also took the master switch out of the header and the `save to Downloads` preference out of the queue — a setting belongs with settings, and the header chip was the only global switch in the app living on a title bar.

  **And the row's buttons became a labelled strip under the text.** `.row-wrap` is `align-items: stretch`, so four icon buttons beside a text button that had grown to eight lines drew four full-height grey columns — the same disease the live session row had, fixed the same way (`.row-acts`). Labels, because a package-with-a-plus (*install this build*) beside a package-with-a-tick (*install every future build by itself*) is two glyphs nobody can tell apart and a phone has no hover to ask with: a `title` is invisible there, which is the rule `Unavailable.tsx` exists for. The text lost two duplications at the same time — `· 1m ago` and `created 21 Sept, 11:21` are one instant printed twice a line apart (now one line, and the distance is dropped once it is merely a coarser spelling of the date), and a failed save was stated by `downloadStatus().detail` AND repeated by a warn span underneath it.

  **A save was reported as failed while the file was landing.** `ShellPullPlugin.publish` posts an intent and resolves; the copy into MediaStore happens on the service's worker thread. `saveNative` read the row straight back, found no destination on it, and wrote *"the file was not saved — open Downloads to try again"* — on every finished download, permanently, because a `saveError` is exactly what stops the hand-off from retrying. It now waits for the service's answer (bounded, 8 s), a `done` row's own error is kept as the SAVE's error rather than dropped with the download's (the service's *could not save to Downloads: …* is the only sentence that could say why), and a folder that confirms the file is present RETIRES a stale `saveError` — which is what heals the rows that already carry one.

  **The strip above the launcher (`PullBar`) obeys the same rule as the row.** It said `<running file> · <pct>% · <queue total> left`, so a 215 KB screenshot downloading behind two 24 MB APKs read as `emu-05-dialog.png · 0% · 21.2 MB left` — the size belonged to the queue, the percent to the file, and nothing on the strip said which. The running file now carries its OWN remaining bytes and rate; the rest of the queue is a separate `+N more (X)` clause; and `stalled` comes off `lastProgressAt` here too, because a spinning loader over a stream that has not moved in 12 s is the one reading this strip must never give.
- `download.ts` / `downloadState.ts` — **downloading a file, the one way.** There used to be two, and which one a button got decided whether it worked at all. Most screens' *download* was a hidden `<a download href="…&download=1">` click: the browser's own download in a tab, and **silently nothing inside the Capacitor WebView** — no listener, no error, no file (`nativeSave.ts` documents the same hole from the save side). So the most-used button in the app was dead in the shell the app actually ships in; and where it did work, the file landed somewhere the app could not name, resumed nothing when the link dropped, and appeared in no list. Meanwhile the gallery viewer ALONE also offered *to phone* — the resumable queue, under a name nobody reads as "download". Now every download button calls `startDownload()`, which files the ask as a **`local` record in `pull.ts`'s queue**. `local` is a row with three privileges, each earned by a specific failure: it is created **without `pull.add`** (a tap must not need a live WebSocket — the bytes come over plain HTTP — and must not queue the same file on every other phone attached to this host; the route stays for a pinned APK bundle), **`sync()` never deletes it** (it is not the host's to withdraw), and **the pump runs it with the auto-download switch off** — that switch governs unattended work the HOST queued, and gating a tap behind it is how "download" started once and then sat still for ever the first time the link blinked. A host queue entry for a file a local row already covers is **shadowed** rather than doubled. Identity is repo + path + **mtime**, and both halves of that matter: a row created blind (a notification carried no mtime, until this refactor put one on the payload) ADOPTS an mtime the moment anything knows it, or it shadows every future build of that path for ever — but only while its transfer is UNFINISHED, since a finished blind row's bytes are frozen at some unknown moment and calling them this version is the same lie from the other end; and two sides that both know an mtime and disagree are two FILES, matching them being exactly how a tap on this week's build hands over last week's APK under this week's name. **One tap, one file**: `autoSave` on the record plus `installDownloads()` mounted in `main.tsx` (above `App`, because the case the whole feature exists for is a transfer that finished with the app closed) hands the bytes to the phone the moment they land, and `saveNow()` words that outcome ONCE — a tap and the automatic hand-off cannot disagree — while its `saving` set keeps 90 MB from crossing the Capacitor bridge twice and keeps the watcher, which re-runs on every queue repaint, from toasting once per flush. What the phone can honestly claim differs by shell, so the record says WHICH (`saveVia`): `device` is a file MediaStore named back to us, `browser` is an anchor the browser may also have refused without a word — so that row says *handed to* and keeps offering the hand-off. `downloadState.ts` is the pure half, split for `contextPlot.ts`'s reason — it is the part that is easy to get subtly wrong and impossible to notice. `downloadStatus()` gives the phase, the percent (null while nothing has arrived and no transfer is running: "0%" and "no idea yet" are different claims), the label and the sentence; `downloadAction()` says what a tap MEANS (a tap on a running transfer opens Downloads, never a second copy); `needsFetch()` is the one that had the first bug — an EVICTED record is `done` with no bytes, so a "not done ⇒ fetch it" test declined to queue anything while the button toasted "downloading…"; `fileMatch()` is the identity rule above. It also holds the two rules the store's privileges rest on, for the same reason — `syncKeeps()` (what a host reconciliation may withdraw) and `pumpEligible()` (the auto switch governs the host's queue, never a tap) — because `pull.ts` reads localStorage at module scope and cannot be run by `node --test`. Node-tested (`downloadState.test.mjs`), and deliberately NOT in `@waterplane/shared`, whose charter is logic both ends must agree on — the host holds no opinion about a button label. `DownloadButton.tsx` is the control: icon, label and title all out of `downloadStatus`, the tap through `downloadTap`, and its own subscription to that file's record when the caller has none — the gallery viewer, the files sheet, the image viewer and the build sheet all render it, so a fifth screen cannot invent a fifth vocabulary. The sheet is retitled **Downloads** ("Auto-download" named the least interesting thing it does) and its clear-queue drops local rows itself, because the host has never heard of their ids. The regression this is exposed to is the next hand-rolled anchor — `FilesSheet`'s survived the first pass of this very refactor — so it is a lint rule, `local/no-anchor-download`, not a paragraph.

  **Then the folder was never asked.** Saving was write-only: the app pushed the bytes across the bridge, MediaStore renamed the collision, and the row remembered the name it was told. Nothing could say whether the file was still there — so a Downloads sheet of 28 finished files offered a save button beside every one of them, each tap making another `app-debug (5).apk` and spending 90 MB of bridge traffic to do it, and it went on offering the same button after the file was deleted in a file manager. `ShellSavePlugin.find` answers it: name family (`stem (n).ext`, MediaStore's own collision form) plus **exact byte size**, since an APK keeps its name across every build and only the size makes a match mean *these bytes*. Scoped storage limits the query to what this app inserted, which is exactly the set worth asking about. Three consequences: `pull.save()` **asks before writing** and returns `already` instead of making a copy; `verifySaved`/`verifyAllSaved` re-ask when the sheet opens, writing `savedPresent` onto the record; and `downloadStatus` gains the two sentences only the folder can produce — *in Downloads/…* and *it was saved to …, and is not in Downloads any more*. **`savedPresent` undefined is not `false`**: a browser, or an APK whose plugin predates `find`, cannot ask, and there the row says exactly what it said before. A confirmed-present file gets **no save button at all** (`downloadAction` ⇒ `open`), the row's sentence being the thing that says where it is — never a greyed-out one, per `Unavailable.tsx`.

  **And the save button itself was the two-step nobody wanted.** `autoSave` was set by a TAP only, so the files a repo's own rule fetched — the ones that arrive while nobody is watching, which is the whole feature — landed in IndexedDB and waited for a hand. `autoSaveEligible` (node-tested) is now the one rule for what the watcher hands over: a tap promised it, **or** the `save to Downloads: automatic` switch says every finished download goes to the folder. Default on, and `autoSaveOut()` is false in a browser whatever the stored value — a programmatic anchor click the browser cannot tie to a gesture is refused silently, so an automatic one is a download that does not happen. Turning it on saves what already finished while it was off. The de-duplication above is what makes automatic safe: a file already in Downloads is left alone rather than copied beside itself.
- **Service-worker Background Fetch** (`public/sw.js`): the half of auto-download that runs with the app closed. A push carrying a `pull` id starts `backgroundFetch.fetch()` right there in the push handler (best-effort — no support just leaves the item queued for the in-page fallback); `backgroundfetchsuccess` parks the finished response in the `PULLS` cache for `pull.ts` to collect, and refuses to cache a non-2xx (`responseReady` resolves for an error page too, and a cached 12-byte "not found" under an artifact URL would land as the APK). `PULLS` is exempt from the `activate` purge alongside `THUMBS` — these are megabytes someone waited for.
- `transportIndex.ts` — one listing of a repo's inbox + outbox, read while the reader is on screen, so the renderer can answer "does this bare filename exist?" synchronously. Deliberately **not cached to disk**, unlike every other listing here: nothing in it is ever shown to a person, so the argument that wins everywhere else (a stale list labelled stale beats an empty screen) does not apply — a week-old listing would instead turn a name into a thumbnail of a file that is gone. Offline it resolves nothing, and a code span stays a code span.

- `usage.ts` — client half of the feature-usage tracking. `track("toolbar:diff")` at every feature entry point: bumps a localStorage counter IMMEDIATELY (so "sort by most used" is instant and works offline) and queues a delta flushed to the host every 20 s, plus on hide/pagehide via `sendBeacon` (a phone is backgrounded, not closed). Failed flushes requeue; nothing here can surface an error. `knownFeatureIds` in `features/tools/logic.ts` is the catalog of every id `track()` can emit — keep it in sync when adding a call, because it's what lets the viewer list features with ZERO uses (the delete list).
## `RepoPicker.tsx` — which repo, asked once

Seven sheets asked "which repo?" and seven answered it differently. That is not a bug on its own;
what it cost is the two rules only some of them knew.

**A note that already knows its repo says so.** A retired send carries the `cwd` its words were
written against, and every picker was still listing eleven repos alphabetically to a note that had
already answered. `home` now sorts that
repo first and labels the row with WHY it is first — and never preselects it, because a note may
legitimately be re-aimed and a picker that acts on its own is worse than one that guesses.

**A worktree is a repo you can pick, and usually not the one you mean.** `FanoutSheet` and
`ScheduleSheet` each implemented that filter separately, with different wording and different
buttons. One implementation now, with the part that is easy to lose: a worktree already SELECTED
stays visible and counted while the list is filtered to primaries, because hiding a row must never
silently drop it from a run.

Two exports, on purpose. `RepoPicker` is the row list (single or multi) — what a sheet uses when
picking the repo IS the screen. `RepoSelect` is the same rules in a `<select>`, for a form where the
repo is one field among several and a thirty-row list would push the rest off the phone. Sharing the
rules and not the markup is the point: neither is forced into the other's shape, and they cannot
drift.

`PromptComposer` grew the matching `inline` mode for the same reason. "A prompt box has one right
height: whatever the sheet is not using" holds only where the sheet has nothing else to give it —
inside a queue row being rewritten or a backlog item being edited, a `flex: 1` box with an 8.5em
floor either eats the fields under it or, with no flex parent to fill, silently becomes a fixed
8.5em box anyway. Inline takes `rows` and shares everything else. The genuinely different textareas
— a commit message, a secret, a file body, a shell command, and the backlog's search-and-add combo
box with its mic and clear button inside it — are left alone: they are not prompts.


### A spinner waits for the CACHE, never for the host

Reported from the phone: read a transcript on a working link, lose the tunnel, reopen the same
screen — **"loading transcript…" on a black screen**, while the reader's own status line correctly
said *last known* and the activity strip counted "loading repos · 5s" upward. The honesty layer
worked and the data layer did not: the bytes were on the device the whole time.

The mechanism is one line. `load(false)` sets `loading` SYNCHRONOUSLY and the IndexedDB seed is
async, so between them the render `loading && !doc` wins — and it keeps winning for as long as the
fetch takes, which on a dead Tailscale path is the full `TRANSCRIPT_TIMEOUT_MS` fuse (12 s) rather
than a refusal. Twelve seconds of black screen over a document one IndexedDB read away, and the
`netfuse.ts` header describes that exact symptom as the reason the fuse exists.

So the spinner now waits for the CACHE: a `probing` flag is true until the IndexedDB read answers,
and `loading transcript…` may only render once we *know* there is nothing saved for this session.
The cache read is also started before the fetch rather than beside it. `OutlineSheet` had the same
shape and got the same flag.

Two facts were also being conflated in the cached-copy chip. `doc.updatedAt` is when the
CONVERSATION last moved; a session that went quiet at 14:00 and was cached at 18:00 read as "as of
14:00", which says nothing about how out of date the copy is. `getTranscriptAt` returns the entry's
`savedAt` alongside the document, and the chip now says both — and it is raised by the SEED as well
as by a failure, because painting a saved copy silently for twelve seconds is the same lie in a
smaller window.

The repo listing is the other half of that screenshot. It was already snapshot-seeded, so the rows
were never wrong — they just never said they were a memory, and `refreshRepos`'s
`.catch(() => {})` meant a listing the host had stopped confirming looked identical to one confirmed
this second. `saveReposSnap` writes the time beside the list (the rule `saveSessionsSnap` already
followed), and past `REPOS_STALE_MS` the section head says "as of 12 min ago, the host hasn't
answered since" instead of the tap hint. A spinner counting upward tells you the app has given up
without admitting it; an age is the same fact in a form you can act on.

`BranchPicker` was the worst of the audited ones and not a spinner at all: `catch(() => setBranches([]))`
rendered **"No local branches"** — a sentence about the repo — for an unreachable host. It is on
`useRemoteResource` now, like `GitView`'s two reads.

The rule this leaves, and the one to hold in review: **cache-first is not optional on this device.**
The APK ships the shell precisely so that nothing has to be on the network to paint; a reader that
needs the network to show bytes already on the phone defeats the whole arrangement. Every read that
can hang goes through `api.ts`, which means through `netfuse.ts`, which means it trips to `offline`
(never `error`) within a bounded time — and a pending read must never be what keeps a component in
`loading` when there is a cached answer.


## Where a dead send's words are, and the pad's last-write-wins problem

_History for the give-ups half: the ledger, its `where` rule, `canRetryGiveUp`/`canFixGiveUp` and
`markGiveUpRetired` are all deleted with `giveups.ts` (see *`giveups.ts`, deleted*). The pad half —
the per-note merge in `shared/pad.ts` — still describes the tree._

A screenshot from the phone: the health sheet listing nine sends that gave up, every row ending
"on the pad", and next to it the pad — *Nothing on the pad. Tap "new" to park a thought.* 0 notes.
Two bugs, one screen, and they are worth keeping apart.

**The row was guessing.** The list had two cases and a default:

```
const where = live ? "in the queue" : g.dropped ? "bytes, not words" : "on the pad";
```

Everything that was neither of the first two read as the pad. That covers, at least: a row the user
discarded by hand (`removeQueued` deleted it and never told the ledger); a row the cap evicted
(`addOutbox` the same); a failed photo upload, which `markGiveUpRetired` only flags as bytes an hour
later when the row retires — so for that hour a JPEG claimed its words were on the pad; and a
retired prompt whose note has since been sent, edited away or deleted, on this device or another
one. `padId` records that a note was WRITTEN. It has never been evidence about now.

The fix is that there is no default. `@waterplane/shared`'s `giveups.ts` answers `queue` / `pad` / `none`
from the two facts the ledger cannot hold — does the queue still have the row, does the pad still
have the note — and `none` carries `goneReason`, because "a photo was never text", "the note is
gone" and "you threw the row away" are three different sentences and only the middle one is a loss.
The same rule decides whether *send again* is offered, so the button above the list and the buttons
inside it can no longer disagree with each other, or with what happens on the tap: before this,
`canRetryGiveUp` accepted any row with a `padId`, counted it into "send 9 again", and then reported
"nothing left to send from those rows". It is in `shared` for the ordinary reason — it is pure, it
is read by three parts of one screen, and its failure mode is a sentence that is quietly wrong.

**The retry could not work.** The circled row is a prompt whose photo upload died: `.claude/inbox/
1000074644-…jpg`, "the image it refers to never uploaded". `queueBacklog` refuses any text naming a
dead upload — that guard is the reason a prompt never reaches an agent pointing at a file nobody is
sending — so *send again* on that row was a tap that could not succeed: one toast about re-attaching,
then a second saying "nothing left to send from those rows", and in a bulk retry a silent decrement.
The words were never the problem. So rows whose files are dead are split off (`canFixGiveUp`) and get
*fix & send*, which opens the resend editor — re-attach the phone's retained copy, replace it, or
drop the mention — and carries `giveUpAck` so a send marks the ledger row exactly as a plain retry
does. Those rows are also the only ones that draw an `AttachStrip`: a strip costs a repo listing per
row, and the row stuck ON a file is the one where seeing the picture decides what to do.

**The pad was being emptied.** `waterplane.pad` is a synced setting, and the sync is last-write-wins on
the whole value. A device that writes its pad while holding an older copy replaces every note the
other one had. Nothing on the wire distinguishes that from a deliberate delete, and the loser finds
out by opening a pad that a give-ups row has just promised holds their words.

The first answer was compensation. `settings.ts` calls an `onAdopt` guard before a remote value
overwrites a key (a callback, not an import — the store owner already imports `settings.ts` for
`announceSetting`), and `outbox.ts` registered one that diffed the incoming list against the local
one and kept the drops that read as a LOSS, in a device-local rescue store the sheet offered back in
an amber block. That was three mechanisms and a judgement call — every note sent or deleted on
another device also arrives as a drop, and nothing in the value tells them apart, so the SHAPE of
the diff had to decide — and a judgement call about somebody's words is a coin toss with the
downside on one side only.

**All of it is gone, because the merge is fixed instead.** `shared/pad.ts` now merges per NOTE:
the synced value is still ONE JSON array under `waterplane.pad`, holding notes (a string `text`) and
tombstones (a finite `gone`, no text), and the host still stores a string and still compares a `ts`.
The guard's return value is what changed — `AdoptGuard` may now hand back the string to write, so
the pad's registration is one line, `adoptPad(incoming, current, Date.now()).value`. Where the merge
produced something the host has not got, `applyLocally` stamps it strictly newer than what arrived
and pushes; the host sends the winner back to the loser of a concurrent push (`routes/system.ts`'s
`"older"` branch, already there), the loser re-merges, gets the identical string — serialization is
CANONICAL, which is the whole reason it has to be — and `applyRemoteSetting`'s equality branch stops
the exchange. Two round trips, worst case.

**Two things that push are `settingsPush.ts`'s, stated where a node test can run them** —
`settings.ts` patches `localStorage` and cannot be imported without a browser, and both of these
fail with the screen saying `synced`. (a) `repushAfterAdopt` takes the WRITE's own flag: `setItem`
throws on quota, and the push that follows reads the store back, so a merge that did not land was
being sent as the OLD copy under a stamp strictly newer than the host's. No write, no push — the
two sides reconcile on the next `settings.all` instead. (b) `aheadValue` merges before an AHEAD
device pushes: a phone that wrote offline at t1, while another device pushed at t0 < t1, is newer by
the stamp and was pushing a copy that had never seen the other one's notes, taking them off the host
until that device reconnected and unioned them back. A detour rather than a loss — the tombstones
make it converge either way — but the guard that avoids it is already registered, one call away.
Merge, then push the union stamped strictly newer than both. A guard that throws, or a key with no
guard at all, still pushes what it holds: last-write-wins is exactly right for a preference.

The failure mode this chooses, stated plainly because it is a choice: a legacy array parses as a doc
with no tombstones, so a delete made on an old bundle, or more than `PAD_TOMB_TTL_MS` (30 days)
before a long-offline device finally pushes, comes back once, everywhere, wearing its old date. That
costs one tap. The failure it replaces cost words. And a note EDITED after a delete wins over that
delete and drops the tombstone with it — an edit is words somebody typed, and the delete was made on
a device that had not seen them.

The one place this could bite is a duplicate delivery: without a tombstone on dispatch the other
device unions the sent note straight back in and it is sent twice. So whatever takes a
note off the pad writes the tombstone with it; the mover (`retireMoved`) is the only one left that does.

The last piece is `BootGuard`. Its hard reset kept the outbox and the pad and dropped everything
else, including `waterplane.syncTs` — the local write times. With those gone every remote value is newer
than everything local, so the next `settings.all` replaced the pad with whatever the host last heard
from any device, which on a phone that had just crashed is routinely a copy from before the notes on
it were written. The one store the reset was written to protect was being emptied by the reset. It
now keeps `waterplane.syncTs`, `waterplane.giveups` and `waterplane.padRescue` (plus its migrated mark) too — the
rescue store is retired and READ ONCE, the `giveups` precedent: a phone upgrading to this build has
notes in there and nowhere else (ten of them on the device this was reported from), `migratePadRescue`
puts each back on the pad under its ORIGINAL id and `ts`, reading the key RAW rather than through the
old `rescuedNotes()`, which applied a 7-day TTL and rewrote it on read. The flag is written only if
the pad write succeeded, so a quota refusal retries next boot, and the source value is never
deleted: a migration that got something wrong must not also have destroyed its input.

**The decision half is `padMigrate.ts`** (`migrateRescueRows(rows, doc, now)`), and `App.tsx` keeps
only the raw read, the write and the mark. Not tidiness: those ten notes exist on one phone, the
source is read once and the mark is then written, so a rule that is wrong here is wrong silently and
for ever — and inside `App` not one of them could be run by `node --test`. Each is now a test: an id
already on the pad is left alone (the live copy wins, whatever its `ts`); a repeated id takes the
NEWEST row and counts once (`upsertNote` replaces wholesale, so "last one in the file" is not a
rule); a tombstone at or after a row's own `ts` wins and one from BEFORE it does not, because those
words were typed after that delete; a row with no id or no text is dropped and nothing in the file's
shape can make it throw; `steps`/`cwd` come across when present and stay ABSENT when not, while
`lostAt` and `how` are dropped (there is one pad now); a row with no usable `ts` is stamped `now`,
which is the only honest answer; and the count is what was actually ADDED, because that number is a
sentence somebody reads about their own notes.

## The pad's notes leave, and rescued words do not go there

The pad is removed (`docs/decisions/2026-12-28-the-pad-goes-away.md`). Two modules carry the words out:

- `core/queue/padMove.ts` + `usePadMove.ts` — on every connect, and whenever the pad changes (an older bundle on another
  phone can still write to it), the notes go to `POST /api/pad/move` in batches and only the ones the desktop names, with the
  words still on the pad, get a tombstone. It asks only when the desktop's own copy was merged in on THIS connection
  (`desktopHeard`, forgotten when the link goes) and nothing in it is missing here: before that a note deleted on another
  phone may still stand here, and would be filed. The desktop refuses to store a pad over its size limit; that pad moves all
  the same, for it holds all of the desktop's copy. The raw pad is kept once under `LS.padRaw` first.
  The order inside one answer is notice, then pad: a reload in between tells twice, never not at all. What the retired rescue
  store held goes the same way (`migratePadRescue` puts it on the pad), and so does the draft of the removed editor
  (`pad.editor`): as a note, or as the edit of the note it names. It takes that note's place only if it still has all of its
  words, else both move. `PadMovedRow.tsx` on the launcher says where the notes went, one button per repo because the backlog
  shows one repo at a time. The host's half: `padmove.ts`.
- `core/queue/padKeep.ts` — what a merge would lose. The move stamps a delete on every note, and a stamp does not say what
  its author had seen: an edit made offline can be as old as that delete, or older. The merge drops it, as it must for a note
  deleted by hand, so the pad's adopt guard puts the dropped words on a list on this phone (`LS.padAsk`) and the mover asks
  about them. No field travels, so an older bundle that strips unknown fields changes nothing. Words deleted by hand after the
  desktop was heard to hold them are not asked about. After a reload nobody knows when that was, so a note deleted elsewhere
  can come back once, as a held row: a tap, where the other way is a silent loss. The same file keeps the text of a pad that cannot be read before a
  write replaces it.
- `features/padleft` — what could not move: a line on the launcher and the list behind it, read only. The reasons are kept
  (`LS.padStuck`), so the line also stands after a reload without a link. "The desktop gave no answer" is said only while the
  link is up, and nothing at all for a 404, which is an older desktop.
- `rescueFile.ts` — words the app saves by itself become a held `rescued` row of their own repo, else of the last one on
  screen, else of the workspace. With none of them nothing took the words: the outcome is `kept`, the caller leaves the draft
  or the recording where it is and says why. A rescued row may name an upload that failed (`guardUploadRefs`): refused, the
  words would stand under an id no screen loads.

## The split button, and why the mode came back

`SendSheet`'s note says the compose bar's per-repo `sendMode` was deleted because "the same tap
sent, queued, held or opened a schedule editor depending on a setting made days earlier and shown
nowhere else." That is a true account of a real bug, and the replacement — one button, one meaning,
everything else in the sheet — over-corrected: the chevron welded to the Send button now opened a
sheet rather than changing what its neighbour did. Reported, exactly: *"If I click it it should
change the purpose of the attached rest of the button but instead it opens the dialogue for one
other function."* A split button that does not split is a control lying about its own shape.

So the mode is back, with the three properties the old one lacked:

- **Per message, never persisted.** `sendMode` was component state written to no store, reset to
  `now` after every send and on every session switch. There is no way to arrive at a session with a
  mode armed that you did not choose for the message in the box. (**This one is superseded** — see
  *And then the memory came back, per repo* below. The other two hold unchanged, and they are what
  makes the memory safe.)
- **Spelled out on the button.** *Send* / *When free*, icon and title with it — the armed choice is
  never only a highlighted row in a menu that is closed.
- **Only what a strip can honestly ask.** The modes change the button; anything needing more than a
  tap opens the sheet.

### And then the memory came back, per repo (`sendMemory.ts`)

Reported over a screenshot with the split button circled: *"This button needs to remember what I
chose last time per repo so I can easily queue many prompts after another the same way, e.g.
schedule for the same time or queue when free."* Which is the real cost of *per message, never
persisted*: queueing five prompts *when it's free* is five taps on the chevron and five on Send,
and setting the same 21:00 clock for five prompts is five trips through the sheet's WHEN row. The
rule above was written against a bug, and the bug was **invisibility**, not memory.

So the memory is back with the invisible half designed out. Four rules, all in `sendMemory.ts` and
pinned by `sendMemory.test.mjs`:

- **The split button is only ever recalled to a mode it can SAY.** `reusableMode` passes `now` and
  `idle` and nothing else, and `sendModeLabel` spells both out on the button face — a repo left in
  *when it's free* reads `When free` before it is tapped. A wall clock never reaches this control,
  which is exactly what the deleted `waterplane.sendMode` did do.
- **A schedule is recalled onto the SHEET.** `openComposeSend` seeds `when` from the repo's memory
  and the origin line says so (`recalledWhenNote` names the repo, because per-repo is the part
  nobody would guess). The sheet draws the rule in words and restates the whole decision on its own
  button, and one tap sets it back to *now* — which is remembered too, or "set it back" would be the
  one answer that never sticks.
- **A stale one-off expires itself**, at READ time as well as at write: a `once` rule whose instant
  has passed would arm a schedule that fires the moment it is saved, or never. A weekly rule is
  durable by nature and survives.
- **A chain is never remembered.** `{kind:"after"}` names ONE predecessor row by id; reused, every
  later prompt would silently park behind a row that settled hours ago.

Two writers, merged rather than replacing: `sendCompose` writes the `mode` it actually sent with (it
no longer resets to `now`), `SendSheet`'s `onSend` writes `intent.when` — and only for a
single-repo target, since a sweep is one decision over N. The store is `waterplane.sendMemory`, per
device, bounded at 40 repos with the oldest decision evicted. The recall effect is keyed on the
**cwd**, not on `activeId`: a session attached before its list arrives has no cwd for one render,
and an effect that had already run on the id would leave the button saying `Send` for a repo that is
set to *when it's free*.

### Then it went from five answers back to three, and the words moved to `composeSend.ts`

The version above shipped with THREE modes and TWO errands, and the three modes were not three
decisions. *When it's free* parked the entry on the PHONE (`holdUntilIdle`); *queue here* handed it
to the DESKTOP as a work item pinned to the session (`backlog.add` + `autoFire`). One user intent,
two holders, and the difference between them — which machine remembers — is not something a person
can be asked to choose, nor anything the strip could show them: the two buttons differed by an
icon. Reported as *"I'm very confused by how these different features relate"*, over a screenshot
with that cluster circled.

The desktop wins, and it is the only holder now. A phone-held wait is only served while this tab is
awake, so a locked screen held prompts that never went in; the desktop is still there. The cost is
the intent tick's latency (~2 s) on a session that was ALREADY idle, against the old near-instant
lift — weighed and accepted. `holdUntilIdle` survives in exactly two places the host cannot reach:
a prompt chained behind a `session.create` (there is no session id yet for a pinned item to name, so
the create's own lane is the queue) and `submitInput`'s local-command-mid-turn guard — and *When
free* on a local command is routed into that second one deliberately. `/usage`, `/model` and `/help`
open a VIEW and start no turn; a pinned work item is delivered with `watch: "turn"` and settles when
a turn ends, so handing one to the desktop hands it a row whose finish condition never happens — it
sits `running` in Activity for ever while the CLI has long since drawn and dismissed a modal. The
phone types it the moment the turn ends and lets go, and `sendModeToast` takes a `phoneHold` reason
so the two phone-held cases read as the two different promises they are: one ends on *leave the app
open*, the other does not.

The two errands went the same way: *at a time…* and *somewhere else…* opened the SAME sheet,
differing only in which row came up expanded. One entry, **elsewhere or later…**, seeded to what the
button would have done — this session, now, both rows collapsed — so it is an expansion of the
decision already made rather than a fresh one.

The words live in **`composeSend.ts`** (`sendModeLabel`, `sendModeTitle`, `sendModeToast`,
`composeMenu`), pure and pinned by `composeSend.test.mjs`. They were inline in `App.tsx`, which has
no test, and they are the labels on the control almost every send in this app goes through: a mode
whose button says one thing and whose toast claims another is not a type error and does not throw,
it is a lie about where somebody's words went. `sendModeToast` takes the HOLDER, because "held" when
the phone is the one holding it is a promise about a locked screen that the phone cannot keep. This
is the only extraction made out of `App.tsx` for that change — `dispatchIntent` and `openSend` close
over twenty of App's refs, and moving them would be motion.

The strip sits ABOVE the compose bar in flow (`.row-more`, the launcher's own menu shape) rather
than floating over it: a popover and a phone keyboard is a coin toss about which one wins.

### And a fourth answer that runs nothing: *keep it on the pad*

_Gone since 2026-12-28, with the prompt pad. Words that should run nothing are *Add to backlog*, a held row; the rest of
this section says why the row existed._

Every other exit from this composer ends in something that fires itself. `now` types it in, *when
it's free* hands it to the desktop, and every WHEN in the send sheet is a trigger — a backlog row
is work somebody has decided to do, and `auto` decides WHEN. An idea
to reconsider, or a bug you want to look at once more yourself before an agent does, is not that
yet, and there was nowhere in this menu to put one: the nearest answer, *when it's free*, still
ran it.

So the menu grew one row that is not a send. **`keep it on the pad`** writes the words to the
prompt pad (`addPadNote`) with the session's `cwd` when there is one, and nothing in this app looks
at them again until a person opens the pad — no target, no trigger, out of reach of `auto`.
Filing it onto a backlog later is one deliberate tap there (*file it*). The toast names both facts
a person cannot see from the box emptying — that nothing runs it, and where it went — because this
screen has no pad strip and a note that lands silently is a note nobody finds again. A refusal (the
pad is full, or the write was rejected) leaves the composer EXACTLY as it is: those words are the
only copy, and clearing them on a failed write is the delete the pad's refuse-rather-than-shed rule
exists to prevent. `PAD_KEPT_TOAST` and `PAD_EMPTY_TOAST` are pinned in `composeSend.test.mjs`,
negatively as well: the row may never say *queued*, *scheduled* or *will run*.

An empty box answers in words (`PAD_EMPTY_TOAST`), never with a dimmed row.

### The menu row was as tall as the composer

Three buttons ~140 px high with their labels floating in the middle of them, eating the terminal
above, reported off a screenshot. `.row-more` is written for the LAUNCHER's rows, whose parent is a
wrapping ROW, and its `flex: 0 0 100%` means "a line of my own, full width" there. `.compose` is a
flex COLUMN, so the same basis is read down the MAIN axis: each menu row was asked to be as tall as
the composer, and the composer then grew to hold it. `.send-more` restates `flex: 0 0 auto` (and
`align-self: center` on its buttons, so one tall row cannot drag the others up with it); `.row-more`
keeps the basis it needs. Measured in a headless repro before and after: row 171 → 86 px, button
74 → 31 px. **A `%` flex-basis is a claim about which axis you are on** — check the parent's
`flex-direction` before reusing a row shape inside a column.

## The queue stopped owning the work (stage 6)

Everything above about `giveups.ts`, `QUEUE_TTL_MS`, `FAILED_RETIRE_MS` and `retireToPad` is now
history rather than description. Read it for the reasoning — every one of those mechanisms was a
correct local fix — and read this for what the tree does.

**The four clocks.** A message written on the phone passed through, in order: a 30-minute queue TTL
that expired it as *"queued too long"*; an hour-long `FAILED_RETIRE_MS` that then retired the row
and moved its prose to the synced pad; a give-ups ledger that kept a 200-character head of it for a
day; and, underneath all three, the host's 45-minute ack ledger, which is what the 30-minute TTL
existed to stay inside — a retry that outlived a forgotten verdict is a prompt typed twice. None of
those clocks knew anything about whether the work still mattered. Between them, an evening's writing
was a clipped head by morning, pointing at a pad another device had since overwritten.

The measurement is the part that settles the argument: of 321 deliveries, 70 came back ambiguous and
**46 of them are present in the CLI's own conversation log**. They ran. Two thirds of every
gravestone in that list was a false negative, and the log that proved it was on the same disk,
unread, the whole time.

**What replaced them.** The durable Intent store keys at-most-once on an id that lives as long as
the row does, not on a ledger entry that expires — so the client's TTL was not a safety net any
more, it was only a shredder, and `shared/queue.ts` has no clock in it at all now. `selectSendable`
still refuses, blocks and explains; the only thing it gives up on is `maxAttempts`, which counts a
host that ANSWERED and said no. An attempt made with no socket open is still rolled back, so riding
out an outage of any length costs nothing.

**And what replaced the ledger.** Not another store: the row itself. Nothing retires a `failed`
queue row, so it keeps its full words and the `cwd` they were written for, and Activity renders it
with the three things the ledger existed to provide — what never ran, a re-fire that needs no repo
picker, and a dismissal mark. `OUTBOX_CAP` went 50 → 500 for the same reason: with no ledger, the
cap is the last way this app could delete typed words, and 47 stuck sends against a cap of 50 is an
ordinary afternoon on a bad tunnel. Past the cap the oldest rows are FAILED, never removed.

**The verdict comes to us now.** `settleFailed`/`applySettled` are gone. The phone asked at most
three times, over a live socket, from a tab that reloads on the worst link, about rows that retired
an hour after they failed — machinery that worked on the good day and not on the day the question
gets asked. `opendeliveries.ts` holds the question on the machine that holds the evidence, re-asks
with nobody connected, re-sends a provably-`absent` prompt exactly once, and broadcasts
`delivery.settled`; App applies it to the row by ackId. `delivery.list` on hello is the
reconciliation pass for everything settled while the tab was gone — the case the client-driven
version could never cover at all.

**Migration, because a deletion that loses words is the bug.** `waterplane.giveups` is read once
(`migrateGiveUps`, guarded by `waterplane.giveups.migrated`) and every un-retried row becomes a `failed`
queue row: the pad note's full text where the note survives, the ledger's clipped head otherwise,
and always a FRESH ackId — the ledger's id may still hold a verdict host-side, and a retry carrying
it would be re-acked with that verdict and never delivered. The source value is deliberately left on
disk, so a conversion that got something wrong has not also destroyed its input.

**What deliberately did NOT go.** `goneLanes` stays, narrowed. `rescueStranded` and
`rescuableEntries` are DELETED: the premise above — that the host implements no rescue — was wrong.
`main.ts`'s `deliverInput` writes a stranded prompt to its repo's work items and answers `rescued`,
and the client's block was what kept that message from ever arriving, so the case both were written
for (queued while offline, phone asleep) was served by neither. The client half also rescued on a
grace measured by the PHONE's clock, which only advances while a tab is foregrounded. What is left
of `goneLanes` is the one thing the host cannot answer: an entry with no `cwd` has no work list to
go to, so it is still held rather than turned into a red row. `holdUntilIdle` stays for the one job the host cannot do
— a chain queued behind a `session.create`, where prompt 2 must not be typed while prompt 1's turn
is running. `serial` stays because a queued open is a `session.create`, not an intent, and dropping
it would put five agents in one worktree on the first reconnect. And the pad's own guard
moved to `shared/pad.ts` rather than dying with `giveups.ts`, because it guards the pad against the
synced last-write-wins overwrite, which has nothing to do with the send queue. (`notesToRescue` and
the `padRescue` store are themselves gone now — see *the pad's last-write-wins problem* above: the
merge is per note, so there is nothing left for a rescue list to catch.)


## Two vocabularies for "run it": this second, or in turn

The re-time sheet's *run all 4 now, past the budget* sent `intent.run` per row,
and four agents started in one checkout at the same second. Since then the
verbs split in two, and the words say which:

- **Single-row skip-the-queue verbs** — Backlog `fire`/`re-fire`
  (`backlog.fire` → `runNow`), Activity *run it now* (`intent.run`), the compose
  strip's *send now*. (The schedule sheet's *now* and the queue sheet's launch
  run reach `runNow` too but draw no note; `bulkverbs.test.mjs` pins each to
  one call site.) They skip the WHOLE queue, and the three that say so use ONE sentence,
  `sendIntent.ts`'s `skipQueueNote` (*starts it this second in a session of its
  own — skips the queue: the budget, one at a time and wait
  until free*). As TEXT where the verb is: Activity draws it under the row's
  buttons, the compose strip in its `why` line, the Backlog under a row where
  the skip can hurt (another item is RUNNING in that checkout) or where nothing
  else describes the verb (a `done` row) — on an ordinary queued row it is the
  `backlog.fire` hint card rather than one identical line under every item.
  Into a checkout another agent is already working in (`busyInCheckout`, off
  the worktree, and only for a row that opens a session of its own) the
  consequence is SAID — `SKIP_QUEUE_BUSY_NOTE`, *another agent is working in
  this checkout — this starts a second one beside it*, appended to the note /
  title — and **never asked**: these verbs are the MANUAL OVERRIDE and take ONE
  tap, always. They were a `ConfirmButton`, which disarms after `ARM_MS`; the
  owner tapped `fire` on a `serial`-held row, the tap only armed it, and nothing
  fired. Both sheets read it over the WHOLE intent store plus the live
  sessions mid-turn there — the Backlog once asked over its own items only and
  missed a build or a launch Activity saw. A `serial`-held Backlog row also
  offers the session it waits behind (`holderOffer` over
  `BacklogItem.holderSessionId`): *answer in 'x'* when a question is open there,
  else *open 'x'*. A standing rule whose action QUEUES a
  backlog item (`queuesBacklogItem`) says *queues an item in its backlog — it
  runs in turn* instead, and never asks: its run starts no agent.
- **Bulk releases never send `intent.run`.** *Let these N past the budget* is
  `intent.waive` for exactly `budgetHeldIds` — the one function behind the
  count on the button and the ids it sends — drawn only when the budget holds
  one of the ticked rows, and worded *in turn*, never *now*. Held is
  `isBudgetHeld` — waiting, verdict `budget`, no waiver in force, and DUE (a
  row whose clock is tomorrow reads `budget` too, since rung 2 is above the
  trigger, and waiving it would answer about a window it will not run in); the
  header's ⌛ `· budget` count reads the same function. A waived row wears a
  `let past the budget · undo` chip on the Backlog (`PAST_BUDGET_CHIP`) only
  while its window lasts (`budgetWaived`); the tap is the undo (`on: false`),
  offered only on a waiting row, since the host refuses a waive on one going.

### Queued and scheduled, said as numbers

The launcher counted sessions well and work badly. Per repo it showed `coding`, `done`, `exited`,
`starred`, `limit` — five states a SESSION can be in — plus a queued-session-open chip that rendered
the bare word **"queued"** with a spinner and no count (the number appeared only past one, so the
common case said nothing). Work *waiting* on a repo appeared nowhere: eleven prompts queued against
a checkout looked exactly like none. Schedules were a bare calendar icon.

Two chips fix it, and one pure rule underneath.

**Waiting commands, per repo** (`queuedByRepo`). Two sources counted as one number, because nobody
thinks of them as two lists: send-queue entries for that `cwd` (words still on this phone) and
intents the host is holding in `queued`/`blocked`. Standing RULES are excluded — the schedules chip
counts those, and they belong to no single repo anyway. A one-off with a clock is NOT excluded any
more (`isScheduleRow`, not `trigger.kind === "at"`): it is a backlog row now, so a header saying 2
about a backlog holding 9 was the same "where did my item go" the whole recurrence change is about.
It is therefore counted here AND on the schedules chip, which is not one list counted twice — one is
*what this repo is waiting on*, the other *what fires on a clock, host-wide*, and each tap opens
exactly what it counted. `failed` is
excluded too: a failure is not *waiting*, it is triage, and Activity is where it lives. Archived
rows are excluded for `activityRows`' reason — archived is the store's own "I have seen this", and a
badge that keeps counting them can never be cleared.

**The horizon, on the schedules button** (`scheduleHorizon` / `horizonWords`, `@waterplane/shared`,
node-tested). A count alone does not answer what people ask of a schedule list: *"7 scheduled"* is
the same badge whether all seven fire tonight or the next is a fortnight out, and those are opposite
situations. So the chip carries the two nearest non-empty buckets — `2 in 24h · 5 more in 2d`.

Three rules in that sentence, each a way it would otherwise mislead:

- **The buckets are DISJOINT, and the word `more` is what says so.** Cumulative counts read as a
  total that keeps growing, and "2 in 24h and 5 in 2d" then means 5 to one reader and 7 to the next.
- **An instant already behind us is `soon`, not `later`.** A missed occurrence inside its grace is
  the most urgent row in the list; bucketing by raw distance files it beyond a week, on the wrong
  side of zero — the one arithmetic slip that makes the most urgent thing the least visible.
- **`unarmed` is its own count and never folds into `later`.** "Not coming at all" and "coming in a
  fortnight" are opposite, and only the first is actionable. With nothing armed the chip says
  `2 not armed` rather than going quiet, because silence there reads as *nothing is scheduled* when
  the truth is *everything scheduled is stuck*.
- **A spent one-off is not counted at all** (`isStandingSchedule`). `unarmed` is for rows a person
  can act on — switched off, or a `window` rule still waiting for its first usage reading. A one-off
  whose instant has passed is neither: `nextFireAt` answers null for ever, so *not armed* names a
  state with no way out, and counting it into `total` put a permanent `10 not armed` on a launcher
  whose desktop was holding nothing pending. Tapping that number then opened
  `showing the not armed · 10 of 10`, which is the filter working exactly as designed over rows that
  should not have been in the list. They are Activity's rows — one row for a thing's whole life,
  with what it produced and where it ran — and `ScheduleSheet` names them in a sentence at its foot
  with a tap that opens exactly those. **The same function makes the count and the cut**, which is
  this file's standing rule about a number on a control.
- **The pool is two kinds of thing and the sentence says which** — `N rules · N on a clock in a
  backlog`. The chip has always counted every `at` row and still does, through the one
  `horizonBucket`, so its tap opens exactly what it counted whichever kind those rows are; what
  would be untrue is calling nine backlog rows "rules". `ScheduleSheet` draws the first kind as
  cards and the second as a directory of doors, and the same edge cuts both.

Empty says **nothing at all** — a badge reading "0 scheduled" is a badge that teaches people to stop
reading badges. It counts `intents` directly, so it counts the same `nextAt` instants the host will
actually fire rather than a second computation of them, and it rides the launcher's existing 30 s
tick rather than starting a clock of its own.

### The next prompt, decidable from where the turn is being watched

Sending a follow-up while the agent works already had two answers and both were made BEFORE the
send: the compose chevron's *now* types it straight into the working session, *hold until idle* parks
it until the turn ends. What there was no way to do is **change your mind** — which is exactly when
you find out you want to. The turn goes somewhere unexpected and the queued follow-up should land
NOW; or one fired off reflexively should have waited rather than being glued onto the CLI's composer
mid-thought.

Both verbs already existed (`sendQueuedNow`, `toggleHoldQueued`) and both lived in a sheet two taps
away, on a row you had to identify first. On the screen where the progress is actually watched there
was nothing: the queue bar says *"3 queued"* about the WHOLE queue, not about the session in front of
you, and offers neither verb for one message.

`NextPrompt.tsx` is one strip directly above that bar, and `nextPromptState.ts` is the decision, pure
and tested. **The words, not a count** — recognising your own prompt is what the count could never
give. **One verb, and it is the one that is not the current state**: a parked entry offers *send now*,
an un-parked one offers **`when it's free`** — the composer's own words, not a fourth spelling of one
decision; two buttons where one is always a no-op is how a strip this small stops being read. **A refusal is a sentence** — with a dialog open or a limit block, *send now*
would type prose into a menu, so the button is not rendered and the wall says itself.

**It reads BOTH holders now.** Since *when it's free* became the desktop's (above), the prompt
somebody is waiting on is routinely a work item pinned to this session on the HOST and not in this
tab's queue at all — and the strip simply went blank for those, so the composer said nothing about
words that were definitely going to run. `nextPromptView` takes a second input, this session's
pinned items in run order, and `NextPromptView.holder` says which machine is sitting on the row.
The phone's own lane goes first when it has anything: not a ranking of importance, but the fact that
a parked entry is IN FRONT of the pinned one and nothing else knows it exists, so naming the
desktop's head as "next" would name the wrong prompt. On a desktop row *send now* is `backlog.fire`
and the third button is **backlog** (this repo's waiting work, the only list that can reorder or
cancel one) rather than **queue** (the phone's transport); the wait verb is not offered at all,
because a pinned item is waiting by construction. A dead link is not a wait for that row either —
the desktop runs it regardless — so the sentence says the TAP is what the link blocks, never that
the prompt is stuck.

**And the wait verb hands the words to the DESKTOP too.** It called `toggleHoldQueued`, which parks
the entry on THIS PHONE — so *Send* into a busy live session, then tap the strip, then lock the
phone, and nothing was ever delivered: the second holder this whole change removed from the
composer, put back in two taps from the same strip it was removed from. It is `handToDesktop` now —
the same `retargetEntry` the queue sheet uses, into `backlog` mode aimed back at the session it was
already for, with `autoFire` set (that flag is what makes it a pinned item rather than one waiting on
the global switch; `retargetEntry` knows nothing about what *when it's free* means) and a fresh
ackId, because what goes up is a different message on the wire. The phone keeps exactly one lane: a
session that does not exist yet has no id a pinned item could name, and the toast says which machine
is holding the words either way.

**A pinned row is drawn even on an idle session.** "The host fires it within a tick" is a fact this
tab owns about its own queue and a GUESS about the desktop's: a pinned row can be held on the budget
gate, the global auto switch, a usage limit or an answer the agent is waiting for, and none of that
is visible from here. Hidden, the session screen said nothing at all about words that were
definitely going to run — blank strip, blank queue bar (the row is not in this tab's outbox), and a
badge. So the flicker guard stays for the phone's own lane and `pinned` comes through it, wearing
**the host's own sentence** (`backlogWaiting[id]`, the same map the Backlog sheet draws under a row)
rather than anything this side would invent. With no turn in flight it says *the desktop runs it
when this session is free* instead of claiming a turn to wait for, and offline it appends
`· as of <age>`, because `pinned` is then the last synced snapshot and "the desktop is holding it"
asserted from a copy nobody has checked is a claim about right now.

The ladder is four facts that do not agree in the obvious order, which is why it is tested: **a wall
outranks the link** (a reconnect changes nothing while a dialog is open), **the link outranks the
park** (nothing goes anywhere without one), and **the park outranks a turn in flight** — a busy turn
is NOT a wall, because typing into a working session is what every un-parked entry does anyway, and
that distinction is the whole reason *send now* is allowed to beat the park at all. It shows only
while the session cannot take the entry anyway: with an idle, reachable session the strip would
appear for the half-second before the queue drains, which is flicker rather than information.

One mount serves both faces of the session screen — the terminal, where the CLI draws its own
spinner, and the reader, whose working line is its own strip — because they are one screen.

#### The progress indicator this was actually about: the upload row

The first cut aimed at the TURN spinner. The marked screenshot was of the **upload row** — a 99%
progress bar with `Send waits for uploads` beside it and **Send dimmed out underneath**. Same two
verbs, a different blocker, and a worse starting point: a dimmed button whose `title` is invisible on
a phone is exactly the shape `Unavailable.tsx` exists to forbid, sitting on the one screen where
somebody is sitting and watching.

The block was also **obsolete**, and `runUpload`'s own comment had already noticed it: *"the transfer
is the queue's now, but it is still the thing blocking Send"*. Once the bytes are PARKED the path is
in the text, `guardUploadRefs` adopts that upload into this lane, and one-delivery-per-lane makes the
prompt wait for the picture by construction — `releaseLane()` at the end of `runUpload` is that rule
firing. Blocking the composer on top of it bought nothing.

So `inflightRef` was split. It counted encode+park AND the POST and gated Send on the sum; `parkingRef`
is the encode/park window alone — the only one in which sending is genuinely premature, because the
text has no path in it yet. It is milliseconds, it refuses in words, and Send is **never disabled
again**. The row itself carries the two verbs, one tap each, in the queue strip's wording: *send now*
(which cannot outrun its own attachment — the lane still holds it) and *let it wait*.

The other half of the same moment is the instant AFTER you send: `nextPromptState` now recognises an
upload ordered ahead of the prompt in its lane, says *"waits for the picture it names to finish
uploading"*, and does not offer *send now* there — nothing can make a prompt jump the bytes it names,
and a tap that changes nothing is the one answer this app refuses.

### *Queue here* — building a run for the session you are in

> **Since the collapse:** the compose bar's `composeQueueHere` is GONE as a separate mode. What it
> did is what *when it's free* does now — one holder, the desktop — and the per-ROW *queue here*
> below is the same decision made on words already written down. The mechanism in this section is
> unchanged; only the second spelling of it went.

The compose bar had `composeQueueHere` for a while: type words, tap *queue for this session*, and
they become a work item aimed at that session with its own auto-fire flag, appended to the bottom of
the queue so several taps run in order. What it could not do is the far more common shape — a
backlog with fifteen things already in it, a session open on screen, and the wish to run four of them
**here**, in the order you tap them. Fire could only run one, now, into whatever session the repo
happened to have; nothing could BUILD a run.

The mechanism was already whole and only the tap was missing. `BacklogItem.autoFire` maps to
`Intent.pinned`, whose meaning is stated in `intentVerdict` itself — *"the same exemption for work a
person aimed at one session themselves"* — and `sessionBlocker`'s `busySessions` check already means
one item at a time per session. So the change is a field, not a mechanism: `backlog.update` carries
`autoFire`, `IntentPatch` carries `pinned`, and one tap sends **one** message that says three things
at once — aim it at this session, exempt it from the global switch, and move it to the bottom.

**The bottom is the point.** The taps ARE the order. A row that kept its month-old `order` would jump
the queue it was just added to, which is the one thing "build up a queue" must not do. `add` has
always done this for the same flag; `update` now does it for the same reason, and only when the flag
is being SET — un-queueing is not a re-ordering.

**A patch that says nothing about the flag must not clear it.** The patch is spread over the row, so a
bare `pinned: undefined` from an ordinary label edit would silently un-queue everything a person had
just queued. Hence the conditional spread in `backlog.ts`'s `update`, and a test that edits a label
and checks the flag survived.

The button is **absent, not dimmed**, wherever it cannot act — no live session on screen, or one in
another repo — and the sheet states the rule ONCE at the top instead of repeating a sentence down
twenty rows, in the wording that matches which of those it is. Tapping it again takes the item back
off: a queue built by mistake has to be unpickable by the gesture that built it.
`packages/host/test/queuehere.test.mjs` pins the three silent failures.

**It needed no new view, only wayfinding.** The sheet already groups a repo's items BY TARGET SESSION
and already numbers them down the left, so *queue here* lands an item in a visible, ordered queue for
free. What was missing is that with three sessions open in a repo there were four identical-looking
groups and nothing saying which one a tap had just added to — hence the `on screen` marker on the
group that is the session behind the sheet.

### The lost photo, and the button that was never reachable

Reported from a phone on a bad link, twice: *"a send and run command loses the image, and then a
restore send shows that only wants to send the filename of the not sent image."* Two independent
defects, both in the path a poor connection actually takes.

**The retention was armed for the wrong case.** `retainUploadBytes` — *"what makes re-attach a button
rather than an apology"* — was called from the two places a person DISCARDS an upload
(`dismissOutbox`, `removeQueued`) and from nowhere in `failOutbox`. So when the transport killed an
upload by itself, which is the only way it happens on a bad link, the path went into `dead` and never
into `kept`. `attachState` ranks `kept` above `dead` precisely so that a dead upload whose bytes are
still here reads as one tap from fixed — and that rank never got to matter, because nothing ever put
the path in `kept`. The strip drew *"not uploaded"* with nothing to press. **The bytes were in
IndexedDB the whole time**, under the failed row's own ackId.

The tell was already in the code: `guardUploadRefs` refuses such a send with *"Re-attach it before
sending."* It had been telling people to press a button that, in this exact case, was never rendered.

The fix retains on failure too — **without dropping the ackId copy**, because a merely-failed row can
still be revived under the same ackId by `retryFailedQueued`, which flushes from `uploads/<ackId>`.
Deleting it there would revive an entry with no bytes and fail it on the first attempt with the only
copy somewhere the flusher does not look. Two copies for as long as a dead row lives, bounded by
`KEEP_CAP`; the revival paths drop the kept one.

**And Restore was offering a filename as a message.** It picked the newest failed row that was not an
op — ops excluded because their `text` is a description (`open usmc · main`) rather than something
anyone wrote. An upload's `text` is the same kind of thing: `file · 1000074239-….jpg`. So a failed
upload was restored *as prose*, and the send sheet opened holding the NAME of the picture that had
just failed to arrive, ready to post it as a prompt — the exact thing the person was recovering from.
`restorableFailed()` is that rule, pulled out and tested, and when files are all that failed the bar
says so and points at the attachment's own button instead of pretending it has text to give back.

### `outbox.ts`

- `outbox.ts` — drafts + **the offline send queue, the single send path**. Modes `input` /
  `backlog` / `upload` / `op`. Rules that must hold: one delivery in flight per lane; cap enforced on
  the way IN (never `slice(-CAP)` — that drops undelivered prompts); retries only ever with the same
  ackId; an attempt is rolled back when the socket wasn't open; an upload attempt counts only when
  the host ANSWERED; **every** attached file is parked to IndexedDB before it can be lost; the text
  that names an upload adopts that upload's lane (`adoptReferencedUploads`), and a text naming a
  dead upload is refused. `session.kill` and backlog mutations are deliberately NOT durable.
  Queued opens that carry a prompt are **serialized per repo by default** (`waterplane.serialSessions`,
  `isSerializable`): one agent at a time, so a queue drained on reconnect can't spend one usage limit
  N ways, finish nothing, and edit one worktree from N sessions. A bare open is never held (it runs
  nothing), and "send this one now" clears `serial` on that entry.
  A `failed` row is **kept, in full, for ever** — `QUEUE_TTL_MS`, `FAILED_RETIRE_MS`,
  `retireStaleFailed` and `retireToPad` are all deleted, and so is the clipped give-ups ledger they
  fed. The row keeps its words and its `cwd` and is triaged in Activity, which is where its three
  jobs went: what never ran, the button that re-posts it to that repo, and the dismissal mark.
  `OUTBOX_CAP` is 500 (was 50, against a phone holding 47 stuck sends) and overflow FAILS the oldest
  rather than dropping it — with no ledger, an eviction is the last way this app could delete typed
  words. It is also the localStorage half of the retired pad (`loadPadDoc`/`writePadDoc`), and `seedSheetDraft` answers `seeded`/`kept`/`refused` so the
  one path where a rescue can itself fail does not become a delete. What became of an ambiguous delivery is the HOST's question now
  (`opendeliveries.ts`): it re-asks the CLI's own log with nobody connected, re-sends a provably
  `absent` prompt once, and broadcasts `delivery.settled` — which App applies to the row by ackId
  (`landed` drops it and says so; nothing else re-sends).

### `attachments.ts` + `AttachStrip.tsx`

- `attachments.ts` + `AttachStrip.tsx` — **the files a queued prompt names**.
  An attached photo becomes `.claude/inbox/<stem>-<ts><rand>.jpg` in the text BEFORE its bytes move
  (`plannedInboxPath`), so the path is unreadable by construction and says nothing about whether the
  file will exist: the upload is a separate entry with its own verdict. `AttachStrip` draws each
  mention as the file itself — local bytes first (the only copy while the upload is queued, and no
  link needed) — and labels it with `@waterplane/shared`'s `attachState`. Shown in the compose bar (behind
  a debounce: otherwise a repo listing per keystroke), on queue rows, on pad notes.
  **Every thumbnail here OPENS** (`requestAttachOpen` → `features/images/actions.ts`'s `onAttachOpen`, the arrangement
  `NetPulseBar` uses): a handler threaded through the seven places a strip is rendered is seven
  chances to leave one strip's pictures dead, which is the state all seven were in. The payload is
  the path, the repo and the verdict and never the URL on screen — the viewer overlay REPLACES the
  sheet, taking that strip's object URL with it — so App resolves its own copy, remembers the screen
  to come back to (`SwipeState.back`, else a tap in the pad closes the pad) and owns the revoke. A
  host file goes to the ordinary viewer; a `kept`/`dead` one opens from this phone's bytes and is
  the ONLY route to that picture, since it is on no host and at no URL — and it offers no *mark*,
  having no repo copy for a marked one to replace. The host's thumbnail is now the same
  mtime-VERSIONED, cache-first URL the gallery and the reader use (`thumbSrc.ts`), so a queue row
  still shows its screenshot with the tunnel down; the un-versioned URL it built before was
  cacheable by nobody, i.e. one request per row per session over the link the row is complaining
  about.
  `SendSheet`'s `repair` mode is the third option next to retry-and-discard for a send that gave up:
  rewrite the words, fix or drop each file, send as a NEW ackId through the ordinary queue (no second
  send path). Bytes of a dying upload are **moved aside, not deleted** (`keepUploadBytes`, keyed by the
  path, bounded oldest-first) — erasing the only copy on the only device that had it is what made a
  failed upload unrecoverable, and it is what turns "re-attach" into a button.

### `collage.ts` + `CollageSheet.tsx`

- `collage.ts` + `CollageSheet.tsx` — **more than one image picked: one picture, or several?** A mark
  cannot leave the image it is drawn on, so a bug that spans three screens can only be circled once
  they are on one canvas. In front of EVERY multi-image pick (compose bar, any-type picker, Start
  sheet, pad, backlog) via `features/images/actions.ts`'s `offerCollage`; declining is one tap and runs exactly the flow that
  ran before, with the order set here. Combining produces ONE picked file, so everything downstream
  (annotator → lane → upload) is the ordinary single-image path and knows nothing about it. The
  order strip is the point — a picker's order is not the sequence the screens happened in — and the
  panel NUMBERS follow it, so the prompt can name a screen. Geometry is `@waterplane/shared`'s
  `collage.ts`; this half decodes ONCE (a decode per picker tap freezes a phone), draws, and is
  paranoid about the encode: a 6 MP canvas is where an Android WebView returns `null` from `toBlob`
  with everything else succeeding, so there is a size LADDER (asked-for → 2600 → 1800 → 1200 → 800),
  a `toDataURL` second encoder, every canvas zeroed before the retry, and the output capped at the
  width the upload would shrink it to anyway. Falling back is REPORTED, never silent.
- **The gallery's combine** (`gallery/useGalleryPick.ts`, `GalleryPickBar.tsx`, and the fetch in
  `features/images/GalleryEntry.tsx`): pictures the DESKTOP made — a screenshot per device, a
  before and an after — are the ones most often compared, and until 2026-10-16 the only multi-image
  picks were the phone's own file pickers, so two outbox screenshots could not be put on one canvas
  without saving them to the phone first. The gallery has a pick MODE with its own worded bar (a
  tile tap opens a file everywhere else, so a hidden long-press would never be found): tiles are
  numbered in TAP order, which is the panel numbering the collage sheet starts from; Combine is
  drawn once two are picked and the bar says why before then. One repo only — the combined picture
  uploads into one inbox. The bytes come through `api.fileBlob` (the auth, routing and fuse of every
  other read), then `offerCollage` exactly as a picker's files would. Asked for the demo's hero story
  (docs/requirements/demo.md R-demo-033: "make ② look like ①").

### `RepoPicker.tsx`

- `RepoPicker.tsx` — **"which repo?", asked once.** Seven sheets hand-rolled it and only some knew
  the two rules: a note that already names its `cwd` (a retired send always does) has that repo
  FIRST and labelled — marked, never preselected, since a note may legitimately be re-aimed — and a
  worktree is offerable behind a primaries-only filter that must keep a SELECTED worktree visible
  and counted (hiding a row must not silently drop it from a run). `RepoPicker` is the row list
  (single or `multi`), `RepoSelect` the same rules in a `<select>` for a form where the repo is one
  field among several; sharing the rules and not the markup is the point.

### `PromptComposer.tsx`

- `PromptComposer.tsx` — **the one prompt-writing surface** (`SendSheet`, the backlog's and the queue's rows). A prompt box has one right height — whatever the sheet is not using — so the
  primary box GROWS (`flex: 1 0 auto` inside a scrolling column) instead of being `rows={N}`, which
  left half a phone screen of black under eight rows. It also carries the
  prompt CHAIN (steps delivered one turn at a time, never concatenated), an `inline` mode for a box
  that sits INSIDE something else (a queue row being rewritten, a backlog item being edited — there
  the sheet IS using the room, and a `flex:1` box with an 8.5em floor either eats the fields below
  it or silently becomes a fixed 8.5em box), and `AttachButtons` (the
  image/file pair for the pinned `.sheet-actions`, routed by the file's own type, **plus the
  mic** — see below). It does NOT own
  where the text goes: the chain is a `string[]` the sheet persists, and attachment lanes stay with
  App. Don't hand-roll a fifth prompt textarea.

#### Dictation lives with the one prompt surface, not with whichever sheet remembered it

The backlog sheet's add form had a microphone. That form was a fifth prompt textarea and was
deleted for being one — and the microphone went out in the same commit, because it was a feature of
that form rather than a feature of writing a prompt. Speaking a backlog item became three screens
(open a session, dictate into the compose bar, *elsewhere or later…*) for what had been one tap, and
nobody chose that: it fell out of a deletion. Re-adding a mic to the Backlog sheet would have set up
the same loss again.

So `DictateButton` is part of `AttachButtons`, and its two props are **required**. A sheet that
draws the action bar has voice; a sheet that forgets does not type-check. `SendSheet` got
it back at once, and it is the route the backlog's own `send…` takes, which is what actually restores dictating a backlog item.

**It dictates into the turn the caret is in**, not into turn one. `AttachButtons` is mounted in the
sheet's action bar and cannot see the focus, so `PromptComposer` writes it on every `onFocus` into a
`focusRef` the two share (a ref, for the same reason the chain is one: the speech callback lives for
as long as somebody keeps talking). It took `prompts.current[0]` as its base and wrote `next[0]` no
matter what, so speaking with the caret in turn 3 appended the words to turn 1, mid-sentence — not a
loss, since it appends, but a surprise about where somebody's words went.

The bar also carries **`in repo`** (`onBrowse`, drawn only where the caller can route it): naming a
file the repo ALREADY has, as opposed to parking new bytes, which is what both attach buttons do.
That capability existed only in the deleted backlog add form, and what was left of it was the
clipboard — which needs a secure context, and a plain `http://100.x` tunnel is not one, so on the
APK over the tunnel this app normally runs on there was no route at all. It opens the gallery with
`returnTo: "send"` and `insertInto: "send"` on the `GalleryCtx`, and *insert path* appends into the
sheet's persisted draft: the same round trip the annotator makes, and it has to be a round trip
rather than a copy for exactly the reason above.

Two behaviours it does not get to choose. **Dictation APPENDS** — `useVoice` grows the transcript
onto the end of what the box holds WHEN THE WORDS ARRIVE (`VoiceBox.read`, called at landing time
and not snapshotted at the tap, because a held recording lands minutes later), since typed words are
the last copy of themselves and a mic that writes over them is a delete (`local/no-draft-clobber` is
the same rule one store over). And the chain is handed over **by ref**: a dictation session outlives the render
that started it, and the callback the Web Speech API holds is the one captured at the tap, so a
plain array would write the chain as it looked a minute ago over a step or an attached path added
since. **Unsupported is ABSENT** — no Web Speech API, no button, never a dimmed one.

**One control, everywhere: `VoiceButton.tsx`.** It used to be two chromes over `useVoice` — the
compose bar's icon-only round `.mic` and a labelled `.key` *dictate* on the sheets — argued as two
controls because one row scrolls beside a terminal and the other has room for words. The person
holding the phone read them as two features that half-agreed (the sheet's had no clock, no held
badge, and said *listening m:ss* in words where the bar showed a red circle with a timer), and asked
for one. The compose bar's was the more finished, so it is the template: red and pulsing while open,
the clock of audio that ARRIVED under the glyph, an hourglass while the desktop reads, the held badge,
the language pill and the fallback pill beside it while recording. The sheets lost their label rather
than the bar growing one. `useVoice` stays with each CALLER — the compose bar dictates into `compose`,
one string App owns; `DictateButton` adapts it to a prompt chain held by ref; a file remark
(`FileReview.tsx`) goes through `DictateButton` with its own `boxKey` — because what a dictation
appends to and where a late one lands is the surface's business, and how the microphone looks is
not. All emit `action:voice`, so the usage sheet counts dictation once.

### `SendSheet.tsx` + `sendIntent.ts`

- `SendSheet.tsx` + `sendIntent.ts` — **the one send surface**, behind every entry point that used
  to be its own sheet. Twelve of them each hard-coded a different combination of the user's four
  orthogonal decisions — **WHAT** (a prompt, a chain, a build command), **WHERE** (a live session, a
  repo's work items, a fresh session, N repos, a shell), **WHEN** (now, when it's free, at a
  wall-clock time) and **HOW MANY AT ONCE** — forced them in a different order, and answered the ones
  they did not ask by existing. So "queue this for later" was in one sheet and missing from the next,
  and sequential-vs-parallel was never a composition-time choice at all: it was a property of the
  sheet you opened, or a repair made afterwards in the queue manager. Text first (`PromptComposer`),
  then **two collapsed summary rows, *To* and *When***, pre-filled from context and expanding in
  place; the primary button **restates the whole decision** ("Send to fix-e2e now", "Save for Thu
  20:00") and is live the moment there is text — disabled, it says why, the rule `ScheduleSheet`
  followed and nothing else did. `sendIntent.ts` is the vocabulary and the pure rules
  (`sendLabel`/`sendBlocker`/`sequentialMeans`, the time chips, the anchor/lead editor's constants);
  `dispatchIntent()` in `core/send/useSend.tsx` maps one `SendIntent` onto the send paths that **already exist** —
  `submitInput`, `queueBacklog`, `startSessionWithPrompt`, `fanout.run`, `schedule.save`, `build.run`
  — and **adds none**. Sequential is offered only where it can mean something (`sequentialMeans`): N
  repos (a fan-out, or one waiting item per repo) and a new session (the queue's
  `serial`, one agent per repo). A `SendSeed` carries where the words came from — `cwdHint` for
  home-first ordering, and the queue row / pad note / give-up row a successful post retires — which
  is what stops "send again" asking which repo. `repair: true` turns on the file check and the
  per-file fixes, i.e. what `ResendSheet` was. **Absorbed and deleted**: `StartSheet`, `ResendSheet`,
  `ScheduleSheet`'s editor (its list stays — a standing thing needs a list; `new`/`edit` seed this),
  the pad's four per-note buttons and three inline pickers (one **send…**), and the compose bar's
  per-repo `sendMode` (persisted and invisible: a repo silently left in "later" turned the primary
  button into a schedule editor days after anyone chose that, discoverable only by tapping it — WHEN
  is a decision about ONE message), and — since the collapse below — **`Backlog`'s add form**. Left
  alone deliberately: `FanoutSheet` (its runs list and presets), which still composes and which the
  Send sheet can express.

#### The *To* row after the collapse: three answers, and a chip

The row offered four: *session* · *work item* · *new session* · *several repos*. Two of those were
one thing. **`work item` meant "the repo's shared backlog conversation"** — every item ever queued
for that repo appended to one session, which `shared/sessioncost.ts` measured as the shape of the
124 conversations that were 76% of this desktop's whole token spend — and the UI never drew that
session, named it, or gave anybody a way to find out that was what they were choosing. It is retired
host-side (`cleanTarget` normalises every repo target to `fresh`), so the two segments now DO the
same thing and one of them is drawn:

> **`this session`** · **`a new session`** · **`several repos`** (and `shell`, still seeded-only).

What was genuinely different about continuing survives as a **chip under `a new session`: *pick up
its last conversation*** — `resume: true`, i.e. `claude --continue`, which needs no live session and
nothing still open. Its hint says the other half out loud, because that is the half with a price on
it: *"otherwise it starts clean — cheaper for anything that does not need what the last one knew."*
A choice somebody makes on the send, never a side-effect of which segment they happened to tap.

**With nothing open, `this session` is not drawn at all.** It used to be a segment with
`disabled={!live.length}` and its reason in a `title` — on the one device this sheet is ever used
from, an unlabelled `opacity: .4` and a sentence nobody can reach, which is the pair `Unavailable.tsx`
exists to end. Tapping it was not an option either: `firstSession` with an empty list answers a REPO
target, so the segment saying *this session* would silently have switched the send to a new one.
So the control goes and the fact stays — `<Unavailable>` under the segmented row, *no “this session”
— nothing is open on this desktop right now* — which is the same treatment the empty chain picker
gets one row down.

The labels follow. `targetWords`: `X · work item` is gone; what is left is `X · a new session` and
`X · a new session, continued`. `sendLabel` for a repo is one string per WHEN — **`Start in X`** and
**`Queue for X · a new session when this repo is free`** — because one target means one label, and a
second wording for the same send is how two surfaces end up describing one thing as two. (`Run in X
now` and `Open X when it's free` were the other reading's half of the pair and went with it.)

**One clause for the fresh-session wait, and it names what is busy.** That label said *when it's
free*, the toast after the tap said *when that repo is free*, and the hint under the row said *when
a slot is free* — three spellings of one condition, met in that order by anybody using it once. All
three say **when this repo is free** now; what that MEANS is the sentence after it, in text rather
than in a `title` no phone renders (a slot on the desktop, and nothing else running in this
checkout), and a live session's version is still its own wait: turn ended, no question open, no
usage-limit block.

**Offline, the button does not say `Queue` twice.** `offlineLabel` adds the prefix only where the
label does not already open with that verb; unconditional, the commonest label on this sheet read
`Queue · Queue for usmc · a new session when this repo is free` — one decision announced twice, on
the one control a person reads before committing.

**A chain into several repos is refused in words.** `after` + `{kind:"repos"}` is the fan-out, and
`fanout.ts` reads `steps[0]` and nothing else, so turns 2..n were dropped on the desktop with no
sentence anywhere — typed, reported sent, draft cleared, gone. `sendBlocker` says *a sweep is one
prompt — chain a single repo, or send one turn* while the composer is still on screen. Its label was
wrong in the same direction: `Queue in N repos after "x"` is the SEQUENTIAL wording on the one
target that is never sequential (`sequential` is not read in that arm at all), so it reads **`Fan out
to N repos after "x"`**.

`sendIntent.test.mjs` pins every one of these strings — a reword is a decision about the app's
vocabulary, so it is a decision that edits the test.

**Leaving the clock does not delete the rule.** `ruleMemo` remembered a rule across an ANCHOR
switch, and nothing remembered it across the far more ordinary gesture: set *at a time* → *repeating*
→ Thu → 16:00 → *more* → run hours → a name, then tap `when it's free` on the row above to see what
it says, and seven taps are gone with no sentence about it — the "writing over words nobody typed"
rule, applied to a decision rather than to prose. Every exit from `at` goes through one function
(`leaveAt`) which parks the WHOLE `when` in `atMemo` — grace, the name and *hold until the desktop is
free* are part of the same decision, and restoring three fields out of four is its own small delete —
and row one carries a line saying the schedule is kept. Coming back restores it whole; only the rule
is re-anchored when the tap names the other anchor, which is what `ruleMemo` has always been for.

That chip is **`hold until the desktop is free`** now, and was `wait until it's free`: with an `at`
rule set it sat four lines under row one's `when it's free`, two near-identical phrases meaning two
different things on one screen — an instruction about a live target, and a hold on a due schedule.

**"Not armed yet" is not "never".** `previewOf` resolves an `at` rule through the same `nextFireAt`
the host ticks on, and it answers `null` for two unrelated reasons. A `once` rule whose instant is
behind us is genuinely spent — that one blocks the button, and the words say so. A **window** rule
anchored to a usage reset answers `null` until the host has scraped the meter once, which is the
normal state of a rule the second it is written, and is what the editor itself says three paragraphs
higher up: nothing is armed until the host has read the window. The sheet wrote both as *never — the
time it resolves to has passed* and refused the save, so a weekly-window sweep — a lead time, a
headroom condition, every answer filled in — ended on a blocked button telling the user their
schedule was already in the past. A reset the phone CAN see resolves the rule properly now, because
the sheet is handed the usage reading it is already displaying in the topbar (`usage` ⇒
`previewOf(when, resets)`); with no reading, the row names the anchor (`describeRule`) and says it
arms when the host reads the window, and the button saves it. The one blocker left is a `once` in the
past — a weekly wall-clock rule always finds a next day, and a standing window rule is never spent,
so refusing either was refusing the feature rather than the mistake.

**Picking a time re-aims the target; it does not refuse it.** The composer's one errand opens this
sheet seeded To = *this session*, which is right for nearly every send that starts on a session
screen. Tap *at a time* on top of that and the primary button went dead under `sendBlocker`'s *"a
session id is per-boot — schedule it against the repo instead"* — a true sentence, handed to
somebody who had just made a decision, telling them to go back one row and make the second decision
that follows from the first. Nothing was wrong with what they picked; the *seeded* answer was wrong,
and it is the one answer the app can work out for itself, because a session already carries the repo
it runs in. So `scheduleReaim` turns a session target into `{kind:"repo", cwd}` on the tap that
creates the conflict, and `reaimWords` says so in a **`form-hint` under the anchor row** — a `title`
is invisible on the only device this sheet is used from:

> *This was going to fix-e2e. A schedule cannot name a session — the id lasts only as long as the
> process does — so it now opens a new session in usmc when it fires. Change that under To.*

Said on the tap and not later, because a re-aim discovered afterwards from a *To* row quietly
reading something else is a decision made behind somebody's back. Nothing typed or picked is
discarded — the words, the chain, the attachments and the anchor all stay — and the sentence retires
itself the moment the re-aimed target is no longer the one on screen. The **refusal survives for the
case that genuinely cannot be re-aimed**: a session row carrying no `cwd`, where guessing a repo
would schedule somebody's prompt against a directory nobody chose. Both halves are pinned in
`sendIntent.test.mjs`. (`scheduleReaim` and `reaimWords` are since gone — see *A clock may name a
session, because the conversation outlives it* below, where `clockSessionNote` replaces the re-aim
with a session target that survives unchanged.)

#### The *When* row: three anchors, and the rare power under *more*

Scheduling is the one part of this collapse that was asked to get MORE expressive, not smaller — the
user's words were that the scheduling options *"even can be thought further to be more useful"* —
and the shape that keeps both is: the row still reads as **one question with a pre-filled answer**,
the top two rows stay the four common answers, and everything rare is one disclosure away.

**Row one is not a schedule at all.** `now` and `when it's free` are instructions about a live
target. **Row two is the ANCHOR**, and it now has three segments rather than two:

> **`at a time`** · **`a usage window`** · **`after another…`**

*after another…* is the third thing a send can wait for, and the one the other two could not
express. A clock and a live target are both answers to the world; neither can say *"when the
migration finishes, review it"* — the commonest real dependency there is, and the one people were
expressing by guessing a wall clock far enough out. That guess is either wasteful or silently wrong
in the direction of reviewing a half-finished migration. It earns a top-row seat rather than a place
under *more* because it is an ANCHOR: it answers the same question the two segments beside it
answer, and a control that answers the row's own question and is hidden from the row is a control
nobody finds.

It opens a picker of what this desktop is holding — `chainCandidates(intents, now, selfId)`: what is
**running**, then what is **waiting**, then what **settled in the last six hours**, in that order,
because a flat newest-first list buried the running row (the one a chain is nearly always hung off)
under everything queued after it. A `canceled` row is not offered — a chain behind one is released
immediately with `ok: false`, which is a surprising thing to offer and a pointless one to pick — and
a **failed** one is, because whether the predecessor succeeded is exactly what the chip beside the
picker is about.

**A RECURRING rule is not offered either, and that one is not a matter of taste.** `facts.settled` is
terminal-only by contract and a standing rule never goes terminal — it fires, re-arms and does it
again — so a chain hung off *the nightly sweep* reads *waits for “the nightly sweep” to finish* on
every tick until the desktop is switched off. True, reassuring, and permanent: offering a predecessor
that can never release the work is offering a way to lose it. The test is `ruleRecurs`, the same
function the host reads, so this list and `IntentFacts.neverSettles` cannot reach two conclusions
about one row — and a one-off is still offered, because recurrence and not the anchor is the
question (a `weekly` rule marked `oneShot` ends like any other row). The filter is a COURTESY rather
than the guard: a rule can be edited from *once* to *every day* long after the chain behind it was
made, so the ladder fails such a row with a sentence naming it.

**The rows are titled by `intentTitle`, exported from `activityRows.ts`**: the name
the picker shows is SNAPSHOTTED onto the trigger (`IntentTrigger.after.title`) and becomes what the
waiting row says about itself for the rest of its life, so a second copy of the titling rule living
in the sheet would drift — and the first thing to drift would be a schedule titled by a mid-word
slice of its own prompt, which is the bug that rule already exists to stop.

**An empty picker is a state that is WORDED, never a dimmed segment** (`CHAIN_EMPTY`) — a `title`
saying why is invisible on the only device this sheet is used from. The chip is *only if it
succeeded* (`onlyIfOk`), and its off-state sentence carries the case it is the default FOR: *"it
runs either way — “run the tests, then tell me what happened” wants to run when they fail."*
Underneath, `CHAIN_NOTE` says the two things a reader would otherwise have to discover by looking in
the wrong sheet: a chain has **no deadline** (a desktop that slept through the event has lost
nothing), and it is **not a schedule** — no recurrence, no clock to arm, so `isBacklogRow` files it
as work and it appears in Activity, never in Schedules.

**A chain may name a live session; a clock may not.** `scheduleReaim` existed because a rule may fire
days out and a session id is per-boot. A chain is released by an event usually minutes away, the
store holds a `session` target natively, and the ladder already has its own sentence for a session
that went (`sessionGone`) — so *"when the migration finishes, tell THIS session about it"* is left
exactly as it was composed. It is the one WHEN that cannot ride on `backlog.add`, which carries no
trigger at all: a chained send goes out as **`intent.post`**, added to `DurableOp` for its own
reason — `ok` is not sent until the row is on the desktop's disk, which is the moment the phone may
forget the words, and `intent.id` is a second at-most-once key that outlives the ack ledger.

**Under *more*: the RUN window — and it is not called quiet hours anywhere a person can read it.**
The fields default to 07:00–22:00 and `inHours`, `describeRule` and the host all read them as the
hours the rule MAY run: the loud ones. Two labels called that window *quiet hours* — the disclosure
(*more — lead time, quiet hours, late runs, a name*) and the section head — so anybody who wanted
"not while I'm asleep" set 22:00 to 07:00 and got exactly the opposite of what they asked for, while
`describeRule` and `hoursWords` underneath told them the truth. They read *run hours* and *the hours
it may run* now. Two `<input type="time">` and an *any time* chip, writing
`ScheduleRule.hours` — minutes of day in the rule's own zone, half-open, wrapping midnight. It is
under the disclosure and not beside the anchor because **it is not a second anchor and never moves
the occurrence**: "every day at 03:00" is a fact about when the work becomes worth doing, and "not
while I am asleep" is a policy over every anchor (which is also why `composeRule` carries it across
an anchor switch). `hoursWords` owns all four readings, and two of them are the point. A window that
**wraps** is said out loud rather than left to be inferred from two numbers in the wrong order, and a
window with **no width** — both ends on the same minute — is a sentence rather than a silent
no-op: `cleanRule` drops it rather than guessing between "every minute" and "no minute", so the
screen owes the reader *"it is dropped rather than guessed at, so the rule would run at any hour —
move one of them."* Every case names the OPENING, because that is what lateness is counted from
(`hoursOpenFrom`) and it is the most surprising thing about the feature: a 03:00 rule behind a 07:00
window is not four hours late, it is a schedule working.

**The headroom guard now names WHICH meter.** `Only if there is headroom` used to be drawn under
*before it resets* alone, which was right while a condition could only ever read the window the rule
was anchored to — and which made the one instruction people kept asking for unsayable: *"right after
the session window resets, but only if 30% of the week is left."* The anchor has to be the session
reset (that is the instant the work becomes possible) and the condition has to be about the week
(that is the allowance a thirteen-repo sweep eats). So the block is drawn under **both** edges, and
once a percentage is set a segmented control names the two meters — storing `guardWindow: undefined`
for the rule's own one, exactly what `cleanRule` would keep. It is labelled by its VERB (`GUARD_LABEL`:
**checks the session meter** / **checks the weekly meter**) and not by the noun, because ten lines
above it the anchor segmented already reads `session window` / `weekly window`: two controls wearing
the same two words on one screen asks the reader the same question twice, with the difference
carried only in a section-hint. The prose keeps the nouns — `guardWords` and `describeRule` are
sentences, not controls. `guardWords` is the sentence, and it has three readings because there are
three facts: the condition reads the anchor's meter; it reads the OTHER one (*"it waits for the
session window to reset, then asks about the weekly window"*); or it is written in the one shape
that cannot be evaluated at all — an `after` edge guarding its own window, which is empty by
definition. That last one is **said, not dimmed and not refused**: the rule saves perfectly, it
simply loses the clause, so the screen says what will happen and what to do instead. `describeRule`
spells the same two clauses on the row, and nothing in the sheet re-words what it already says.

**One chain is still cut, and still says so.** A chain under a clock keeps only its first turn:
`schedule.save` is the one send path that goes through `ScheduleAction`, whose `backlog` arm has
`text` and no `steps`, so there is nowhere on the wire for turns 2..n to sit between `dispatchIntent`
and `scheduleToIntent`'s `payload: { steps: [action.text] }`. Deleting the toast before the field
exists would be the worse half of the fix — the turns would go on being discarded with nobody told,
which is the one thing a send surface may never do with words somebody typed.

**A re-send ends on the session it went to.** `SendSeed.openAfter` is set by the three entry points
that are a re-send of a message that never arrived — the Activity row's *rewrite it*, the queue
row's *send again*, and the not-delivered bar's *put it back* — and after a successful post `App`
attaches the session the intent named. All three are reached by somebody who has just been told
their words are unsent, and the only answer to "did it go this time?" is the session's own screen:
before this the post left them inside an overlay, two screens and a dismissal away from the one place
that could tell them, with a toast as the whole report. The target is read off the **`SendIntent`**
and never off the seed — the sheet exists so the destination can be re-decided, so the seed holds
what was proposed and the intent holds what was chosen — and a rewrite re-aimed at a repo or a sweep
opens nothing, there being no one screen for those. A session that has since gone says nothing
either: `dispatchIntent` has already spoken for that tap, and a second sentence contradicting the
first is worse than silence.

**The whole decision survives the annotator, not just the words.** Attaching a picture hands the
images to the annotator, which REPLACES this sheet — so the sheet unmounts and is built again when
the marked path comes back. The prompt survives because it is a draft written to disk per keystroke;
WHERE, WHEN and HOW MANY AT ONCE were re-read from the seed, so a schedule set before attaching came
back as **now** — silently, on the one send whose entire point was that it was not now, and with the
primary button restating the wrong decision confidently. `SendResume` is the same promise for those
three, reported through `onDecide` on every change (never on the way out: a component that unmounts
in the same commit does not get to run a cleanup first) and held by `App` in a ref that is cleared
with the seed, so one send's schedule can never be inherited by the next. It is deliberately not
folded into `SendSeed`: a seed is where the send CAME from and is written once by whoever opened the
sheet; this is what the person has since decided.

### `useVoice.ts` — two engines, one microphone

The hook was the Web Speech API and nothing else, which on Android Chrome is
Google's cloud recogniser — the same family as the Gboard microphone that was
reported as not good enough to dictate a prompt with. The desktop has a better
engine (`host/dictate.ts`, ~30× realtime, measured), so the hook now has two
and the button is unchanged.

**Which one is decided once, and nothing is ever dimmed.** `host` when the
desktop answers `available` AND this document may open a microphone at all;
`browser` when only Web Speech is there; with neither, `supported` is false and
the CALLER draws no button — `Unavailable.tsx`'s rule, since a greyed control
explains nothing on a phone where a `title` never appears. The status read is
memoized as a PROMISE at module scope: two components call this hook and both
are mounted on some screens, so a read per mount is two requests for one
unchanging fact. It is deliberately not re-read after that — nobody installs
whisper while a phone screen is open, and a stale "yes" fails as a sentence on
the next recording rather than as a wrong button.

**`getUserMedia` needs a secure context.** A plain `http://100.x` tunnel is not
one, so on the bare Tailscale IP the host engine is unreachable BY
CONSTRUCTION and the browser one is what you get. That is the same constraint
the insecure-origin banner already exists for, and the same fix:
`tailscale serve` in front of the daemon. In the APK it additionally needs
`RECORD_AUDIO` in the manifest and the WebView's permission callback, which is
a new APK rather than an over-the-air bundle.

**Four states, not two.** With the desktop engine the words arrive about a
second after you stop talking, and a button that returned straight to idle in
that second read as a tap that did nothing — so `transcribing` is held apart
from `listening`, the compose bar's `.mic` and the action bar's `.key` both
draw a `.busy` pulse in the warn hue, and the label says *reading…*. The fourth
is *held*: a recording the link was too poor to deliver, which is a wait and
not a failure (see the section below).

**The two behaviours that did not change in spirit.** Dictation APPENDS,
because typed words are the last copy of themselves. And a failure is a
SENTENCE: a refused microphone, a desktop with no model and silence are toasts,
and NOTHING is appended for any of them. The one thing this must never do is
put a guess in the box. What DID change is the base and the dead tunnel — the
box is read through `VoiceBox.read` at LANDING time rather than snapshotted
when the mic opens, and a dead link is no longer one of the failures.

**The capture graph is 16 kHz mono PCM, on purpose.** `AudioContext({
sampleRate })` asks the browser to resample, so the bytes that go up are
already the only format `whisper-cli` reads and the host needs no transcoder —
see `host/dictate.ts` for why depending on ffmpeg there was rejected.
`ScriptProcessorNode` is deprecated and used anyway: an `AudioWorklet` needs a
separate module URL, which inside the Capacitor WebView means a blob URL and
one more thing that can be blocked, and at 16 kHz mono the main-thread cost of
a 4096-frame callback is nothing. Each callback COPIES its channel data — the
graph reuses that buffer, and without the copy every chunk ends up holding
whatever the last callback wrote.

The microphone stays where it was: one `VoiceButton` over this one hook on
every surface (emitting `action:voice`, so the usage sheet counts dictation
once), and moving it into the text box's own corner would put an absolutely
positioned control over a field that GROWS as you type — the box is a viewport
onto text that scrolls, so the corner is not empty space, it is the next line.

### `dictateFallback.ts` + `DictateFallbackPill.tsx` — the fallback engine is said, not silent

Two engines share one microphone button, so nothing on screen said which one was listening. On
2026-09-26 Android Chrome's recogniser dictated "orsofixorsofixorsofix" into a prompt (its
continuous mode repeats earlier words in later results; `speechMerge.ts` now merges them), and the
person had every reason to think whisper wrote it. The fix for the fallback itself — open the app
over https — was one tap away on a banner that had been snoozed.

So while the phone's recogniser records, a warn-hued pill reading *phone recogniser* sits where the
language pill would (the two never coexist: the browser engine takes its language at the start).
Its tap toasts WHY, from `dictateFallbackWhy`: plain http (naming https as the fix), no recording
API, or the desktop's own `reason` from `/api/host/dictate`. The same sentence is toasted once per
page at the first such recording. `null` before the desktop answers — a reason is never guessed.
A "not available" status is no longer memoised: the likeliest one is a host unreachable at page
load, and holding it pinned the worse engine until a reload.

### `dictateLang.ts` + `DictateLangPill.tsx` — the language is the dictation's, not the device's

Reported: **"I talk English and I see automatically to German translated
text."** Not a transcription error — a translation, and a fluent one. The phone
handed every clip `navigator.language`, which is the phone's SYSTEM language,
and `host/dictate.ts` passes that to `whisper-cli -l`. Whisper told a language
does not transcribe another one; it TRANSLATES into the one it was told. So on
a German phone every English sentence came back as German prose: correct
grammar, plausible wording, and not what anybody said. That is the worst shape
this feature can fail in, because nothing on screen is wrong-looking — a
garbled transcription gets edited, a fluent mistranslation gets sent.

**The system language was never the right input.** It describes the person's
menus, not the sentence they are about to speak, and it cannot describe
somebody who dictates German and English in the same session — which is the
whole point of having put whisper behind this button (`host/dictate.ts` measured
both). Asking that person to change their phone's language to dictate is not a
fix.

So the language is a property of the DICTATION, chosen where dictation happens:
a pill beside the microphone, on both chromes, over one stored choice
(`dictateLang.ts`, a module-level value with subscribers for the same reason
`dictateQueue.ts` is one — two mics can be mounted at once and a language only
one of them heard about is a control that lies). The default is `auto`, which
is the answer for the bilingual case: whisper's own detection reads either
language correctly, and a pinned one is there for the short clip or the
technical sentence where detection wobbles.

**The pill is drawn only while the microphone is OPEN.** It shipped for a day
as a permanent member of the compose row and was asked back out of it: a
control needed between "I started talking" and "I stopped" is furniture either
side of that, in a six-button row that scrolls beside a live terminal. It is
also absent on the BROWSER engine, which is given its language when recognition
starts — there is nothing a pill could change about a recording already
running, and a control that cannot do what it says is worse than no control.
Which leaves the standing choice with nowhere to be made before a recording,
and that is what the Settings rows are for.

**Two rows in Writing & reading** (`dictate-lang`, `dictate-langs`), both absent
where this phone cannot dictate at all: the language itself as chips, and WHICH
languages the pill lists — `SetMulti`, the kit's first several-of-a-closed-set
control, added here because a column of switches for twenty-odd languages is
twenty rows of chrome for one decision. The offered list defaults to three
(`DICTATE_LANGS_DEFAULT`: auto, English, German) rather than the catalogue,
because the pill is tapped one-handed between two sentences and a 25-row scroll
at that moment is the control failing at its only job. `dictateLangOffered`
holds the two rules that keep it honest: an empty or unusable pick falls back
to the default rather than rendering an empty picker, and the language IN USE
is always in the list — a `<select>` whose value matches no option renders as
the first, which would re-aim the transcriber at a language nobody chose, in
the control that exists to say which one is in use.

**Read at the STOP, not at the tap and not at landing.** The tag travels with
the clip (`holdDictation`'s `lang`), so changing the pill mid-sentence applies
to the sentence being said — which is exactly when somebody notices they have
switched language — while a clip already held for a dead tunnel keeps the
language it was made in rather than being re-decided days later by a pill that
has since moved.

**Every offered code must survive `whisperLang` unchanged.** An unknown code is
not a worse transcription, it is NO transcription: whisper validates the
language before it loads the model and exits 0 having written nothing (the
`de-DE` bug this list already fixed once). The picker's list is curated —
thirteen-odd languages beat a hundred-row list on a phone — with the device's
own language appended when it is not already there, and a device tag whisper
cannot place adds nothing, because `auto` is already at the top.
`shared/test/dictate.test.mjs` pins all of that, plus the sentence the control
says: a pinned language tells you everything else will be TRANSLATED into it.

**The browser engine is a different question.** Web Speech has no auto-detect —
it takes one BCP-47 tag — so `auto` there can only mean the device's language,
which is what it always was. `speechLang()` is that one question, answered in
one place, and overridden the moment a language is pinned.

**Stored per device and not synced.** The microphone is a fact about the phone
being spoken into; a desktop browser adopting the setting would re-aim a
transcriber nobody there is talking to.

### `dictateHold.ts` + `dictateQueue.ts` — a recording is not lost to the link

Reported, with a screenshot of the activity strip reading *sending · 15s — the
connection may be down*: **"very annoying to talk for a minute and then see it
run into an error due to connection"**. That strip was the dictation itself,
and the arithmetic is the whole bug. A minute of speech is 1.9 MB of 16 kHz
PCM and five minutes is 9.6 MB; `fetch` resolves on the RESPONSE HEADERS, which
on `POST /api/host/dictate` do not exist until every byte has been uploaded AND
whisper has run. The call went out on `nfetch`, i.e. `FETCH_TIMEOUT_MS` — the
20-second fuse meant for small JSON — so a tunnel that was merely SLOW had the
request aborted, and `useVoice` showed a toast and dropped the only copy of the
audio. A prompt TYPED in that same second would have been queued, retried and
delivered minutes later. The spoken one was gone.

So the transport changed and the promise changed with it.

**The transfer is XHR, like the inbox upload, and for the same two reasons.**
It brings byte progress, so what is bounded is SILENCE (`STALL_MS`, 45 s,
re-armed on every progress event) rather than the transfer — XHR's own
`timeout` would kill a legitimate five-minute clip on a slow uplink — and an
abort that belongs to the caller. `api.dictate` REJECTS for anything that is
not the desktop's own verdict and marks whether the host `responded`, because
the queue needs that difference: a verdict is final, a dead link is a wait.

**A recording is a thing that WAITS.** The WAV goes to IndexedDB (`dictations`,
v12) before the first attempt, the index of what is waiting is in localStorage,
one clip is attempted at a time oldest-first, and a miss backs off
(`retryDelay`, 2 s doubling to a minute) and tries again — for ever. The send
queue eventually marks a delivery `failed`, because an undelivered prompt is
still on screen in full and can be sent again by hand; a recording cannot be,
since nobody re-says a sentence the same way. What is bounded instead is how
much may be waiting — `HOLD_CAP` clips and `HOLD_MAX_BYTES` of them — and the
cap REFUSES a new recording rather than shedding an old one: a clip is old exactly because nobody has had their words back yet. A
reconnect (`subscribeLink`, `online`) clears every backoff at once, because a
link that just came back is new information.

**Where the words land is decided TWICE.** Whoever recorded the clip claims it
(`claimDictation`) and gets the words if it is still there — appended to what
its box holds AT THAT MOMENT, through `appendDictation`, never to a snapshot
from when the microphone opened. That distinction did not matter while a
transcription was one request that answered in a second; it is load-bearing the
moment a clip can be read ten minutes later, because `base + text` with a stale
base deletes every word typed in between — `local/no-draft-clobber`'s failure
reached by a different lever. `VoiceBox.key` is the second half of the same
rule: the session the compose bar was showing, the turn of the chain the caret
was in. If it has changed, the words are NOT written there — they go to the
PAD, this app's home for words with no target yet, and a toast says so.

**Nothing here is destroyed to keep the machinery tidy.** A pad that refuses
(it is capped too) leaves the clip on the ladder rather than dropping the
audio; the only unrecoverable case — the browser evicted the bytes — is said
plainly rather than silently. `installDictations()` is in `main.tsx` above
`App`, for the case the feature exists for: the app was killed with a recording
still waiting, and nobody should have to open the right screen to get their
words back. It also sweeps blobs the index no longer names, which is megabytes
of audio on a device whose storage the send queue's images compete for.

The words on the button and every decision about the ladder are
`dictateHold.ts`, pure and node-tested (`dictateHold.test.mjs`); the pump,
the stores and the toasts are `dictateQueue.ts`.

### `dictateWatch.ts` — a microphone that stops hearing says so

Reported: *"voice input seems to stop processing my audio at a certain point,
and I have no indication of it"*. A long dictation is a phone nobody touches, so
the screen times out; the WebView is paused, the `AudioContext` with it, and the
capture stops receiving frames — while the button, drawn from a React flag
nobody cleared, went on saying *listening*. A phone call, another app taking the
microphone or a Bluetooth headset dropping out end the track the same way.

The capture's own frame count is the only honest clock: it advances only while
audio actually arrives. So the button shows seconds HEARD (`Voice.heard`), which
freezes with the microphone, and `captureStall` calls a stall on any of three
facts: a gap since the last frame (`STALL_MS`), a lag of the running total
against the wall clock since the open (`LAG_MS` — a context resumed after the
screen came back counts frames again at once, so the hole is in the MIDDLE of
the clip and only the total shows it), or an ended track. A stall stops the
recording, hands over what WAS heard, vibrates and toasts WHEN it stopped.

Around it, in `useVoice.ts`: a screen wake lock while recording where the
WebView offers one (the cause, not just the symptom); the 300 s per-clip cap
ROLLS OVER into a new clip instead of closing the microphone, with a warning
`CAP_WARN_SECONDS` before; and the browser recogniser's own `onend` (Android ends
"continuous" sessions by itself) is said and felt instead of silently going idle.
The pure half is node-tested in `dictateWatch.test.mjs`.

## Moved out of skill `web-send` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

### sendConfirm.ts — the red row


  It went red seven seconds after Send while the host still had four re-sends to spend.

### useVoice.ts — why the fallback is said

 — Android's recogniser dictated garbage nobody could tell was not whisper's

### useVoice.ts — the language incident

 — it was `navigator.language`, and whisper told a language TRANSLATES every other one into it, so English spoken into a German phone arrived as fluent German prose

### SendSheet.tsx — why one surface

Four orthogonal decisions — WHAT, WHERE, WHEN, HOW MANY AT ONCE — that twelve sheets each hard-coded a different combination of.

### composeSend.ts — the .send-more CSS aside

 **`.send-more` restates `flex: 0 0 auto`**: `.row-more`'s
  `flex: 0 0 100%` is a WIDTH in the launcher's row parent and a HEIGHT inside the compose COLUMN,
  where it made every menu button as tall as the composer.

### composeSend.ts — the sendMode post-mortem

 The deleted
  `waterplane.sendMode` armed this button with a wall CLOCK and said so nowhere: only `now`/`idle` are
  ever recalled onto it

### `ComposeBar.tsx`, `NextPromptStrip.tsx`, `useFileDrop.ts` and `SendSheetEntry.tsx` — the compose bar and the send overlay

All four were lifted out of App unchanged. `ComposeBar.tsx` is the aim line, upload row, attach strip, split Send button's menu, snippet popover, the box and the button row (or CLI mode's bar in its place); everything it acts with is `useCompose`'s return. `NextPromptStrip.tsx` mounts `NextPrompt` above the queue bar on the session screen, reading both queues. `useFileDrop.ts` takes a desktop paste or drag onto the compose box through the paperclip's route and swallows a drop next to the box (the browser's default would navigate the tab to the file). `core/send/SendSheetEntry.tsx` is the `send` overlay over the one send surface: a `repair` seed turns on the file check, a `scheduleId` makes the save an upsert; what the sheet decides goes through `useSend`'s `dispatchIntent` and nowhere else.

### `sendChain.ts` and the `sendIntent/` modules

`sendIntent.ts` is a 39-line facade; the rules are `sendIntent/sendChain.ts` (the chain picker, `chainCandidates`, `ruleRecurs`), `sendClock.ts`, `sendRule.ts`, `sendRetime.ts`, `sendLead.ts`, `sendLaunch.ts`, `sendFlag.ts`, `sendLabels.ts` and `sendTypes.ts`. `sendIntent.test.mjs` pins every string.

Second trim pass (2026-10-17, review): sentences with a measured number or an incident story and no imperative, moved verbatim.

- (Web Speech — Google's cloud, the engine that was not good enough)
- , toasted once per page too
- The status read is ONE memoized promise per page.
- Capture is 16 kHz mono PCM via `AudioContext({sampleRate})` so the host needs no transcoder, `ScriptProcessorNode` on purpose (an `AudioWorklet` needs a blob URL in the WebView), each callback COPYING its channel data.
- , defaulting to three languages (`DICTATE_LANGS_DEFAULT`) because the pill is tapped one-handed mid-sentence
- A long dictation is an untouched phone: the screen timed out, the WebView paused the `AudioContext`, and the button went on saying *listening* over audio that was never recorded.
- : a minute of speech is 1.9 MB uploaded before the first response header, so a slow tunnel ABORTED it and the only copy was dropped
- `seed.scheduleId` was read by the `at` arm alone, so choosing *now* / *when it's free* / *after…* on a live timed row posted a second row beside the armed one and the words ran twice.
- — it was a dimmed segment whose reason lived in a `title`, and tapping it answered a REPO target (`firstSession` on an empty list), i.e. silently a different question
- — a schedule set before attaching a picture silently reverted to *now*
- and unrefused it dropped turns 2..n on the desktop silently
- (the fields are 07:00–22:00 and the host reads them as the hours it MAY run, so the old labels made "not while I'm asleep" produce the opposite)
- — queueing five prompts *when it's free* was five taps on the chevron
- (the deleted `waterplane.sendMode` armed it with a wall CLOCK)
- , which put the phone back in the holder's chair two taps from the composer that had just stopped doing it
- , and hidden it left the whole screen silent about words that were certainly going to run
- (`focusRef`, written on focus and read by `AttachButtons`, which is mounted in the action bar and cannot see focus itself)
- , because the clipboard route needs a secure context and a plain `http://100.x` tunnel is not one
- : while the phone's recogniser listens, a warn pill sits where the language pill would, its tap toasting WHY (plain http, no recording API, or the desktop's own `reason`)
- (the words land ~1 s after you stop, and a button back at idle reads as a tap that did nothing)
- ; a held clip lands minutes later and a stale base is a delete
- — whisper told a language TRANSLATES every other one into it
- — furniture the rest of the time, and the browser recogniser is given its language at the start, so there is nothing to change about a running one
- (both chromes, one stored choice)
- The button's clock (`Voice.heard`) counts FRAMES that arrived, so it freezes with the mic;
- (a gap since the last frame, a lag against the wall clock since the open — a resumed context hides a hole in the middle — or an ended track)
- (Android ends "continuous" sessions itself)
- (a rescue that could not happen must not also be a delete)
- — "held" when the PHONE is holding it is a promise about a locked screen it cannot keep
- (plus `phoneHold`, because the two phone-held cases are two different promises)
- so it does not wear the same two nouns as the anchor control ten lines above
- (which METER the headroom condition reads, so *right after the session window resets, only if 30% of the week is left* is sayable)
- Shell composers also drop autocapitalize/autocorrect.
- : one phone has them, the source is read once and then marked
- : `/usage` opens a VIEW and starts no turn, so a pinned item watching for one never settles
- Pure half node-tested (`dictateHold.test.mjs`);
- Pure half node-tested.
- ; the phone's own lane goes first (it is the one a tap can still change)
- Only `now`/`idle` are ever recalled onto it and `sendModeLabel` spells both out on the face,
- (`SendResume` + `onDecide`, in `core/send`'s `sendResumeRef`, cleared with the seed)
- `core/queue/pending.ts` holds the pending-create path of the queue: `retryPendingCreate` and `queueSessionPrompt`, two of the ten ackId mint sites `queue.test.mjs` pins (`QUEUE_SITES`).

## The background relay keeps the queue's rule (`core/queue/relayOwner.ts`, `swRelayOwner.ts`, `public/swRelay.js`)

"Never a send path that bypasses the queue" still holds when the page is frozen and the APK's
`ShellLinkService` or the PWA's service worker sends in its place (`POST /api/relay`, host side in the
`bgrelay.ts` section of `host.md`). The relay sends only `entryFrame` output — the frame the queue
itself built, with the queue's own ackIds — one per lane at a time, from a plan (`relayPlan`,
`shared/queuerelay.ts`) the page hands over whenever the queue changes. It never mints, edits or
deletes a row. Its verdicts come back as receipts that the page applies through the queue's ordinary
ack handlers when it claims ownership again (`claimQueue`; `written` first, then receipts), so a row
is settled by the same code whether the page or the relay sent it. The localStorage queue stays the
source of truth: a row the relay wrote is `relayedAt`-marked, never re-aimed, and re-sent with the
same ackId if the receipt never arrived. Rows held by the reconnect question (`needsRelease`) go only on
a person's "Send N". Tests: `ShellRelayTest`, `swRelay.test.mjs`, `e2e-relay.mjs`.

## The start page's box (`core/start/`)

One box above the list, for words that have no repo yet. It is not a second send path: `startActions.ts` ends in
`dispatchIntent` or `queueBacklog`, exactly as the Send sheet does, and `SendSeed.stay` only changes where the person
is afterwards (on the page they were on, with a receipt line instead of an opened session).

- `startLogic.ts` — the choices (repo, session, when, model, what to do, which screen), each with `by: you | words | default`.
  What the words mean (`routeByWords` in `shared/routewords.ts`, by the list in Settings) fills only what nobody tapped, and
  only a repo and a session that still exist. `fillIn` works it out at every look and nothing of it is stored, so it
  cannot belong to older words. No model and no connection is needed. "Which repo?" waits for 600 ms without a key.
- `startPlan.ts` — ONE plan answers "what does the button do", and the button's words, its glyph and the tap all
  read it. A missing repo is a plan too (`pick`): the button then says "Pick the repo" and opens that list. The model
  is left off the button because its chip stands right above it; the repo and the time are what a tap must not get wrong.
- `startStore.ts` — the one writer of the words, the choices, the held files and the receipt. Words are on disk per
  keystroke, so a reload or the round trip through the annotator loses nothing.
- `heldFiles.ts` — a picture needs a repo's inbox, and here no repo is known. The bytes wait in IndexedDB under
  `start:` and are parked in the send's own lane at the tap, BEFORE the send, so the path in the words names a file that is
  on its way. A file that cannot be parked refuses the start in words, and the box keeps everything.
- `useStartBox.ts` — the wiring. A tap within 400 ms of a change of the button that the person
  did not make themselves (the link going, the chosen session closing) is refused with a sentence: the
  finger was on its way to a button that said something else. The rule compares what the button PROMISES (`planMeaning`,
  `shownNext` in `startPlan.ts`), not what caused the change, so a new cause is covered without being named.

**Undo is a question to the desktop, not a tap that is over when the frame has left.** A row it holds is called off with
`intent.cancel`, which refuses a row that has started; `backlog.remove` and `schedule.remove` delete one in any state, so
words once stood in the box while they ran. The words return when the row itself says `canceled` with no start on it
(`undoWord`), and only then is it removed from its list. Nothing new is on the wire, so an older desktop answers the
same way; one that says nothing within 8 s ends in a sentence that claims neither. Typed on meanwhile, the box keeps the new words and
the old ones are under "earlier".

**More choices puts a copy into the send sheet** (`SendSeed.boxKeeps`, `isSheetCopy` in `outbox.ts`, on disk). Unedited it is
nobody's last copy and the next opening writes over it; one edit in the sheet makes it the person's own, and it is
rescued like any other draft.

Words and files leave the box after the send path has taken them, never before: `startActions.test.mjs` refuses a
send and a backlog row, withdraws a send at its question and fails a picture, and each time looks at what is still in the box.
