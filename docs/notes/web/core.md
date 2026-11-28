# Web notes — core

_Moved verbatim out of [web.md](../../web.md) (App frame, storage, Sheet/Empty/Confirm, useRemoteResource and what no sub-skill owns). Old deep links: see the index there._

# Web (PWA) module map

_Full rationale split out of CLAUDE.md. Index: [docs/notes/README.md](../README.md)._

### Web module map (`packages/web/src/`)

- `App.tsx` — the wiring: core hooks (`core/conn|route|term|queue|launch|send|compose|sessions`), the ws switch, `bindCore`, the overlay table; the screens are `core/launcher` and `core/session`.

  **A choice box is answered where there is room for it, which is not under the terminal.**
  Host `askbox.ts` reads the pending `AskUserQuestion` tool call out of the conversation log, so
  `DetectedPrompt.ask` is the question as written and `PromptOption.desc` is the paragraph the
  terminal truncated at the right edge, cut again by the preview pane, or scrolled off entirely on a
  box taller than the screen. A one-tap button labelled "A + B + C (Recommended)" with its
  explanation nowhere on the phone is a button you cannot honestly press — that enrichment is the
  whole reason this card exists.

  It used to be a BAR under the terminal, and every rendering rule on it was compensating for where
  its height came from: the bar took its space FROM the PTY, and a bar that grows shrinks the grid,
  which SIGWINCHes claude into repainting the box, which is the feedback loop `prompt.ts`'s
  `truncated` fix closes from the other side. So the card was capped at `34vh`, descriptions were
  clamped to three lines behind a `more` toggle, the option list scrolled inside the cap, and the
  whole thing had three sizes (card · one line · a muted handle) plus a per-device standing
  preference for which. **It still lost.** Measured on the report that ended it: a six-option box
  with a paragraph each rendered TWO options, with the other four inside a scroll region that has no
  visible scrollbar on Android and nothing on the card saying they existed — "it does not show all
  options", exactly as described. Meanwhile the READER was drawing the same question, all six
  options, unclamped, in a document with its own scroll — and its options were `<span>`s. The
  surface with room could not answer; the one that could had no room.

  In the terminal view the bar had no argument left either, which is the other half of the report:
  **the CLI is drawing that box** — same options, same descriptions — inches above a card restating
  them, and a terminal is driven the terminal's way, by pressing the option's digit (`cliKeys.ts`,
  the special-key row). A card there is most of a phone screen spent covering the thing being
  answered.

  So the bar is gone, and so are its three sizes, `waterplane.promptMini`, the fingerprinted open/hide
  overrides, the `more` toggle and the `vh` cap. **`PromptAnswer.tsx` is the card body, and the two
  surfaces that draw it are the reader's `tr-ask` and `QuestionsSheet`** — both documents with a
  scroll of their own, so nothing is capped or clamped in either: every option, every description,
  the queued-answer line, a plugin's suggestion (named by `suggestionBy.ts`), the `truncated` sentence, and a commit row that
  is never inside the option list (on a multi-select Submit is the only control that answers
  anything, and a commit button found by scrolling past six options is one that gets missed).
  Sharing the body is not tidiness: the sheet's copy had already drifted, sending a DIGIT at a `nav`
  box (opencode's unnumbered permission dialog), where a digit is a stray character in the composer.

  **One box is answered by tap in the terminal view too: the workspace-trust box**
  (`core/session/termAnswers.ts`, `kind: "trust"` on a running session, nothing else). The "the CLI
  is drawing it, press the digit" argument fails for exactly this box, for two reasons. It is a new
  person's FIRST box, met before they know the key bar exists. And claude 2.1.293 draws it
  UNNUMBERED with the cursor on "No, exit", so a digit does nothing and the obvious Return leaves.
  Filmed in the setup journey, a first session sat there with no way forward but ↓ then ↵ on the
  key bar. The card is the same `PromptAnswer` body as an OVERLAY on the grid's bottom
  (`.term-answer`, with its own scroll), so the PTY is never resized for it, and it covers only the
  rows where the CLI draws the same box. A tap is `answerPrompt`, the host walks the cursor
  (`chooseClaudeNavBox`), and the card goes when the host retires the box. Widen the predicate only
  for a box with the same argument: first contact, and no keystroke that works.

  **Nothing about what an answer IS changed.** Every tap still goes through `core/queue/send.ts`'s `answerPrompt`:
  durable, fingerprinted, first in its lane, refused host-side once the box it names is gone. No new
  send path, and `prompt.answer`/`esc`/`submit` still count the taps — the bar's size counters
  (`prompt.mini`/`expand`/`hide`/`show`, `prompt.detail`) went with the bar, because "how often was
  the card got out of the way" is not a question any more. The reader falls back to the old READOUT
  when no `onAnswer` reaches it, pointing at the CLI: a control that cannot act is not drawn as one
  (`Unavailable.tsx`).
- **The pinned Wi-Fi route** (`hostUrl.ts` with `tlsBaseOf`, `lanRoute.ts`, `lanLink.ts`, `sdk/shellTls.ts`; reasoning in [protocol-and-security.md](../protocol-and-security.md)). A saved row may carry `tls {port, spki}`, learned from a sealed pairing or a `welcome` on a protected `dialUrl`; the page asks the `ShellTls` plugin to hold the pin (the plugin's presence is the capability, never a version). With a pin and a shell that enforces it, the LAN candidate and the link's address become `https://<same host>:<port>` and the desktop is never dialled over plain HTTP on a LAN address: a failed TLS probe falls to the tailnet or says why (`lastRefusal` reads as "the key changed, or someone is between: pair again by code"). The person types the Wi-Fi address plain; a typed `https://` bare IP is dialled as written, never matched to the pin, and the Edit screen offers "use <ip>" (`hostTestWords.ts` `lanHttpsFix`/`lanTlsLine`, which also words the per-row "Encrypted on port 8771" / "Not encrypted yet" / old-APK lines). A tailnet, loopback or `https` base is never rewritten (the listener is only on LAN interfaces). `SavedHost.tlsOff` is the way out: the shield on a row in the host switcher (`askPlainHttp`, through `Confirm.tsx`, reachable with no connection) drops the pin and sets it; a welcome never sets `tls` again while it is on, and a sealed re-pair clears it. A re-keyed desktop heals over the tailnet because a welcome on a protected route REPLACES the pin. The strip says "LAN, not protected" (not "not encrypted": an `https` address can be unprotected too). Nothing here has run on a real phone yet.
- `settings.ts` — **the client half of "settings follow the user, not the browser"** (the keys and the reasoning are in `shared/settings.ts`). **localStorage is PATCHED, not wrapped**: snippets, presets, header commands, the toolbar config, launch flags and the pad are read and written from a dozen places across `App.tsx` and five sheets, and new ones land regularly (`headerCmds.ts` was `presets.ts` copied wholesale) — a rule that only holds where somebody remembered to call a helper breaks silently three edits later, on the device you are NOT holding, so `setItem`/`removeItem` are wrapped once at boot and a `localStorage.setItem("waterplane.snippets", …)` written next month is correct the day it is written. Same argument `hostUrl.ts` makes for patching `fetch`. Write times live in `waterplane.syncTs`; `mergeSettingsDoc` runs on every `settings.all` (sent unprompted on hello, so on every reconnect), which is also what pushes edits made while the tunnel was down — there is no queue of its own. Adopting a remote value fires a `app:settings` event (`onSettingsChange`) because these are held in React state seeded at mount, so without it a template written on the phone would sit in localStorage on the desktop until the next reload. The one case with no right answer — a device that has never pushed holding a value the host also has — resolves to the HOST, and `pushAllSettings()` (Settings → Synced with the host → "use this device's copy") is the escape hatch, since nothing is deleted and the local values are still under the same keys.
- `outbox.ts` — compose durability AND the **offline send queue**. Drafts (unsent text, per session) plus the outbox, which is now the single send path: every compose/slash send lands there as `queued`, moves to `pending` when written to a live socket, and is dropped only on the host's `ok` receipt; `failed` means given up on — and ONLY because the desktop answered and said no in a way that is not safe to send again (a refused op, a stale answer, a prompt left in a composer); a delivery nobody answered is never failed, it goes back to `queued` on `roundDelay` and keeps trying (see the give-up floor in protocol-and-security.md) and the recovery bar offers a restore. Because the entries are in localStorage, text typed while the tunnel is down survives a reload or the OS killing the tab, and **`App.tsx` flushes the queue automatically the moment the socket reopens** — including the submitting Return, so nothing needs tapping. Bounded by `MAX_SEND_ATTEMPTS`/`QUEUE_TTL_MS` so a half-hour-old prompt never fires into a session that has moved on. **The `OUTBOX_CAP` is enforced on the way IN, by `App.tsx`'s `addOutbox`, not by the write path**: a `.slice(-CAP)` in `saveOutbox` can only drop the OLDEST entry, and the oldest entry is routinely an undelivered prompt — the queue's one job failing quietly, precisely when it is busiest. Settled (`failed`) entries are evicted first; if a queue of nothing but live sends still overflows, the oldest is FAILED with a reason so its text stays visible in the recovery bar. Settings → Install & offline has an auto-send switch (on by default) for holding the queue instead. **The retry is only safe because the host de-dupes on `ackId`** (see the wire invariants) — do not add a second send path that bypasses the queue, and do not retry without an ackId. Entries carry a `mode`: `input` (type it into the session — and, with `pendingCreate`, for a session that does not exist YET: the prompts chained behind a queued `session.create`, bound to the real id by `bindPendingSession` when `op.ack` names it), `backlog` (a work item), `upload` (image bytes on their way to a repo inbox — see below), and `op` — the durable form of `session.create`/`fanout.run`/`fanout.followup`/`build.run`, whose full payload (ackId baked in, so a re-send is byte-identical for the host ledger) rides in `op`. Before that, every non-text message went to `ws.send()`, which parks it in a RAM-only queue: opening a session or firing a 12-repo sweep while the tunnel was down was lost on the next reload and invisible in the queue UI. Op entries settle on `op.ack`, never on `input.ack` — they must not press the ack-gated Return and must not `session.record`. Lane keys are `create:<cwd>` / `fanout` (one lane, so sweeps stay ordered) / `fu:<runId>` / `build:<repoDir>`. **`upload` is the one mode that never touches the socket** (it is `api.uploadInbox`'s POST) and **EVERY attached file goes through it, online or not**. It started as the offline path and is now the only one: an annotated image exists nowhere but the tab's canvas state until it is sent, so uploading it straight from RAM leaves a window — the whole transfer — in which a reload destroys it, and a dropped tunnel is exactly what makes `ws.ts`'s watchdog reload the page. The observed failure was text + a marked screenshot, "send & run", tunnel blip, reload: the prompt survived (drafts persist per keystroke) and the picture it named had never existed anywhere else. Parking first writes the bytes to IndexedDB and the intent to the outbox before anything can go wrong, and hands back the predicted path immediately, so the prompt naming it is queued behind it within milliseconds of the tap. The queue is also what enforces ORDER: an attach queues the picture and a prompt saying "look at `.claude/inbox/x.jpg`" together, and delivered the other way round the agent is pointed at a file that isn't there. `queueUpload` (session/annotate flow), `uploadMany` (picked files) and `ImageAnnotator`'s inline send all park; the annotator's direct POST survives only as the fallback for a browser with no IndexedDB. `ws.ts`'s `setReloadGuard` is the other half: the last-resort reload is vetoed (and re-armed) while the annotator is on screen, because everything else the app holds is persisted and that markup is not. Its bytes live in IndexedDB (`idb.ts` store `uploads`, keyed by ackId — a photo is megabytes, and localStorage is the one store the send queue must not be evicted from), it has no ack timeout (an upload on a roaming link legitimately takes a minute; a 6 s receipt deadline would re-POST it mid-flight) but holds its lane through the flusher's `inflight` set, and the re-send is de-duped host-side by `x-dedupe` rather than an ackId. **Three rules make that retry actually work in the background**, and each closed a way the image silently never arrived while the prompt naming it did. (a) A `permanent` verdict is distinguished from a dead link: `api.uploadInbox` used to resolve on ANY status because `xhr.onload` fires for 401/403/5xx too, so `runUpload` saw no `saved[0]`, failed the entry for good and `dismissOutbox` then dropped its bytes from IndexedDB — a transient gate made unrecoverable. Only a 200 carrying `skipped` is the host's verdict; everything else rejects and requeues, and only 413/415 is flagged permanent. (b) The attempt is ROLLED BACK when the link was down, the same rule `armAckTimeout` applies to socket sends and the one this path lacked: retries run on the 5 s sweep, so eight failures went by in under a minute and the image expired ("delivery kept failing") while the tunnel was still coming back. (c) `UPLOAD_STALL_MS` bounds SILENCE, not the transfer — an upload has no ack timeout and the disconnect requeue deliberately skips it, so a POST that neither resolved nor rejected held its lane forever and only a page reload recovered it; XHR's own `timeout` is wrong here because it would kill a legitimate slow 60 MB upload, while a progress-reset stall timer lets a slow-but-moving one run. Aborting before requeuing is what keeps the retry from racing a live POST. (d) **An attempt only counts when the host ANSWERED** (`uploadAttemptWasted` in `shared/queue.ts`, `UploadError.responded`): a status — any status, 500 included — means this file was heard and decided on, while a transport error decided nothing, and `socketOpen` alone is not proof because a host being restarted kills the POST a moment BEFORE its WebSocket close event lands. That gap is exactly where uploads die: `npm run restart` is routine, eight attempts on the 5 s sweep is under a minute, and the image was then failed for good ("delivery kept failing") on a link that was fine either side of it. And a failed upload now **fails the queued messages that NAME it** (`failDependentUploads`, matched on the predicted `relPath` within the same lane): the lane ordering was only enforced on the success path, so a failed image freed its lane like any settled entry and the prompt was delivered pointing at a `.claude/inbox/` file that would never exist — the phone reporting success while the session saw a missing file. **The REFERENCE decides the lane, not the tap that attached the file** (`adoptReferencedUploads` in `shared/queue.ts`): the lane ordering above only ever held when the picture and the prompt happened to be parked under the same key, and they routinely were not — `uploadMany` and the annotator's `onPark` parked under the REPO dir, so an attach made with no session open, a backlog/gallery annotate, or simply switching sessions between attaching and sending left the image in one lane and the prompt in another. Two lanes drain concurrently, so the prompt beat its own image up the wire essentially every time and the agent read a `.claude/inbox/<file>` that did not exist yet — with the link UP, which is why it never looked like a queue problem. Every text-queuing path now runs `guardUploadRefs` first: live uploads whose predicted path appears in the text are moved into THIS lane (ackIds kept — an upload's ackId is the IndexedDB key its bytes live under, and the host de-dupes this path on the file via `x-dedupe`, not on the ledger), and the park-time lane is chosen from where the path will be sent from. A text naming an upload that already FAILED is refused outright (`danglingUploadRefs`, plus `noteDeadUpload`/`deadUploadReason` — a bounded localStorage list, because the path is copied into the compose draft the moment the image is attached and the draft outlives the queue entry, so `failDependentUploads` has nothing to match once the entry is gone): the text stays in the box with "re-attach it", since delivering a path that will never resolve makes both ends disagree about what happened. The path a prompt references is PREDICTED at queue time (`plannedInboxPath` — stem + timestamp + random, so the host's `ensureUnique` has nothing to collide with); if the host renames the file anyway, `rewriteQueuedPath` follows it through every queued message, op payload and the live compose draft. `session.kill` and backlog mutations are deliberately NOT durable: a destructive command delivered an hour late acts on a state nobody is looking at. Also here: the **prompt pad** (`waterplane.pad`) — untargeted drafts, see `PadSheet.tsx`. Alongside the per-session drafts it also holds **sheet drafts** (`waterplane.compose.sheets`, `loadSheetDraft`/`saveSheetDraft`): the text typed in a sheet that has no session to key a draft on — the pad's editor buffer and `StartSheet`'s first prompt — persisted per keystroke rather than on Save. Both are written precisely when there is no tunnel, on a phone that kills backgrounded tabs, so "lost unless you tap Save" meant "lost whenever the network decides"; an interrupted pad note reopens its editor with the text still in it. **Seeding a draft is a DELETE unless it rescues first** (`seedSheetDraft`, `shared/pad.ts`'s `draftToRescue`, lint `local/no-draft-clobber`): this store has no listing of its own, so the only route back to a draft is re-opening the exact sheet that wrote it, and anything that breaks that single route — a routing bug, a reload, an OTA bundle swap, a killed tab — leaves words that exist and that nothing on the phone can reach. `openSend` then overwrote them from its seed, silently, and that WAS the last copy: a prompt typed with a schedule set and a screenshot marked up went that way, and the report was "I can not find that prompt anymore anywhere". A non-empty draft that is not already the seed therefore becomes a PAD NOTE first (`shared/pad.ts`'s `draftToRescue`) and the overwrite is ANNOUNCED, because a silent rescue is a file nobody looks in. The rescue list it used to go to — its own store, its week-long TTL, its *restore* row — is gone with the per-note merge: there is one pad, and a rescued draft is a note on it like any other. `seedSheetDraft` answers `seeded`/`kept`/`refused`, and on a `refused` (the pad is full, which is precisely when somebody opens `send…` on a note to make room) it writes NOTHING: the draft stays exactly where it is and the sheet opens on it. Which is also why the seed then drops its `padId`/`ackId` (`seedAfterRescue` in `sendIntent.ts`) — the sheet is composing the rescued draft, so a Send must not retire the note or the queue row the seed came from, whose words never went anywhere. A rescue that could not happen must not also be a delete. Writing an empty string is left to `clearSheetDraft`, which does not rescue — a discard is the user saying so. The two sheets that OWN a draft still call `saveSheetDraft` per keystroke; the lint rule is scoped off for exactly those, in `eslint.config.js`. Two rules on top of that:
- (Moved to the android-apps extension; the extension owns the log over plugin methods.) `installLog.ts` (now `packages/extensions/android-apps/web/installLog.ts`) + the Apps sheet's second pane — **what actually installed, on which phone, and when.** The rest of the install feature is a phone's own business; this is the one part that is not, because **there is one desktop and there may be many phones.** A build that installed itself overnight leaves its only trace in the device that did it, so the log lives on the host (`packages/extensions/android-apps/host/installlog.mts`) and this module is how a phone tells it and how a screen reads it back. **The report is a re-statement, not an event** — the install worth logging is the one that happened with the tunnel down, so the whole history goes on every `welcome`, unconditionally, and the host merges on a key the phone can reproduce; nothing is queued and nothing carries an ackId, because the delivery is already idempotent and a queued copy would only repeat what the next handshake says. In between, a re-send is skipped when the payload is byte-identical — the host would swallow it either way; that guard is about the LINK, not correctness. **The phone's own clock or nothing**: `installedAt` comes off `ShellPullService`, and a shell too old to stamp it sends no `at` at all rather than the moment this page happened to notice, which would file an overnight install as having happened at breakfast. Only TERMINAL outcomes are reported (`installReportFrom` in shared, node-tested) — `asked` is the system installer waiting for a person and may never be answered, so logging it would claim an install that has not happened. **The device NAME is the one setting that must not sync**: its entire job is to be different per phone, and a synced copy would have the second device overwrite the first one's name with its own — the same reason `waterplane.deviceId` is off `SYNCED_SETTING_KEYS`. The model is read off the Android UA and yields NOTHING where it cannot be read (Chrome's UA reduction writes `K`), so `deviceLabel` falls to `device a1b2c3`, which is honest, rather than `Mozilla`. Attached from `main.tsx` beside `startLocalRtWatch`, whose structural-source shape it copies: `App.tsx` returns early once per overlay, so a store that must report on every connect cannot live inside it — and this needed no `App.tsx` change at all. The screen is the Apps sheet's `installed` pane: one row per install with the app and version, the package on its own line (three repos here build `app-debug.apk`), and a sentence saying who, when, and whether anybody tapped. Device chips and the per-app install count are FILTERS and say what they are hiding, `n of N` with a clear button.

  **`saveHandedAt` is a third save state, and it exists because the other two could each only lie about it.** The bounded wait for the service's answer ended by writing a `saveError`, which every button in the app reads as *the save failed* — and when the answer arrived a second later, nothing retired it: the row went on offering *save to phone* for a file already in Downloads, which is the MediaStore duplicate the whole path exists to prevent. Now an unanswered hand-off is its own fact, with its own sentence (*handed to Downloads, and the phone has not said where it went*), it stops the automatic pump the way an error did, and the service's own answer — or `verifySaved` — clears it. The wait also stopped calling a full `syncNative` per tick: that patches every row, and a patch persists the whole map and wakes every subscriber, so forty-five rows at three polls a second was a thousand localStorage writes to learn one field, during the moment the phone is busy installing an APK. It reads the service's list and syncs once, when there is news — and bails immediately if the row was deleted while it waited, rather than toasting *it is still on this phone* about a file somebody just removed. The install log's screen gained the same honesty about its own emptiness: the doc is cached with the moment it was told (`localState.ts`'s rule — an empty list is a CLAIM), so a cold start with the tunnel down says the desktop has not told this phone yet instead of *nothing has installed itself*, and the reachability line is subscribed rather than read at render.

- `idb.ts` / `offlineCache.ts` — the **read-side offline caches**, the counterpart to the send queue: the phone could keep typing while the tunnel was down but had nothing to type *against* — transcript, slash list and prompt history all died at the fetch. `idb.ts` is a ~60-line best-effort IndexedDB wrapper (DB `waterplane-cache`; stores `transcripts`, `pty`, `uploads`, `pulls`, `tooldetail`, `screenlog`, `gallery` and `artifacttext` — `uploads` keyed by an outbox ackId rather than a session, holding the bytes of a QUEUED image upload, i.e. the only thing in this DB that cannot be re-fetched from the host; every op resolves null rather than throwing, so private mode degrades instead of breaking). `offlineCache.ts` holds transcripts (IDB, newest 12), the slash list per repo (`waterplane.slashCache`, 20 repos — `SlashSheet` used to wipe to `[]` on a failed fetch) and prompt history (`waterplane.snap.history`) **with `output` stripped**: full outputs are multi-KB × 50 entries × N sessions and would evict the one store that must never be evicted, the send outbox. Backlog state has a snapshot too (`waterplane.snap.backlog`), and `Backlog.tsx` goes read-only while the socket is down — except *add*, which is durable. **`prefetchTranscript()` is what makes the transcript cache exist at all for the session you were actually watching.** The cache used to be written only by `TranscriptView`, i.e. only for sessions someone had already opened in READER view — so the normal case (watch a session in the terminal for an hour, lose the tunnel, open the reader to see what it did) found nothing saved and rendered "loading transcript…" over an empty document. The output had been on the phone the whole time; nobody had written it down. It is now also fetched in the background on attach, on each turn-end **for any session, not only the attached one**, and on reconnect — `since`-conditional (a quiet session is one 404 or 204) and throttled to 90 s (×4 under data saver, which multiplies rather than disables: the cache is for the link being GONE, which is when a metered connection has stopped mattering). Skipped while the reader is mounted, since it is already fetching the same document. A failure un-throttles rather than backing off, because the caller only fires this over a live socket. **`sweepTranscripts()` finishes the job**: reading a session offline is only useful if the one you reach for happens to be cached, and the only sessions that ever were are the ones you had open — a phone went offline holding one document and eleven sessions whose reader said "loading transcript…", and which one you want is exactly what you don't know until the link is already gone. `App.tsx` sweeps the whole list on reconnect and every 5 minutes while VISIBLE (a hidden tab's timers are throttled to minutes anyway, and the two events that matter while backgrounded each prefetch on their own), attached session first then newest — the same order the cache's own eviction keeps, so the sweep never fights the prune. Sequential, never parallel: a dozen concurrent fetches over a tunnel that is already the bottleneck would slow the session actually being read. Affordable only because documents are `lite` — a whole list now costs a fraction of what one busy session's transcript used to. A session that 404s (never produced a log) must not abort the sweep, so each is caught on its own.
- the in-flight reading (was `netstate.ts`) / `NetActivity.tsx` — **"is my tap doing anything?"**, the one indicator that is never forgotten. Every HTTP call routed through `api.ts`'s `nfetch` wrapper (which is `jget`/`jpost` and the hand-written DELETE/POST calls) registers as in-flight; `NetActivity` renders a fixed strip at the top of the viewport in three stages — nothing under 400 ms (a bar that flashes on every fast request is worse than none), a 2 px indeterminate bar after that, and past 2 s a chip naming the OLDEST in-flight request plus its elapsed seconds, turning amber past 12 s. The elapsed count is the load-bearing part: on a DERP-relayed path a plain GET takes ten seconds during which the screen used to be completely unchanged, which is indistinguishable from a dead button — and a spinner with no clock cannot answer "is this stuck?" either. Deliberately counted at the `api.ts` chokepoint rather than per call site, so a component that forgot its own busy state still gets an answer. **Background polls must NOT register** (they call `fetch` directly — `api.transcript`, `markInboxSeen`, the usage flush): a bar blinking every 6 s on an idle screen is the noise that hides a real one. `labelForUrl` maps a path to the words. Rendered in BOTH of `App.tsx`'s top-level returns (launcher and terminal), `pointer-events: none` so it can never eat a tap.
## `storage.ts` — the key registry

Sixty-seven `localStorage` keys as string literals across thirty files. That was fine right up until
three questions stopped being answerable by reading any one file.

**Does this key sync?** `shared/settings.ts` holds the allow-list and `settings.ts` patches `setItem`
to honour it, so a key written anywhere is synced correctly the day it is written — but nothing at
the WRITE site says which way it went, and the reasoning for why each key is or is not on the list
lived somewhere else again. The registry groups keys by what they describe (authored content,
device identity, properties of the LINK, work in flight, caches, this browser's own banner history),
which is the same grouping that decides whether a key may sync at all. `SYNCED` is checked against
the shared allow-list at module load, so the two cannot drift silently.

**Does this key still exist?** A renamed key leaves the old literal behind in the one file nobody
grepped, and the symptom is a preference that quietly reverts. A constant that no longer exists is a
type error.

**What shape is it?** Nearly every read was the same six tokens — `try { JSON.parse(getItem(k) ?? fb) }
catch { fb }` — copied about forty times, each with its own idea of what an empty value is. `lsJson`
takes the fallback as an argument instead, and treats a stored `null` as absent, which several of the
copies did and several did not.

The helpers are thin on purpose. This is a REGISTRY, not a wrapper you must remember to use: the
cross-cutting rules that actually matter (the sync, the timestamp) still live in `settings.ts`'s
`setItem` patch, for the reason that file states at length. `tools/eslint/rules.js` refuses a new
`waterplane.*` literal outside `storage.ts`, which is what keeps the registry from becoming a list that
some keys are on.

## `Sheet.tsx` — the frame, written once

Thirty-three files were hand-rolling `div.sheet` → `div.sheet-head` → a back button holding a
`ChevronLeft` → `span.brand`. Forty-six copies, because several sheets have more than one head.

Repetition is the small half. The real cost is that this is the CLOSE affordance on a full-screen
overlay, i.e. the only way out on a phone, reimplemented thirty-three times — and that
`.sheet-head`'s CSS carries three separate comments about buttons pushed off the right edge, all
written against markup that was copied rather than shared. A layout rule learned once could not
propagate.

`SheetHead` is the head alone, and it is what the existing sheets adopted: several have a second head
(`FilesSheet`'s file view, `GitView`'s diff), their own scroll container, or a footer that is not
`.sheet-actions`, so rewriting thirty-three render trees to fit one frame would have been a much
larger change for the same benefit. `Sheet` — the full frame, for anything new — is built from
`SheetHead`, so the two cannot drift. Layout still lives in `styles.css`; this owns structure only.

Migrating turned up two heads that had quietly diverged: `NetHealthSheet` used `className="key"` for
its back button and an `<h2>` for its title, and App's model picker used a text `‹` instead of the
icon. Both now match everything else, which is the sort of thing forty-six copies guarantee and one
component makes impossible.

## `useRemoteResource.ts` — one host read, told honestly

Twenty-six sheets had written the same five pieces of state (`loading`, `err`, the rows, the cached
copy, when the cached copy was taken) and the same effect around them — twenty-six slightly different
answers to the question this whole app is about: what do you show when the tunnel is down?

The rule stated in several places here — "cached rows always say how old they are", "with the socket
down, status is labelled *last known*" — is exactly the kind that survives being written once and
rots when it is written twenty-six times. A sheet forgetting the age label is not a crash. It is a
screen quietly claiming to be current, which is worse, and it is invisible in review because the
sheet looks finished.

So the cache is seeded FIRST (paint immediately, offline or not), the live read replaces it, and
`state` never lets the two be confused: `fresh` / `cached` (with `age`, which is not optional) /
`loading` / `error` / `offline`. `error` and `offline` are deliberately separate — "the host refused
this" and "the host was not reachable" lead to different next actions, and collapsing them is how a
permissions problem gets read as a bad tunnel for a week. On a failure the cached data STAYS: it is
still true about the moment it was taken, and it is the only thing on screen. Only the label moves.

`cached` is not a claim about the link: the copy is on screen during every read too. So the sentence
(`stalenessNote`, `format.ts`) reads `inflight`, `gap` and `error`, and says "the link is down" only
when it is. The hook also subscribes to the link, because reading it once per render left a sheet
opened during a reconnect on its cache, saying the link was down under a live strip (2026-11-07).

`offline` is also an INPUT, because the link signal this app trusts is the SOCKET: `navigator.onLine`
stays true while the Tailscale path is dead, which is the exact failure every offline path here
exists for. A caller that already knows the socket is down passes it, and the cache is served without
spending a request that can only time out — which is what `FilesSheet` was doing by hand.

`key` is also what a late response is matched against, so a slow answer for a repo you have navigated
away from is dropped rather than painted over the new one.

`inflight` is a SIXTH fact and not a sixth state, because it answers a different question: `loading`
means *nothing to show yet*, `inflight` means *a read is out right now*. They came apart the moment a
refresh button wanted to say it was working. `loading` is set only by the first read and by a
NON-quiet `reload` — and every refresh button in this app re-reads quietly, or by moving the key,
because blanking a document somebody is looking at to prove a request went out is worse than the
wait. So `state === "loading"` is false from the first paint onward, and the two token screens spent
a release keying a `disabled` attribute on it and then a spinner, neither of which ever fired. It is
COUNTED rather than a boolean (a key change starts the next read before the cancelled one has
unwound, and a flag would be cleared by the loser) and decremented in a `finally` even for an answer
that is no longer wanted — the request really has finished, and a stranded count is a spinner that
never stops. **A button that cannot tell whether it is running is the same defect whether it spends
that on a spinner or on a grey.**


### What actually adopted it, and what did not

The hook shipped and then sat there: two importers (`FilesSheet`, `UsageSheet`) and two exported
wording helpers (`stalenessNote`, `agoText`) with no call sites at all. A shared rule nobody imports
is a comment.

Now on it: `SlashSheet` (a per-repo palette cache that never said how old it was, and a `.catch` that
rendered a refusal identically to a dead tunnel), `GitView` (both reads were
`.catch(() => setX(null))` — a repo the daemon refused and an unreachable host both painted an empty
list under a header that still said "Review"), `SecretSheet` (two `.catch(() => {})`, on the one
sheet where an empty target dropdown means typing a credential at a path that may not exist),
`SetupSheet` (a checklist that could not be READ is not a repo with no problems — and its `error`
now only ever means the READ failed, because a failed FIX has its own state), and `ArchiveSheet`
(where "No conversations here yet" was being said about repos holding hundreds).

Paging stays hand-rolled beside the hook in `ArchiveSheet`, deliberately. "What is in this archive"
is a read that can be stale, refused or unreachable; "give me the next thirty" is an append that only
happens with the link up and a page already on screen. Folding the append in would let every "load
more" blank the list it is extending.

Four sheets are deliberately NOT on it, and the reason is the same in each: **there is no promise to
wrap.** `ScheduleSheet`, `BuildSheet`, `HistorySheet` and `Backlog` render props pushed over the
SOCKET — App holds the state, the host publishes it, and there is no fetch to have five states about.
`SearchSheet` is the same shape and got the honest half by hand: with the link down its request never
leaves, so it used to sit on "Searching…" for ever, and it now says which nothing that is.
`Gallery` and `PullSheet` have real reasons of their own — a gallery listing is keyed by COVERAGE so
one can be re-filtered into another (`shared/gallery.ts`), which is a cache contract the hook's
single `key` cannot express, and a pull row's state is a TRANSFER (bytes, offset, attempts), not a
read.

The eight hand-rolled `ago()` implementations are down to one (`format.ts`). They differed in whether
they rounded or floored and in where they stopped counting, which breaks nothing and is exactly why
they stayed: two screens showing one instant as "59m ago" and "1h ago" read as two instants, and no
test can notice.


## `SearchSheet.tsx` — three stores, because "what did I ask for" is its own question

The sheet shipped with two: `recent output` (the rendered terminal text) and `full history` (the
persisted prompt AND output of every recorded turn), with `recent` as the default. Neither answers
the question the cross-session search is most often opened for — *where did I say that* — and the
one that comes closest answers it by burying it. A turn's output is hundreds of lines the CLI wrote;
a word that appears in both a prompt and the reply to it ("test", a filename, a branch name) matches
the output dozens of times over the single line somebody typed, and the forty-hit cap is spent on
the CLI's own words before a prompt is reached.

So there is a third scope, `prompts`, and it is the DEFAULT on the all-sessions search. It scans the
recorded `text` of every history entry and nothing else — prompt, slash command and filed backlog
item alike, since all three were sent INTO the session by a person, and each hit still carries its
turn label so the snippet says which kind it was. It is `scanPrompts` in host `sessionSearch.ts`,
deliberately not `scanHistory` with a flag: the two answer different questions, and the difference
is the whole feature.

**The default is keyed on the surface, not set once.** Opened from the terminal toolbar over one
session this sheet IS the CLI's find — the question there is about what is on the screen — so a
scoped search still opens on `recent`. Across sessions the words being looked for are the user's
own, so it opens on `prompts`.

Additive on the wire (`SessionSearchScope`, `PROTOCOL_VERSION` stays 1): the host branches three
ways and an unknown scope still falls through to `history`, which is what shipped.

## No tap may be silent

`ws.ts`'s `send()` RAM-queues whatever it cannot deliver, invisibly, and the reconnect watchdog's
page reload throws that buffer away. So a bare socket write in a tap handler is a button that
sometimes does nothing and never admits it. The report that started this rework was three sentences
long and all three were about that: *"no button that I press does anything"*, *"pressing the buttons
does nothing"*, *"this shit does nothing"*.

The rule this repo already stated in prose — `sendInput`'s own comment explains precisely why an
answer must not go back through it — was obeyed wherever somebody had happened to read that
paragraph, and 52 tap handlers had not.

Two helpers in `core/conn/useConnection.ts`, because these frames are deliberately NOT durable ops: a "switch that
schedule off", a "cancel this build", a "delete that log" delivered an hour late is a decision about
a situation that has already resolved itself, which is why they are not in the ackId ledger. The
answer for them is not durability, it is a RECEIPT.

- `liveSend(frame, done, blocked?)` — refuse with a reason while the socket is down, confirm when it
  is up. Every tap ends in a sentence.
- `liveAsk(frame, blocked?)` — the same guard for a READ. The screen filling in is the receipt, so a
  confirmation toast there would be noise; what a read still needs is the other half, because a
  question that could not be asked looks identical to a list that is simply empty.

Seven taps got real fixes rather than a receipt bolted on. The largest is `SlashSheet`'s **run**,
which was the only prompt-runner in the app outside the outbox: text, Return and a `session.record`
as three bare writes, so on a dead tunnel the palette closed, the command never ran, and the history
never showed it. It is the same act as typing `/cost` in the compose box and now takes the same path
(`submitInput` — durable, ackId'd, echo-checked host-side, recorded by the host rather than by a
second frame that could arrive without the first).

`tools/eslint/rules.js`'s **`no-silent-send`** is the build-time half. It fires on a socket write
inside a JSX handler (`on[A-Z]…`) whose body contains no toast and no queue call. Two scoping
decisions keep it a rule rather than noise:

- Only `on*` JSX attributes. An effect, a reconnect sweep and a timer all write to the socket
  legitimately, with nobody standing over them.
- A bare `send(…)` counts as a socket write only in a file that BINDS one off the connection
  (`.send.bind(` in the source). Several sheets have a local `send` that is a callback prop, and
  flagging those would have made the rule 74 findings of which 22 were wrong.

There is one inline exemption, `Terminal`'s `onResize`: the terminal reports its own geometry on
every layout change, so a toast would fire several times a second while the keyboard opens, and a
resize that never lands is superseded by the next one and by `session.attach` on reconnect.


## The overlay ladder became a table

`App.tsx` chose which sheet to show with forty sequential `if (overlay === "x") return …` branches,
1,450 lines of them. Two costs, and the line count is the smaller one.

Adding a sheet meant splicing into the middle of that chain — five thousand lines away from
`PERSISTED_OVERLAYS` in `routing.ts`, which is the OTHER list a new overlay has to appear in and the
one that decides whether a reload lands back on it. Two lists that must agree, edited five thousand
lines apart, with nothing connecting them.

And because every branch RETURNED, anything meant to be on screen at all times had to be repeated
inside every branch that could be showing. A layer rendered in only some of them is a layer that is
missing from the rest, and that failure does not announce itself — it is the same shape as the bug
that made every refusal fired from a sheet a button with no effect and no sentence.

So: `overlayViews`, a `Partial<Record<Overlay, () => ReactNode>>`, one `overlayNode`, one return.
Anything always-on belongs AROUND that, never inside a branch of it.

The guarded entries are the detail worth keeping. A branch like `overlay === "image" && ann` used to
fall through when its backing state was missing, landing on the screen underneath. The table entry
returns `null` instead, and `overlayNode ?? the screen below` reproduces that exactly — which is what
makes a reload that restored `"image"` with no picked file paint the launcher rather than an empty
sheet.

What this deliberately did NOT do is move the ladder into its own file. The bodies capture 211 names
from `App()`'s closure; the context interface that would require is worse than the file it replaces.
That extraction becomes tractable only after the state is grouped into domain hooks — the capture set
collapses when the ladder reaches for `net.pulse` instead of eight separate names — and the hook
extraction is the part with real regression risk (a send queue whose flusher must see each write at once and 52 effects whose
ordering is load-bearing), so it wants doing one group at a time with the suite green in between.


## The session screen before the session exists

Two screens answered "start work in this repo", and which one you got depended on whether the
tunnel happened to be up.

**Online:** the launcher's `+` queued a durable `session.create` and left you on the launcher.
Navigation rode on `op.ack`, so on a good link that is a beat and on a bad one it is a receipt
window plus however many attempts — with a spinner chip on the repo row as the only sign anything
had happened. Nothing would take a prompt until the CLI was up.

**Offline:** `openRepo` deliberately diverted to the Send sheet, on a sound argument — an empty
terminal queued for later is not what anyone wanted; the work that runs in it is the point. But
the sheet is a different surface with different features (its own composer, a `To` row, a `When`
row, "write the prompt first", `Start in usmc`), and it is the surface you got precisely when the
app was least able to help.

So the same act had two dialogues, and the poorer one was the offline one.

**The fix is that a queued create IS a session on screen.** `pending:<createAck>` is a synthetic
`SessionInfo` — id per CREATE and never per repo, because the send lane is per repo and two opens
of one checkout must not share one screen — and `active` falls back to it, so the real session
screen renders with no branch of its own. The terminal area carries the explanation the overlay
mechanism already had a slot for (`kind`): *warming up the CLI for you…*, *offline — the session
will be created once you are back online*, *the desktop has it*, or the refusal in the host's own
words with **try again** beside it.

Three things make it more than a placeholder:

- **Typing needs no new path.** `submitInput` routes a `pending:` id into `queueSessionPrompt`,
  which is where prompt 2 of a chain has always gone: the create's own lane, `pendingCreate`,
  released onto the real session by `bindPendingSession` when the ack names it. Every caller —
  compose Send, header chips, the Send sheet's `session` branch, snippets — inherits that for free.
- **Files need no new path either.** `laneFor()` maps the screen id onto `create:<cwd>` in the two
  places a lane is chosen (`guardUploadRefs`, `queueImageUpload`), so an attached photo is parked
  ahead of the prompt naming it, exactly as `startSessionWithPrompt`'s `needs` expects.
- **The draft survives the handover.** Drafts are keyed by session id, so `adoptPendingSession`
  copies it onto the real id before switching — otherwise words typed while the session warmed up
  would vanish at the one moment nobody would suspect: the moment it opened.

What it cannot do says so rather than pretending. There is no PTY, so the raw-key row is not
rendered, CLI mode is not applied (the toggle is remembered, not obeyed), `session.resize` is not
sent, the reader and the star are absent, and the toolbar's slot carries an `Unavailable` line
naming the three groups of verbs and why. The destructive button drops the queued create instead
of killing a session that does not exist.

Two rules worth keeping:

- **The screen must outlive its queue entry.** `op.ack ok` retires the create row, and for a
  create the host PARKED (holding it until its files land) the session id arrives later still, on
  `launch.opened`. A screen derived from the entry alone would fall back to the launcher on the
  very ack that means it worked, so what was opened is remembered in `pendingKept` and the entry
  only ever adds detail.
- **Adoption never ambushes.** `adoptPendingSession` moves the view only when you are standing on
  that create's screen — the same reason `queueOp` refuses to `focus` an op that was queued
  offline and may land twenty minutes later.

## CLAUDE.md entries in full

CLAUDE.md keeps the rule; these are the web-module entries as they were written before the compression
pass, carrying the reasoning they were trimmed of. Nothing below is a summary — each block is the
original paragraph, and CLAUDE.md's per-entry links point at these headings.

### `storage.ts`

- `storage.ts` — **every `localStorage` key this app owns, in one place**, plus the four readers each
  of thirty files was re-writing (`lsGet`/`lsJson`/`lsSet`/`lsSetJson`, which swallow the private-mode
  and quota throws once instead of forty times). Sixty-seven keys as string literals had made three
  things unanswerable from any one file: whether a key SYNCS (the `LS` groups say so, and `SYNCED` is
  checked against `shared/settings.ts`'s allow-list at load, so the two cannot drift silently),
  whether it still exists (a renamed key left the old literal in the file nobody grepped, and the
  symptom is a preference that quietly reverts), and what shape it holds. A registry, NOT a wrapper
  you must remember: the cross-cutting rules still live in `settings.ts`'s `setItem` patch, for the
  reason that file states at length. `tools/eslint/rules.js` refuses a new `waterplane.*` literal outside
  this file.

### `Sheet.tsx`

- `Sheet.tsx` — `Sheet` (full frame) and `SheetHead` (the head alone). Thirty-three files were
  hand-rolling the same back button and `.brand` — forty-six copies — which is thirty-three chances
  to get the CLOSE affordance wrong on the one screen where a phone has no other way out, and the
  reason `.sheet-head`'s CSS carries three separate comments about buttons pushed off the right edge
  is that the markup they were written against was copied, not shared. Existing sheets keep their own
  `div.sheet` (several have a second head or a footer that is not `.sheet-actions`); `Sheet` is built
  from `SheetHead`, so the two can never drift.

### `Empty.tsx`

### `Confirm.tsx`

- `Confirm.tsx` — **"are you sure?", once, and never through `window.confirm`.** Two idioms for one
  interaction: three sheets hand-rolled an ARMED TAP (a boolean, a `danger` class, "sure?") and four
  sites called `window.confirm`, a NATIVE MODAL that blocks the WebView's event loop, cannot be
  styled or driven by this repo's own browser automation, and in the APK renders as a system dialog
  stamped with the local asset server's origin. `ConfirmButton` is the armed tap where the act is
  known at render time — one armed button app-wide (arming row B disarms row A, which `ArchiveSheet`
  had by accident) and it DISARMS ITSELF after `ARM_MS`, the half nobody wrote: a row armed and
  scrolled past used to delete a conversation on the next brush. `askConfirm()` is the dialog for a
  question that arrives too late to be a label — a host frame naming uncommitted work, a branch
  delete that came back "not fully merged" — mounted once in `main.tsx` beside the toast, because
  `App` returns early once per overlay. `onConfirm` is named `on…` deliberately: `no-silent-send`
  still sees through it.

### `useRemoteResource.ts`

- `useRemoteResource.ts` — **one host read, told honestly.** Now actually adopted: `SlashSheet`,
  `GitView`, `SecretSheet`, `SetupSheet`, `ArchiveSheet` and `FilesSheet`/`UsageSheet` (it had two
  importers and its wording helpers had none — a shared rule nobody imports is a comment).
  Deliberately NOT on it are the sheets rendering SOCKET-pushed props (`ScheduleSheet`, `BuildSheet`,
  `HistorySheet`, `Backlog`, `SearchSheet`: there is no promise to wrap), `Gallery` (its cache is
  keyed by COVERAGE so one listing re-filters into another — a contract one `key` cannot express) and
  `PullSheet` (a transfer, not a read). `format.ts`'s `ago` is the one "how long ago" left of eight. Cache seeded FIRST (paint immediately,
  offline or not), live read second, and a `state` that never lets the two be confused: `fresh` /
  `cached` (with `age`, which is not optional) / `loading` / `error` / `offline`. The last two are
  deliberately separate — "the host refused this" and "the host was not reachable" lead to different
  next actions, and collapsing them is how a permissions problem reads as a bad tunnel for a week.
  `offline` as an INPUT takes the socket signal, because `navigator.onLine` stays true while the
  Tailscale path is dead. The rule it centralises ("cached rows always say how old they are") is
  exactly the kind that rots when it is written twenty-six times: one sheet forgetting the age label
  is not a crash, it is a screen quietly claiming to be current.

### `App.tsx`

- `App.tsx` — the wiring: one call per core hook (`core/*`), the ws switch, `bindCore`, the overlay
  table. Queue (`core/queue`) is a **store**
  (`writeOutbox()` sets localStorage then `outboxStore`, which `outboxRef` reads; never a functional
  `outboxStore.set` updater — one writer, one derivation). **It returns early once per overlay**, so an always-on
  layer may not live in it: `HintLayer` and the toast were rendered on the launcher and terminal
  branches only, so inside a sheet a hint card never mounted (and a `confirm` hint SWALLOWS the tap
  it explains — every hint-gated button in a sheet was permanently dead) and every refusal was a
  sentence painted for nobody. Both are mounted once in `main.tsx` beside `NetPulseBar`, state in
  `hints.ts` / `toast.ts`; `showToast` is unchanged at its ~100 call sites.
  **An explicit send beats `holdUntilIdle`** (`holdWall`/`unpark`): "send now"/"send all" already
  cleared the backoff and `serial` on the argument that a tap is a decision, and not clearing the
  park left it blocked `held` on the very flush the tap ordered. A busy TURN is not a wall — every
  un-parked entry types into one — but a question box, an unparsable dialog and a limit block are:
  those keep the hold and get NAMED. The entries ahead of it in the lane are unparked too (a held
  entry holds its lane), and a `pendingCreate` entry never is (its park is for after it is bound).
  **Which sheet is on top is a TABLE** (`overlayViews`, one `overlayNode`, one return). It was forty
  sequential `if (overlay === "x") return …` branches, and the shape cost more than its 1,450 lines:
  adding a sheet meant splicing into the middle of that chain five thousand lines from
  `PERSISTED_OVERLAYS` — the other list a new overlay must appear in — and because each branch
  RETURNED, anything meant to be on screen at all times had to be repeated inside every branch that
  could be showing. A miss returns null and falls through to the screen underneath, exactly as an
  unmatched branch did, which is what the guarded entries rely on: an overlay whose backing state is
  gone (a reload restored "image" with no picked file) paints the screen below, not an empty sheet.

## Moved out of skill `web` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

Prose cut from `.claude/skills/web/SKILL.md` when it was groomed; the rule stays there, the story is here. Verbatim.

### `Sheet.tsx` — the old back-button count

`SheetHead`: 33 files hand-rolling a back button is 33 chances to get CLOSE wrong. (Today 49 `.tsx` files import `SheetHead`.)

### `useRemoteResource.ts` — the `inflight` story

`inflight` is a SIXTH fact, not a sixth state; the story is in [`useRemoteResource.ts` — one host read, told honestly](#useremoteresourcets--one-host-read-told-honestly).

### `App.tsx` — chatty pushes and toasts

**A chatty push nothing on screen reads keeps `prev`** — `build.output` and `assess.state`'s 1.5 s progress frames all guard on the overlay, or a 20-minute run is ~800 whole-App renders on every phone; a status TRANSITION, a new id or a `null` is NEVER swallowed.

**A toast's clock is the LENGTH of its words** (`toastMs`) and **every toast is also a ROW** in a bounded log (`ToastLog.tsx`, *On this phone*) apart from the host's alerts, and NEVER counted into the unread badge.

### Sheets inventory (cut: no rule)

Full-screen overlays with a `track()`ed entry point: `Backlog` `Gallery` `GitView` `SlashSheet` `NewMenu` `ImageAnnotator` `QueueSheet` `SendSheet` `ActivitySheet` `PadSheet` `FanoutSheet` `QuestionsSheet` `SnippetSheet` `BranchPicker` `HistorySheet` `SearchSheet` `OutlineSheet` `SecretSheet` `SetupSheet` `SentLogSheet` `BuildSheet` `UsageSheet` `SpeedTestSheet` `NetHealthSheet` `AppUpdate` `HostSetup` `PullSheet` `ImageSwiper` `ScheduleSheet` `ScrollbackSheet` `FilesSheet` `ArchiveSheet` `CliHealthSheet` `AssessSheet`. The live list is the `overlayViews` table.
