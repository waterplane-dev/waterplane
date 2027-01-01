# Web notes — files

_Moved verbatim out of [web.md](../../web.md) (downloads and pulls, APK self-install, annotator, gallery, files, storage, offline caches). Old deep links: see the index there._

- `updateTrust.ts` / `updatePins.ts` — **the JS half of the signed web bundle** (plan: `.claude/outbox/lan-security-plan.md` section 5, gitignored). `updateTrust.ts` is pure: it reads `signed` with the same checks as `ShellBundleVerify.parse`, verifies with WebCrypto, and `decide` is the policy table, so a manifest refused here costs no download where one refused only natively costs a whole bundle. `updatePins.ts` holds what a protected welcome offered and carries out what a person answers. Why each choice: a key is learned from a welcome alone only the first time, because an up-to-date phone has no manifest to judge; a CHANGED key waits for a manifest signed by it (or a new pairing with a code), so the dialog is about the key that really signs. **The row gets the key only with a yes for that row**, and "allowed" means everywhere that the row's key is the shell's for its id (`allowedHere`): the id and the public key are only what a desktop says, and a desktop never allowed could otherwise state an allowed one's, be shown as allowed and have its own key put to the person as that one's new key. A no is kept on the row (`SavedHost.updateNo`), so it outlives the start, the key and the id, and only the button in app version asks after it. A dialog put off (Back, a cancelled fingerprint) is no answer: it comes back once per app start and row (`UPDATE_ASKED_KEY`, session storage, because a switch between desktops loads the page anew), and only on a visible screen, because a phone reconnects far too often to ask on every connect. On a shipped APK a key change never raises `askConfirm` unasked, since a second ask answers the first `false` and could cancel someone's real question. A restored desktop (same key, lower `gen`, also `--rollback`) has no direct native reset: `pinUpdateKey` asks nothing for a pinned key and keeps its `gen`, so the way through is forget then pin, two dialogs, pre-announced in the refusal; a person who stops between them keeps the row's mark, so the JS check still stands and the button goes straight to the second question. A passive device opens no socket, so no welcome can ever bring it a key. The manifest therefore states `hostId` and `updateKey` beside the signature, and `judge` takes them for an offer on such a device alone, on a shell that needs a key; on an older shell a signed manifest is taken there as before keys existed. `refreshThemeOverlay` runs before `seedRouteNet`, which is safe here: the seed changes what `plainHostRoute()` answers, not the address dialled, and the overlay is cleaned CSS values and a name with no part in update trust.
- `ImageAnnotator.tsx` — the marks are **editable after placing**, and one of them is a plain **line**.
  A phone drag is imprecise and a circle placed two centimetres off used to cost the whole mark (undo,
  redraw, at whatever zoom you happened to be at): the `move` toggle turns drawing off, a tap selects
  the topmost mark under it — strokes hit-tested against their LINE, since a diagonal arrow's bounding
  box is mostly empty — and a drag moves it, while the two end dots reshape it. The live drag is held
  in a ref and repainted per pointer move, exactly like a fresh draw, rather than through state.
  The selection chrome is drawn on the same canvas `toBlob` exports, so `flattenAsync` repaints
  `plain` first — otherwise a dashed blue box ships inside the uploaded PNG. Emptying the marks
  (undo/clear/delete) leaves move mode, or the canvas silently ignores every touch.
  **A SMALL mark cannot be dragged by its own dots — the finger covers the very thing it is
  placing.** The proven answer, from Procreate's Transform and Lightroom mobile rather than from a
  floating handle (an offset cursor or a text-selection lollipop just relocates the occlusion onto a
  new piece of UI a person then has to aim and read), is RELATIVE drag: the finger can land anywhere
  and the selected mark follows by the delta, so the finger is never on the mark at all and nothing
  needs positioning or clamping to the screen. `annMove.ts` is that decision, pure and pinned by
  `annMove.test.mjs`: `smallOnScreen` measures a mark's own end-to-end span AT THE CURRENT ZOOM
  against the same 48px touch-target floor `grabTol` now grants every mark's hit area, so a mark just
  at that edge is exactly as easy to pick as it is to see is small; below it the end dots are not
  drawn (a dot nothing can land on is a promise the UI cannot keep), so a direct drag on a small mark
  always means MOVE. `moveGrab` is the whole pointer-down priority — an end dot beats picking a mark
  under the finger beats a relative drag on the current selection beats nothing — kept in one place so
  the order cannot drift between call sites. Move-vs-resize, otherwise the same gesture, is declared
  by a three-chip row (`whole · A · B`, `tail · head` for an arrow) that replaces the hint line while a
  mark is selected: the chip is what a floating "resize handle" would have had to BE, with no
  on-canvas geometry to manage, and it is consulted only for a relative drag — a direct drag on a
  visible dot always reshapes that end regardless of what the chip says. A relative drag that moved
  less than `TAP_SLOP_PX` was a tap on empty space, not a move: the deselect-on-empty-tap gesture is
  deferred from pointer-down to pointer-up for exactly this reason, so a genuine drag starting there
  still works. **A move now clips on release through the SAME `annClip.ts` rules a fresh draw does**
  (`settleMove`) — direct drags used to commit unclipped, so a mark could already be shoved half
  off-image with no cut at all. The one new rule is the caller's: a move that would leave nothing on
  the picture is REFUSED, not deleted — the mark snaps back to where it was and the chip row says so,
  because a drag has no undo of its own and a slip must not read as a delete.
  **Knob mode is the opt-in other answer** (`annKnobs.ts`, the `knobs` toggle in the move row,
  `waterplane.annKnobs` — SYNCED, because it was asked to be remembered and the annotator opens on
  whichever device the picture is on). Carried over from a children's drawing app, where it was built for a four-year-old:
  the selected mark wears move · size · turn knobs, each hanging off it on a STRING, so the finger is
  on the knob and the mark stays visible — the occlusion is moved off the mark rather than the gesture
  being moved off it. Relative drag stays the default; some people would rather grab than drive from
  elsewhere, and a knob names its gesture where the chip row must be read first. Every mark turns
  except the highlight band: a segment swings its two points, and a mark with an area gains
  `Mark.angle` about its middle — drawn through a turned canvas, hit-tested in its own frame, kept
  whole-or-dropped by `annClip` like the ellipse, and a turned BLUR pixelates the upright box AROUND
  it clipped to the turn (drawing it through a turned canvas would hide the wrong pixels). The band is
  never turned: the host reads its words as an upright strip. Knobs are sized for adults (36 px, a 48 px catch) in screen px at any zoom, pulled back onto
  the picture at an edge and swung round the mark off each other, and they work off the drag's TOTAL
  delta from `base` — so a displaced knob still moves the mark exactly as far as the finger — and
  commit through the same `settleMove`. In knob mode a drag from empty space does nothing; only its
  tap deselects.
  **A mark may be started off the picture.** The gesture belongs to the WRAPPER (the letterboxed area
  around the canvas), not to the canvas: on a phone-sized image a thumb aiming at the very edge lands
  ON the edge, so the first pixel of the drag is already inside whatever it was meant to enclose, and
  the only repair was undo-and-try-again at whatever zoom you happened to be at. `toCanvas` answers
  for a point outside the image too (it maps through the canvas's own rect, which the zoom/pan
  transform already reflects), so nothing else in the drawing path had to change — what did was that
  the marks now have to be CUT. What overhangs is not part of the picture: the canvas clipped it away
  the moment it was drawn, and the one place it would have survived is the sentence `annNote.ts`
  writes for the agent — as percentages of an image those pixels are not in, paid for in tokens and
  read as a claim about something nobody can look at. `annClip.ts` is that cut, pure and pinned by
  `annClip.test.mjs`, and it is four different rules because a mark is four different things. A BOX
  (rect, blur, highlighter) is clipped to the image: its visible part cannot change, since the canvas
  had already clipped it, and what the clip adds is a stroke on the cut edge — the honest drawing of
  "this runs to the border". A SEGMENT (line, arrow) is clipped along its OWN line (Liang-Barsky), so
  an arrow drawn in from off the picture still points where it was aimed with its tail on the border;
  a bounding-box test is not enough here, because a stroke across a corner can have a box that
  overlaps and a line that never does. An ELLIPSE is dropped or kept whole and never clipped:
  shrinking its box shrinks the arc, so a circle would visibly redraw itself the instant the finger
  lifted, and a mark that moves on release is worse than one that overhangs. A LABEL is MOVED onto
  the image, never dropped — it carries typed words, and the never-overwrite-typed-words rule applies
  to a mark as much as to a draft. The same change fixed `clampToImage`, which clamped the ORIGIN and
  kept the width: a crop dragged in from off the left had its right edge pushed further right than it
  was drawn, i.e. it grew as it was dragged off. Both edges are clamped now, which is identical for
  every rect that starts inside — the only ones that could exist before this. The `line` tool is
  the arrow minus its head, and `markBody` names it from end to end (`red line from top-left
  to bottom-right`) — the note is what tells the agent WHERE to look, so a new tool that draws but
  says nothing is half a feature. Every mark states its position as a coarse word AND percentages of
  the image (`top-left (x 12%, y 8%)`, a region as a span on each axis): percent and never pixels,
  because `scaleForUpload` re-encodes the flattened PNG on the way up, so a pixel coordinate names a
  grid the agent never receives. A **text** mark carries its typed string VERBATIM and unclipped —
  it is the one mark that says something the geometry cannot, so it is the last thing that may be
  summarised away; only whitespace is flattened (the note is one line) and the delimiting quotes are
  neutralised so a label containing one cannot read as two marks. The note's own parentheses are why
  `features/images/logic.ts`'s `swapImageRef` tolerates one level of nesting when it strips a stale `(marked: …)`: a
  `[^)]*` stops at the first coordinate and leaves half the old note in the prompt.
  The text mark is placed in TWO steps — a tap stages the spot, a bar under the canvas takes the
  words — because the one step it used to take was `window.prompt`, a native modal that blocks the
  WebView's event loop (the reason `Confirm.tsx` exists) and that an Android WebView may suppress
  outright: the tool drew nothing at all, which is what "add a text marker" was asking for. Leaving
  the text tool drops a staged label rather than keeping an invisible pending spot, and placing
  empty text places nothing — a mark you can only find with undo is worse than no mark.
  The palette is ONE dot of the current colour that opens a row of swatches, and it opens a row
  BELOW the toolbar rather than a popover anchored to itself: the toolbar scrolls sideways, so an
  anchored layer drifts off its own dot. Five always-on swatches were five slots of a phone's
  toolbar spent saying one thing, which is what pushed `undo` — the control you reach for mid-mark,
  with a slip already on screen — to the far end of a strip you had to scroll to reach it. Undo is
  first now.
  **This screen has no text field of its own, so it blurs whatever had focus on mount.** The
  keyboard arriving here belongs to the compose box you tapped `attach` from (Android does not blur
  a textarea when a button is tapped), and it costs the image half its height twice over: the fit is
  measured against a wrapper the keyboard has already shrunk, so dismissing it left the picture
  small and the only way back was pinching. A `ResizeObserver` on the canvas wrapper re-fits when
  that height changes — but only while the view still IS the fit, since after a pinch the user's
  view is the one that matters; `fitRef` is updated either way, or *reset zoom*, the ×N readout and
  the min-zoom clamp would be quoting a wrapper that is gone.
- `annNote.ts` + the **highlighter** (`ImageAnnotator`'s `marker` tool) — **what a marked image SAYS, as opposed to what it shows.**
  The summary used to be built inline in the annotator and was a list of sentences with no
  handle on it: the real prompt log has a message whose six marks arrived as six identical
  copies of `red circle at left`. Nothing in that names a mark, so the sentence next to it
  ("this one is wrong") points at one of six, and a reply cannot point back. Four rules now,
  pure and pinned by `annNote.test.mjs` because each one is a sentence somebody acts on:
  **marks are NUMBERED in the words and in the pixels from one list** (`visibleMarks` feeds
  both `markNote` and the canvas badges `drawBadges` paints, so the `#2` in the prompt and
  the 2 on the image cannot drift, and neither appears for a lone mark); **an exact twin
  collapses** (a double tap is one mark to whoever looks at it); **a colour is said only
  when it distinguishes** — six "red"s on six numbered marks is six tokens buying nothing,
  while a mixed set keeps its colours because there the colour IS the distinction; and
  **words are never clipped**, typed labels and read-back text alike. The uploaded pixel
  grid is appended separately (`withUploadSize`, called from `queueUpload` in `core/queue/uploads.ts` after
  `scaleForUpload` and from the annotator's inline path, which does not re-encode) — the
  percentages are percentages OF something, and stating the size at the wrong end of the
  shrink states a grid nobody receives. Absent rather than guessed when the final size is
  not a fact. `collagePanelNote` (in `@waterplane/shared`, beside the geometry) rides in the same
  clause: a combined image's panel numbers exist only as pixels, so the arrangement — how
  many, which way they run, whether those numbers are real — is finally SAID.
  **The highlighter is the tool that needed all of it.** A swipe along a line of text draws
  translucent ink MULTIPLIED into the picture (a filled rect hides the words it points at;
  white multiplies to nothing, so picking the tool moves white ink to yellow rather than
  drawing an invisible mark). The band POINTS; it is not read. Until 2026-10-18 the host read
  each band with one Gemini call (`POST /api/host/readtext`) so the note could quote the words;
  the owner did not want a paid call, nor the desktop, for a highlight, and the agent reads the
  picture itself. What is left is phone-only: a band's words can be TYPED onto it (`type its
  words` / `edit` / `drop`), shown before anything is sent, keyed by mark id, never by index
  (undo renumbers), and quoted in the note as `highlight over "…"`.
- **The archive** (`ArchiveSheet.tsx`): the route back to a session you closed. The whole feature exists because the × on a session row LOOKS destructive and is not — it ends the process, and the conversation stays on disk — but the app only ever showed you the last handful of them, so past that edge the two facts were indistinguishable from the phone. The toasts now say "archived" and name where the conversation went; this sheet is where it went once "Recently closed" has rolled over. Repo-scoped, because a conversation log lives under its directory, with a picker for the rest. Search is a SUBMIT, not a keystroke filter — matching a query costs the host a title read of every log in the directory, and a busy repo holds thousands — and the row count is stated as "N of M" so a query that hides things says so. A conversation that is already open as a live session renders as *open now* and offers a jump: resuming it a second time would put two `claude` processes in one conversation, which is how a turn gets lost, and its delete is disabled outright for the same reason. Deleting is per-row and armed by a second tap, because it is the only action in this app that actually loses a conversation. The entry point is the launcher header rather than the "Recently closed" section header — that section returns `null` when the shortlist is empty, which is exactly the moment the archive is the only way back.
- **The file browser** (`FilesSheet.tsx`): browsing the repo as a folder tree, and editing a file in the rare case that is quicker than asking an agent to. It is not a Gallery tab, and the reason is the cache: a gallery listing is keyed by COVERAGE precisely so one can be re-filtered into another (`shared/gallery.ts`), and a directory listing has no coverage — it is the folder you asked for or it is not, and its rows are ordered by name, not time. Bolting a tree onto the grid would mean bypassing the one piece of logic that makes the grid work offline. Its own caching is correspondingly boring: one IndexedDB record per repo + directory (store `tree`, newest 120), painted BEFORE the live listing lands and replaced when it does, and always labelled with its age — a stale listing presented as current is the same failure the gallery guards against, and a file deleted an hour ago still shows here. Opened files reuse the gallery's `artifacttext` store, keyed path + **mtime**, so a file read on wifi is readable in a tunnel. The recursive name search is the one thing with no offline half and says so: a cache of listings is not an index, and answering a whole-repo question from one folder's rows would be right by luck.
- `ImageSwiper.tsx` — full-screen viewer over a KNOWN list of images: tapping a thumb in the new-image strip (agent-produced screenshots) opens it there and swipe/arrow-keys step the batch, instead of close-and-reopen per file. Actions: `mark` (hands the current one to `ImageAnnotator`) and `ref path`. No wrap-around at the ends.
- `media.ts` — client half of the thumbnail scheme, plus **data saver**. `pickThumbWidth()` snaps a CSS size up to a host-allowed width (DPR-capped at 2 — a 3x phone does not need 3x bytes for a thumbnail) and `sized()` appends `thumb`/`v`. The full-screen viewers (`Gallery`, `ImageSwiper`) load a **screen-width** copy and offer an explicit "full res" tap that swaps in the original — reset on every open/swipe, so browsing a batch can't silently pull full-size bytes. Annotation and download always use the original. `dataSaver()` (Settings → Data usage, per device in localStorage) shrinks the requested widths and multiplies the reader view's poll interval by 4.
- **Thumbnail bytes on the device** (`thumbCache.ts` + `idb.ts` v8): the service-worker cache below covers the browser PWA and *nothing else* — `main.tsx` deliberately does not register a service worker inside the Android shell (the UI is loaded out of the APK, the daemon is a different origin), which is precisely where an offline grid is the entire point of the app existing. In the APK every thumbnail was therefore a live request, and an offline gallery was file names over grey boxes: the one screen whose job is "show me the picture" was the one screen with no pictures. So the page caches them too, in IndexedDB, which behaves identically in both. Same soundness rule as the worker's: the key is the **mtime-versioned** URL (`&thumb=<w>&v=<mtime>`), so a regenerated file at the same path is a different key and yesterday's screenshot can never appear under today's name. Two stores because eviction ranks by age and sums bytes — doing that over the blob store would mean reading 400 thumbnails out of the DB to decide which to drop: `thumbs` holds the blob, `thumbmeta` the `{savedAt, bytes}` record. Ceilings are entry count (400) AND total bytes (24 MB), plus a per-entry 512 KB refusal for the same reason the worker has one — `thumbs.ts` returns null (⇒ the ORIGINAL) whenever it has no converter, so a multi-MB file can come back from a thumbnail URL. Reads are **cache-first**: `useThumbSrc()` (in `thumbSrc.ts`, one implementation shared by the grid, the poster frame and the reader's inline thumbnails) resolves the stored blob before the `<img>` is pointed anywhere, so offline paints with no request that could only fail, and an online tile is never loaded twice (network, then swapped for the stored copy — two decodes and a visible flash). Writes ride the load that already happened (`onLoad` ⇒ `cacheThumb`, `cache: "force-cache"` against an `immutable` response, so it is a local read rather than a second trip over Tailscale). Lazy loading stays, which alone would remember only what happened to scroll past the viewport — so a live listing additionally warms its first `THUMB_WARM` (24) rows, i.e. a screenful, whether or not they were drawn. The warm is skipped when the rows came from the offline cache or the listing failed: two dozen requests at a tunnel already known to be down warm nothing.
- **Path-only pictures** (`fileMtime.ts` + the host's `?stat=1`): a thumbnail is only cacheable if its URL is versioned, and the gallery is the only screen that gets an mtime for free (its rows carry one). Everything else that shows the same file knows a PATH and nothing more — a file mentioned in a transcript (`fileRefs.ts`), the image a backlog item references, the viewer opened from either — so those asked for `?thumb=<w>` with no `v`, which no cache here may keep. `fileMtime.ts` is the missing half: a small path→mtime map, learned from every source that already knows one (a gallery/search listing that landed, live or cached; the receipt of an upload the host just wrote — the moment the phone can know the mtime of the screenshot it is about to name in a prompt), and otherwise from a one-off `GET …/artifact?path=…&stat=1`, at most once per path per page. With one in hand the reader builds the SAME URL the gallery builds, so the two share a single cache entry and a picture the grid warmed paints in the reader with no request at all. localStorage rather than IndexedDB on purpose: the value has to be readable SYNCHRONOUSLY inside the render that builds the `<img>` src, or the image loads un-versioned first and gets swapped a moment later (two decodes and a flash). Nothing here is a source of truth — a stale mtime costs one wasted request and the next listing corrects it, a missing one costs exactly the old un-versioned behaviour. `stat=1` is read-only and gated exactly like the byte path (same containment guard, same viewability list, no `.env`), pinned by `e2e-thumbs.mjs`.
- **Service-worker thumbnail cache** (`public/sw.js`): versioned thumbnail GETs (`thumb` + `v`, no `download`) are cache-first out of a SEPARATE `waterplane-thumbs-v1` cache, so a re-opened gallery costs zero bytes and an offline gallery still paints. **`v` decides HOW, not WHETHER**: an un-versioned thumb URL is served **network-first** out of the same cache — online the host always wins (a file replaced at the same path can never be answered from yesterday), and the stored copy answers only when the network could not answer at all. Before that split, un-versioned thumbnails were cached by nobody, which made them network-ONLY, which made every picture the reader and the backlog draw a broken image offline — intermittently, because the browser's own HTTP cache (`max-age=86400`) covered them until the entry aged out or was evicted. A 404 is still an answer and is passed through rather than papered over with a stale copy. Two things are load-bearing: the activate purge is `n !== SHELL && n !== THUMBS` (the old `n !== SHELL` would wipe every downloaded thumbnail on each deploy), and a response is only stored when it is a small (<512 KB) `image/*` — a null-thumb fallback serves the multi-MB ORIGINAL under a thumbnail URL, which is exactly the bytes the cache exists to avoid. `download=1` and everything else under `/api` still bypass the worker; `/ws` is never intercepted. `Gallery.tsx` and `ZoomableImage.tsx` render an `ImageOff` placeholder on a failed load (flag keyed by src, so it cannot loop) — a broken `<img>` on a dark stage was another black rectangle.
- the traffic reading (was `nettraffic.ts`) — **volume, the other half of what a link is doing.** The strip above answers *how good*; nothing answered *how much*, and the two are not substitutes: a 227 ms ping reads identically on an idle socket and on one saturated by a 20 MB APK download, and the second is why the tap after it felt dead. On a metered SIM it is also the only number anyone wants. So the right end of the same 22 px strip carries a down group and an up group — an arrow, the current rate, the running total — and `NetHealthSheet` repeats them with the caveats spelled out.
  **Rates appear only while bytes move; totals always stand.** A permanent "0 kB/s" is a number that cannot say *nothing is happening*, so anything under 1 kB/s draws no rate at all and the arrow goes dim — the absence IS the reading. The totals are the opposite kind of fact: they are what you go looking for, so they survive a reload (localStorage, debounced, flushed on `pagehide`). That matters more than it sounds — the `ws.ts` watchdog hard-reloads the page precisely when the link is at its worst, so an in-memory counter would zero itself at the moment its number was most interesting.
  **Instrumented by patching the transports, not by asking call sites.** Same argument as `hostUrl`, `settings` and `hints`: a helper everyone must remember to call is wrong within a month, and here the failure is invisible — an under-count looks exactly like a quiet link. `installLinkMeters()` runs in `main.tsx` **after** `installHostRouting()` (it delegates to whatever `fetch` it found, so ordering it second keeps the host rewrite) and wraps `fetch` + `XMLHttpRequest`; socket frames are counted in `ws.ts`, where every outbound frame now goes through one `wire()` helper and every inbound one is counted BEFORE it is parsed (a frame we cannot decode still crossed the tunnel).
  **What the browser fetches on our behalf needs Resource Timing.** Thumbnails are most of what this app actually downloads and not one of them is a `fetch` — the grid points an `<img>` at a versioned URL and the browser does the rest. A `PerformanceObserver({type:"resource", buffered:true})` picks those up, skipping `fetch`/`xmlhttprequest`/`beacon` entries so nothing is counted twice, and uses `transferSize` — which means a thumb served out of `thumbCache` costs zero, correctly. The catch: a cross-origin response reports zero bytes unless the server opts in, and in the Android shell EVERY image is cross-origin, so `host/origin.ts` now reflects a `timing-allow-origin` beside its CORS headers (the reflected origin, never `*` — the caller that already passed the gate, nobody else).
  **The numbers are stated, not implied**, because a data figure that is quietly wrong is worse than none: requests are counted from `content-length` (so gzip is already subtracted — real wire bytes; the host sets it on every response path and exposes it through CORS), page loads from what came off the network, socket frames from the JSON payload BEFORE permessage-deflate (so a chatty PTY is over-stated), and none of it includes headers, TLS, or the Background Fetch download path the service worker runs outside the page. The health sheet prints exactly that.
  Counting has to be free: a busy session is thousands of PTY frames a minute, so `noteTraffic()` is an integer add into one of ten half-second buckets, the rate is a sum over that ring, and subscribers hear about it once a second — from a ticker that only exists while something is drawing it. String frames are measured with `.length` rather than a `TextEncoder` (JSON and base64 are ASCII, so it is exact where it matters, and an allocation per frame is not worth being right about the occasional é).
### "No downloads start at all" — a row stranded in `downloading`

Two causes, one symptom, and only the second was still live.

**The first was the 403.** A Background Fetch is issued with no `Origin` and `Sec-Fetch-Site:
cross-site`, which the host's gate refused until `OPAQUE_READ_ROUTES` (2026-09-02); `pull.ts`'s own
comment records the consequence — *"a record that looked untouched, re-registered on every launch,
and the row said 'waiting to start' for ever"*. `bgBlocked` and `recoverBackgroundFetches` landed the
same day. Verified end-to-end against the live `tailscale serve` front door afterwards: the Background
Fetch shape returns 200, a `rangeFetch` resume returns 206 with `content-range`/`etag`/the CORS expose
headers, and the stat probe returns 200.

**The second is the state itself.** `state: "downloading"` is a claim about an ENGINE, and the engine
lives somewhere the record cannot see: in the page (`rangeFetch`, tracked by the in-memory `active`),
in the browser (Background Fetch), or in the native service (`nativeOwned`). Lose the carrier and the
row is stranded in the one state nothing ever picks up again — `pumpEligible` takes only `queued`
(**even under `force`**, so no tap reaches it), `watchdog()` returns early when there is no `active`
to watch, and `whyIdle()` inspected queued/paused/failed and so was silent about the single case
where the queue is genuinely stuck with a spinner on it. The row then reads *"waiting to start"* for
ever with nothing anywhere to act on.

`start()` already unstranded these at BOOT, which is why a restart cured it and why the bug reads as
intermittent. `strandedDownload()` asks the same question while the page is still running — so the
answer is "it fixes itself on the next heartbeat" rather than "restart the app" — and `whyIdle()`
answers it first, because it outranks every other reason: those are all about rows that WILL run.

The rule is pure and pinned (`downloadState.test.mjs`) because it is the direction of its errors that
matters, not its verdict: a carrier that outlives the page — the native service, or a Background Fetch
the browser is still carrying — must NEVER be called stranded, since re-queueing one starts a second
copy of a live transfer. So `bgLive` is the caller's answer from the registration and never a guess
here, and a `native` row is stranded only once the platform that would be carrying it is not even
present.

### `persist.ts`

- `persist.ts` — `navigator.storage.persist()` at boot. IndexedDB is BEST-EFFORT by default and the
  browser may drop the origin under storage pressure unasked — which for `uploads` (the only copy of
  a queued photo), `pulls` (a partial download) and `screenlog` (not on the wire, not on the host)
  means silent, unrecoverable loss on exactly the phone this app targets. A request, not a command:
  the answer is reported in `NetHealthSheet` so "install to home screen" is an actionable next step.

### `nativePull.ts` — the download that survives the app being backgrounded

`pull.ts`'s range engine is a complete, resumable downloader, and in the APK it made **zero
progress** the moment the user switched apps. The obvious suspect is Android's cached-app freezer,
which `ShellLinkService` already exists to defeat — and it is the wrong suspect. With that service
running, the process sits unfrozen indefinitely (`procState=4`, `oom_score_adj=200`,
`cgroup.freeze=0`), and the transfer still stops. **Chromium freezes the DOCUMENT on its own**: on an
API 34 emulator, 300 s after `visibilitychange`, three times out of three, to the second, with timers
running at a dead-on 1/s and no throttling at all up to that instant. A cliff, not a slope.

Everything holding a JS transfer together is inside that document — the pump's `setInterval`, the
retry timer, the headers and stall fuses, the `fetch` reader loop. So five minutes in a pocket left a
90 MB APK at whatever percent it had reached, with a spinner, until somebody looked at the screen.

**No amount of Capacitor configuration fixes that**, and the fix is not `DownloadManager` either: it
runs in `com.android.providers.downloads`, a different app, whose VPN routing, cleartext policy and
metered rules are not this app's. The daemon is reachable because *this* process is inside the
Tailscale tunnel; handing the URL to another process makes reachability an untestable property of a
component the user can also disable, and buys a status enum where these rows say what happened.

So the transfer moved into `ShellPullService`, and this module is how the page asks. What did *not*
move is every decision: what to fetch, in what order, what a row says, when to give up. Three rules
hold the split together.

**The list is the truth; `pullChanged` is a courtesy.** A frozen document runs no tasks, so an event
fired at a backgrounded page is dropped — which is exactly the period the engine exists to cover.
`nativeList()` is re-read on every wake and after every pump, and it answers with the service
*stopped*, straight out of `SharedPreferences`: stopped is its normal state, since it stops itself
when the queue drains.

**`nativeOwned` is what stops the pump handing a row over twice.** The service's `enqueue` is
idempotent, but it clears the backoff and the give-up count — that is what makes it right for a tap.
A pump that re-hands a backing-off row every heartbeat therefore forgives every attempt, and a dead
link retries for ever. So the flag lives on the record, `pumpEligible` refuses an owned row, and
**`force` does not waive it**: `retry()` clears the flag first, which is the entire difference
between a person deciding and a heartbeat firing. A row the service turns out not to hold is swept
back to `queued` by `syncNative`, because the service reports only what it *has* and nothing else
would ever notice.

**The bytes never cross the bridge.** A finished native download is a file in the app's own
directory: a preview is `Capacitor.convertFileSrc` (no bridge traffic, no network request), and the
save into Downloads is a file copy inside Java. `nativeSave.ts`'s base64 slicing stays for the bytes
that only IndexedDB has — a browser transfer, or one the range engine finished before this existed —
which is the whole reason it is worth not putting them there.

The Java half's own rules are in `packages/app/README.md`: the persisted backoff (a timer dies with
the process), the `dataSync`-not-`specialUse` type, and why the service stays alive while a retry is
counting down rather than posting it back into the document it was rescued from.

### `installPolicy.ts` + `nativeInstall.ts` — the APK that installs itself

> **Since the android-apps extension (2026-11-01):** the Apps screen, its install log and the readiness view live in `packages/extensions/android-apps` ([android-apps-architecture.md](../android-apps-architecture.md)); core keeps only the `appsDoor` and the download side. The extension owns the log over plugin methods (no core `install.*` messages, no core log store); the rules below carry over to it.

The transport already ended with a fresh build sitting on the phone minutes after the desktop
finished writing it: an agent builds an app, drops `app-debug.apk` into `.claude/outbox/`, the
repo's `*.apk` auto-pull rule fetches it in `ShellPullService` with the app in a pocket. What was
left was the part nobody automated — find the file in Downloads, tap it, tap through a file
manager, tap the system installer — **once per build, per app**, and there are five Android repos
on this desktop.

**What Android allows, because the whole design is that shape and no other.**

- **"Install unknown apps" is a special access.** `REQUEST_INSTALL_PACKAGES` in the manifest is half
  of it; the other half is a per-app switch in Settings that only the person can turn on.
  `canRequestPackageInstalls()` is asked before any verb is drawn, and the row offers the Settings
  screen rather than a button that would fail — the `Unavailable.tsx` rule, applied to a refusal
  that is the platform's.
- **The FIRST install of any package shows the system dialog.** There is no flag, no permission and
  no trick, and the row says so *in advance* (`autoInstallText`: *the first one asks once*) rather
  than promising a silence it cannot deliver.
- **An UPDATE can be silent** from API 31: `setRequireUserAction(USER_ACTION_NOT_REQUIRED)` with
  `UPDATE_PACKAGES_WITHOUT_USER_ACTION` declared and the target already installed — and from API 34
  the installer must hold *update ownership*, which `setRequestUpdateOwnership(true)` asks for on
  the one install that does show a dialog. So the shape of the feature is **one dialog per app,
  ever**: the first build asks, every build after it is quiet.
- **A refused silence is not a failure.** The platform answers `STATUS_PENDING_USER_ACTION` and
  hands back the same confirmation intent the loud path uses. Every reason for a refusal — a
  signing key from another desktop, an ownership the person took back, a policy this code has never
  heard of — arrives through that one door, so *asking* for silence can never cost an install.

**The list is packages, never file names.** Three different apps can all build
`app-debug.apk`; the file name cannot say which app a row is. `Installs.read` reads the package,
label and version out of the archive itself, at completion, and a file it cannot read leaves those
fields **empty rather than guessed** — such a row still offers the tap (the installer is what judges
a file) and promises nothing about future builds.

**The allow-list is synced (`waterplane.installAllow`) and mirrored into the shell.** Synced for
`waterplane.repoColors`' reason: *"this app is mine, put the new build on"* is a fact about the person, the
same on the second phone, and being asked it again there is the one question this feature exists to
stop asking. Mirrored into `SharedPreferences` because the install happens at the end of a download
that runs in a service **precisely so it does not need the page** — the document is frozen 300 s
after the app is backgrounded (`nativePull.ts`), so a bridge call at that moment would never be
answered. `syncInstallAllow()` at boot is what carries a list adopted from another device across.

**An automatic install is narrower than a tapped one** (`Installs.mayAutoInstall`): the access is
granted, the package is on the list, *and the package is already installed*. A first install
unattended would leave a notification asking for a tap nobody asked for — so the automatic path
covers exactly the case that can be quiet, and everything else waits for the row's own button.

**A file an extension handed over never installs itself** (`api.offerFile`, a download with `src`): no repo's rule built it, so
nobody decided about its next version. `InstallRow.tapOnly` leaves out the switch and ignores the list, on the Downloads row and on
the Apps card, and the shell checks the address again (`Installs.tapOnly`). The tap itself installs as for any other app.

**An app can say that every install of it shows Android's dialog**: `<meta-data android:name="dev.waterplane.install.ASK_EVERY_TIME"
android:value="true" />` in its `<application>`. The address of a file, its name, the list and the page's own `install` call are all the
desktop's to choose, so for an app that guards something from that desktop none of them may decide. `Installs.install`, the one door,
asks for no silence when the file **or the app as installed** carries the marker (`Installs.asksEveryTime`), and the automatic path
does not start. The installed one is what holds: a file without the marker is still an update of an app that has it. What takes it back
is a version without it that the person confirmed in the dialog, so whoever signs such an app should check that it is there. The page
gets it as `pkgAsks` and draws no switch. A shell older than this installs such an app like any other.

**Where a confirmation cannot be shown, it becomes a notification.** `ShellInstallReceiver` starts
the system installer straight away when the app is in front, and Android refuses a background
activity start otherwise — so the same intent rides on a notification instead, and the row reads
*waiting for you to confirm it on this phone*. Never *failed*: that distinction is the one this
module's test pins hardest, because a pending confirmation and a signature mismatch look identical
from a distance and call for opposite reactions.

**Nothing here installs anything on its own authority.** A browser is told nothing at all
(`installIntroText` answers null) — a phone reading the app over the tunnel has no installer to
offer, and a capability it cannot have is not worth a sentence.

> **Replaced on 2026-12-28** by one list and one page per app:
> [android-apps-architecture.md](../android-apps-architecture.md#0-the-screen-today-one-list-one-page-per-app-2026-12-28).
> The paragraph below is kept for its reasoning; `appRows`, `appStateText` and the row toggle in Downloads are gone.

**`AppsSheet.tsx` is the list, and it is its own screen.** The switch first shipped only on a
downloaded row in Downloads, which is two failures at once. A setting reachable only from the
transfer that happened to bring the file cannot be **surveyed** — the count was already on the
screen (*"2 apps install themselves"*) with nowhere to tap, which is exactly the rule this repo
states as *a count on a control is a filter*. And an app whose builds have since been deleted had no
row at all, which is precisely the app somebody wants to switch OFF. So `appRows` is the **union**
of the allow-list and the builds still on the phone: an allowed package with nothing downloaded is a
row (*installs itself when a build arrives*), a downloaded build nobody has decided about is a row
(*new builds wait for a tap*), several builds of one package are ONE row and it is the **newest**,
and a row that cannot be acted on — not an app, still downloading, bytes evicted, package unreadable
— is not a row. Allowed first, then by name. The sheet keeps **no state of its own**: the list is
the synced key and the builds are `pull.ts`'s records, so it paints with no host at all — which is
why it is in `PERSISTED_OVERLAYS`. **The row toggle in Downloads stays**, deliberately: deciding in
the moment about the build in front of you is a different act from surveying, and both write one
store. Its entry point is the nav menu and it is drawn **only in the shell** — an entry that opens a
screen saying *not here* is worse than no entry. `appStateText` and `installStatusText` are one
implementation (`stateText`), because a download row and an app row wording the same outcome two
ways is how *waiting for you to confirm* would turn into *failed* on one of the two screens.

### `SweepSheet.tsx` — clearing out a transport directory

Nothing in this app has ever deleted anything from `.claude/outbox/` or `.claude/inbox/`. Measured
across fourteen repos on this desktop: **6.8 GB** in transport directories — 4.0 GB of it in ONE
repo's outbox across 31 files, 2.4 GB in a second, and a 523-file inbox in a third. The gallery's
per-file delete has existed the whole time and is simply the wrong instrument at that size; 523 rows
is not a list anybody taps through.

The sheet is the bulk answer, and it is built out of four rules this repo already had:

- **Nothing applies itself.** It plans, says what the plan is, and a person taps twice. There is no
  timer, no age at which something goes on its own, and deliberately **no "clean up automatically"
  switch** — these are the directories holding the only copy of things nobody committed. That is a
  refusal to add a feature, not an omission.
- **A count on a control is a FILTER.** The chip reading "27 · 3.9 GB" opens exactly those 27 rows,
  because the number and the cut are one function (`shared/sweep.ts`'s `planSweep`/`sweepCounts`,
  over the same `olderThan` predicate). The filtered view carries the standard `.filter-bar`:
  `n of N`, bytes of bytes, the age in words, and a clear button.
- **A count is not the decision; bytes are.** Every tally here is `{count, bytes}` and never a bare
  number. In the measured case the cut was 27 of 31 files — which reads as "most of it" — and 97% of
  the directory's size, which is the fact somebody is actually acting on. `sweepKeepText` then says
  what STAYS, because a destructive control that only describes what it destroys leaves the reader
  to derive the half they care about.
- **The list is the contract, never the age.** The phone sends the exact `relPath`s that were on
  screen; the host re-derives nothing (`files.ts sweepTransport`). A set re-cut on the desktop is a
  set nobody approved, and the window between the preview and the tap is a window in which agents in
  that repo are still writing.

Three more decisions worth the words:

- **The two directions are separate scopes and there is no "both".** The outbox is what an agent
  WROTE — re-derivable by running the thing again. The inbox is what a phone UPLOADED and may be the
  only copy of a photo. One tap that destroys both kinds is not a convenience.
- **The age ladder NESTS** (`older than a week` ⊇ `older than 30 days` ⊇ …), so the chips descend and
  read as "how aggressive do I want to be". Disjoint bins ("between 30 and 90 days") answer a
  question nobody has when the goal is reclaiming space. An empty bucket is still DRAWN: "nothing
  here is older than a year" is an answer, and a missing chip is not.
- **`now` is frozen for the life of one plan.** A ticking clock would move a row across the cut
  between the tap that selected it and the tap that confirmed it, and the number on screen must
  describe the list on screen for as long as it is on screen.

The delete goes through `ConfirmButton` (never `window.confirm`), and when a cut selects nothing the
button is not drawn dimmed — the refusal is a sentence (`Unavailable.tsx`). Afterwards the sheet
RE-READS rather than filtering rows out locally: what the directory holds now is the host's fact, and
a hand-edited list would disagree with it the moment anything failed. The result sentence keeps
"already gone" apart from "could not be removed" — the first is the sweep succeeding by another route
(an agent cleaned up first), the second is bytes still on disk under a message that says done, and
folding them together teaches the reader to distrust a clean run.

Entry point is the gallery's own toolbar, drawn only on the `inbox`/`outbox` tabs of a single repo —
the two directories the host's delete guard permits — and it hands over the tab you were looking at.

### `storagePlan.ts` + `storageAudit.ts` + `StorageSheet.tsx` — the same question about the phone

`SweepSheet` above answers "what is the desktop holding?". Nothing answered it about the device.
Connection health printed one stat — `used 340 MB` — on the one screen somebody had already opened
because they were looking for something to act on, which is the same defect the `notDelivered`
counter had two sections up: a number nobody can act on reads as a report on a problem being
handled. 340 MB tells you the app is heavy. It does not tell you that 21 MB of it is a thumbnail
cache that refills in a second, or that 3 MB of it is the only copy of a photo nobody has sent.

**This is not a second eviction policy, and it must never become one.** Every cache in this app
already has a bound: `thumbCache.ts` 24 MB / 400 entries, `offlineCache.ts` 12 transcripts and 60
tool turns, `pull.ts` 200 records and a seven-day blob eviction, `attachments.ts` 12 orphans,
`dictateQueue.ts` its own hold cap. What no bound can give you is the space back *now*, before it
would have — and a reading of where it went at all. So: measure, rank, say what each row costs, act
on a tap. No timer, no threshold, nothing on open.

**Two kinds, and never one button.** A `cache` row costs a re-fetch. A `keep` row is content: the
scrollback the TUI never put on the wire (the desktop cannot re-send it), recordings the desktop has
not transcribed, photos from sends that *died*. `sweep.ts` refuses an outbox+inbox "both" for this
reason and one tap over both kinds here would be the same mistake with more surface — so `groupUses`
returns two groups and **there is no function in `storagePlan.ts` that returns their union.** The
type of `clearGroupText` takes `UseGroup & { kind: "cache" }`, which is the structural half of the
promise; the prose half is that *Clear all caches* is built from the rows on screen, skipping any
row carrying a `cant`.

**Unknown is not zero, and the browser's own figure is not a fact.** `StoreUse.bytes` is nullable: a
store IndexedDB refused to open is an unmeasured row, it sorts last, and it turns its group's total
to `null` rather than being folded in as a zero — a total that silently omits an unknown is a wrong
number on the one screen whose whole job is bytes. And `navigator.storage.estimate()` is an
approximation that can read BELOW what was just measured, so `unnamedBytes` answers `null` rather
than a negative and `totalText` has a third branch: with more measured than reported, the two
readings are said apart instead of printing "500 B of it is named below" about a reported 100 B, a
sentence that cannot be true. Downloads count toward the named total only for the bytes the browser
is actually holding — a native download is a FILE, outside `estimate()` entirely, and adding it
would manufacture an unaccounted gap out of bytes that were never in the figure. `nativeNoteText`
says those out loud instead, because otherwise the total under-reports by the largest thing on the
phone.

**It reaches into no store it does not own.** This is the part that would pass review and be wrong.
Four of these have state in memory as well as on disk, and clearing only the disk half is a lie with
a delay:

- `thumbCache.ts`' `queued` Set is what stops the warmer re-fetching a picture it has stored. Clear
  the stores and leave it, and the cache is empty *and refuses to refill for the life of the tab* —
  the grid goes back to fetching every thumbnail over Tailscale on every paint, the opposite of what
  the tap was for.
- `screenlog.ts`' `logs` is what the reader draws from, and `dirty` is what the next save beat
  writes — so the megabytes come back, and in the meantime a person is shown scrollback they have
  just been told is gone.
- `dictateQueue.ts` keeps its INDEX in localStorage and its audio in IndexedDB, and its whole
  contract is that an index entry has bytes behind it. Clearing one side leaves the pump chasing ids
  whose audio is gone.
- `offlineCache.ts`' per-session prefetch throttle would report the transcript cache warm while it
  is empty.

So each owner exports its own `forget…` and `storageAudit.ts` calls it. `forgetDictations` also
leaves the clip on the wire alone and reports how many it did not take — deleting the audio of a
transcription that is mid-flight is a loss of words, not a saving.

`uploads` is one store holding two different things, which is why `idbMeasure` takes an `include`
predicate and `idbClearWhere` takes the same one: a `keep:`-prefixed orphan is a photo from a dead
send and is droppable with a second tap, while a photo keyed by a live ackId belongs to a message
still in the queue. That row has a **`cant`** — a sentence, never a dimmed button — pointing at the
queue screen, because the only place that decision can honestly be made is the one with the message's
words on it. `clearRow` refuses it too, so a second caller cannot route around the sentence.

Downloads are read off `pull.ts`' records rather than by measuring the store, because the record is
where "was this saved out?" lives, and that fact splits a free drop from a lossy one — and because
the native engine's bytes are not in IndexedDB at all. Dropping them is `pulls.dropBytes(ids)`:
**ids, never a rule** (`sweep.ts`' plan-is-the-contract, applied on the phone), idempotent, skipping
anything still transferring, and sharing `dropOne` with the automatic seven-day eviction so the
by-hand path cannot forget the native file the timed one remembers. The record survives, flagged
`evicted`, so every row is one tap from being here again — and the unsaved half says the one way that
is not free: the desktop prunes old builds (`artifacts.ts` keeps 3 of each), so "fetch it again" is a
promise about the build, not about the file.

Entry points are Settings → Tools → *storage*, and the `used` stat in connection health, which is now
a door: a count on a control is a filter, and this one opens exactly the itemisation of the bytes it
names.

**And then the same question about the desktop.** Two further sections, both reads over HTTP
(`shared/deskstorage.ts` holds their shapes and every sentence, because the host CLASSIFIES and the
phone DRAWS — a second table of what a kind means on this side would word "this is a ledger you
cannot delete" differently the first time a store changed hands, and that sentence is the only thing
between a person and a delete with no undo).

The repo survey is ranked rows, each with **two tap targets and no combined figure** — a merged
number could not say which scope it would open, and the two scopes are the one thing `sweep.ts`
refuses to treat as one. Tapping one opens that repo's `SweepSheet` on that scope, and the × comes
back HERE rather than to the gallery, which is what `sweepFor.back` in `features/images/store.ts` exists for: the
sheet now has two doors and a close that always returned to the gallery would strand whoever came
through the other one. The gallery's *all repos* scope — the one place its own `clear out…` is
deliberately not drawn, since no single directory is selected — gets a door to this survey, because
that is exactly the scope somebody is on when the question is which repo is fat.

The desktop-store section draws `HostStoreRow`s with the same row component as the phone's own, and
almost all of them carry a `cant`. That is the reading, not a limitation of it: each of those
sentences names the bound its store already has, which is what identifies the one that has none.

### The second sweep ladder — superseded builds

`SweepSheet`'s age chips are the right question for a transport directory in general and the wrong
one for what fills it. Measured: 33 of one repo's 38 outbox files are APKs across 13 build
families, and another holds a single family of 72. "Older than 30 days" selects those and selects them
blindly — some of what it takes is the newest copy of a variant nothing has rebuilt since.

So there is a second chip row over `shared/sweepfamilies.ts`, which is `pruneVictims` called with
every row as "produced" and nothing protected: the by-hand version of the prune `artifacts.ts` runs
after a build. It is the THIRD reader of `familyKey` (the phone's download de-duplication and the
desktop's automatic prune are the other two), and it is the same function for the reason those two
already share it — three answers to "is this an older build of the same thing" is three chances to
disagree.

Three things about it are deliberate. It is **outbox only**: an inbox holds photos whose names are
all-variable, so `familyKey` falls back to the exact path, nothing supersedes anything, and a control
that can only ever select nothing is worse than no control. It is **mutually exclusive with the age
chips** — `pickAge` and `pickKeep` each clear the other — because two predicates feeding one number
is two copies of the edge, which is what "a count on a control is a filter" forbids; the filter bar
and the confirm both name whichever ladder is live. And the **family count is said beside the file
count**, because "14 of 38" could be one family of 38 or nineteen families of two and those are
completely different decisions.

One thing it deliberately is NOT: a policy control. Prune is already on by default for every repo
(`DEFAULT_ARTIFACT_POLICY`), so a switch would change nothing; what those 33 APKs actually came from
is builds run inside a session, which never pass `builds.ts`' prune at all. The honest lever for that
is guidance, not a control — the scaffold's `CLAUDE.md` now says not to hand-copy a build into the
outbox, beside the `ARTIFACT_RULES` the build-setup prompt already carried — and the visible lever is
the chip's own count, which is on screen every time the sheet opens.

### `Gallery.tsx`

- `Gallery.tsx` — the file grid is four filters over an HTTP listing, so a dead tunnel used to mean
  eight skeleton tiles for ever. Every listing is cached per tab + coverage and re-filtered locally
  (`@waterplane/shared`'s `coversQuery`/`filterGalleryRows`: a 4h listing may never answer "all time", an
  images one may never answer "docs", and the window cuts on **mtime** with `kind=image` including
  video — the host's own rule). Cached rows are seeded before the live listing lands and always say
  how old they are. Opened text/markdown is kept per path+**mtime**, a finished auto-download is
  rendered from the bytes already on the phone (no host, and full-res for free). **Thumbnail bytes
  are cached by the PAGE** (`thumbCache.ts`, IDB stores `thumbs`+`thumbmeta`, keyed by the
  mtime-versioned thumb URL) — the service worker's `waterplane-thumbs-v1` does the same job but is never
  registered in the APK, where an offline grid is the whole point. In the worker `v` decides HOW, not
  WHETHER: versioned ⇒ cache-first, un-versioned ⇒ **network-first with the stored copy as the
  offline fallback** (cached by nobody meant network-ONLY, i.e. every path-only picture broken with
  the link down). Cache-first, so the `<img>` is
  pointed at one source and offline paints with no request at all; a LIVE listing also warms the
  first `THUMB_WARM` rows, since lazy loading otherwise remembers only what scrolled past.
  `packages/shared/test/gallery.test.mjs`.

  **An un-versioned document is cacheable by nobody** — `fileMtime.ts`'s rule, written for thumbnail
  URLs and true of the document pane for the same reason. The text cache is keyed on
  `(repo, relPath, mtime)` precisely so a regenerated report at one path is a different document;
  but `open.mtime` is **0** whenever the viewer was seeded from a payload carrying no version, which
  is every `galleryCtxForFile` caller that knows only a path — a notification about an artifact,
  `AssessSheet`'s *read the plan*. With mtime 0 every rewrite of that path collapses onto ONE key,
  and the viewer paints the cached hit first and writes the live text back under it. `.waterplane/plan.md`
  is rewritten at the same path by every assessment run, so the failure was concrete: run A's plan,
  read once and cached at key 0; run B finishes with a different proposal; the tap on *read the plan*
  with the tunnel down paints **run A's plan under run B's verdicts**, labelled only *saved copy from
  &lt;date&gt;* — and online, a flash of A before B arrives. One run's evidence under another run's
  conclusions is `settle.ts`'s `spendTurn` problem on a screen a person approves with one tap. So an
  un-versioned open skips BOTH halves, read and write (`versioned` in the doc effect): fresh bytes or
  nothing, never somebody else's copy of the same path. It is the general fix rather than a special
  case for the plan — any future caller that opens a path without a version gets the same treatment
  without knowing about it — and it costs only an offline copy that was never safe to keep. Every
  gallery row carries the listing's mtime, so the ordinary open caches exactly as it always did. The
  other half is upstream: `AssessSheet`'s `onOpenPlan` now passes `run.planMtime`, so the plan IS
  versioned and IS cached, by the run whose verdicts are behind it.

  **A viewer opened straight at a file has no listing behind it, and its × knows that.** The
  `openFile` route — a notification, *read the plan* — seeds the viewer and leaves the outbox grid
  rendering underneath as scenery the reader never asked for; closing the document dropped them into
  it, so the way back to the sheet they were reading was a second tap through an unrelated listing.
  `directRef` starts true for an `openFile` open and the × then closes the GALLERY, honouring
  `returnTo` through the caller's `onClose`. It is cleared by `showFile`, the one writer of `open` —
  swiping to the next image, following a markdown link, deleting an inbox file — because from that
  moment there is a listing behind the viewer and the reader has been shown it; the ordinary
  browse-then-open path is untouched, where × still means *back to the pictures*. A ref and not
  state: nothing renders differently for it.

  **The chrome read as generated, and each piece of that had a rule it broke** (2026-10-12, from
  the owner's screenshot of a 31-file outbox). The count was said three times — `outbox · 31` in
  the head, `new 31` on a chip, *showing the 31 added since you last looked · 31 here* — and a
  worded `new` pill sat on all 31 tiles under a filter that already meant "new". Two rows of fat
  chips lit three solid fills at once, and both rows held a chip spelled *all* (kind and time),
  two answers under one word. Now: WHERE is the app's `.segmented` control (`GalleryFilters.tsx`,
  the one the Apps, Downloads and Search sheets use), one tab lit; WHAT is a row of slim toggles
  where none lit means everything and a lit one carries a × — the kit's `toggleChip` rule, so the
  *all* chips are gone rather than renamed. The badge's cut is the kit's `FilterBar`
  (`galleryCuts.ts`), which names the rows actually listed only when they differ from the badge's
  number and never while the listing is on the wire. `new` is a dot, and inside the badge's cut no
  mark at all. The count is said once, in the head; the build stamp is that count's long-press
  text, because Settings › app version is where the APK says which bundle it runs. A document tile
  is a file-type glyph (`DocIcon.tsx`), not its extension in monospace across the picture. An empty
  grid under a time cut says *Nothing from the last 4 hours.* with the way out — it used to say
  the outbox was empty, a false statement about a full outbox. And app-wide: `.key` began as the
  terminal key bar's class and became every button, so every button was monospace; monospace says
  *this is a key or a command*, so only `.keys .key` keeps it.

### `docKind.ts` — one click on a notification about a file

The feed listed an outbox drop as **tap to download**, and that is all the row did. On a phone a
download of a six-kilobyte markdown report is three steps and a detour: a transfer, the
notification shade, and whichever app Android decides renders `.md` — to read text this app was
already able to paint, in a viewer that was already built (`Gallery.tsx`'s document pane, cached
per path+mtime and readable with the link down).

So a tap on a notification whose file the viewer can render OPENS it, and the download becomes its
own 36 px target beside it. Two verbs, because they are two different wants: read it now, keep it
on the phone. Everything the viewer cannot paint — an `.apk`, a `.zip` — is the download it always
was, since a viewer whose only answer is "nothing here can render this" is worse than the transfer.

The predicate had to leave `Gallery.tsx` to make that possible: the feed decides before any viewer
exists, and a second copy of "is this markdown?" is exactly how a row and the screen it opens come
to disagree about the same file. `docKind.ts` is that one table (`isText`, `isPdf`, `isImageKind`,
`isAudio` → `viewerHandles`), pure and node-tested (`docKind.test.mjs`), and the gallery imports it
rather than keeping its own.

Three paths reach the viewer, and all three go through `galleryCtxForFile()`: the in-app row, a
push tapped while the app is open (the SW's `download-file` message), and a COLD tap, where the
target rides in on the hash and seeds `overlay`/`galleryCtx` at boot — so no listing has to have
landed for the document to paint. The viewer renders from the notification's own payload
(`Gallery`'s `openFile`), which is the point on a tunnel that is not answering. Closing returns to
the feed rather than the launcher (`returnTo`), because an alert is rarely the only one waiting.

The host words the alert to match what the tap does (`files.ts` `readsInline` → "tap to read" or
"tap to download"). Nothing enforces that its list and `docKind.ts` agree — widen them together.

#### HTML is a page, not a wall of tags

`.html` was on the `isText` list, so the viewer painted a deck as its own source: `<link
rel="preconnect">`, a hundred lines of `:root` custom properties, and no way to see the thing. The
file was WRITTEN to be looked at.

So `isHtml` joins `isMarkdown` under one predicate, `isRich`: the two kinds this viewer shows
FORMATTED first and as source on request, sharing the toolbar's one `rendered ⇄ source` button.
One predicate rather than two spellings, because the toolbar, the render branch and the "saved
copy" line under the path all ask the same question, and a second copy is how one of them starts
lying.

Three things the rendered branch does deliberately:

- **It is a frame over the FILE, never over `doc.text`.** The fetched text is cut at `PREVIEW_MAX`
  for the source view; half a document does not render as half a page, it renders as a broken one.
- **It sits AHEAD of the text gates.** A rendered page needs no fetched text, so a doc read that
  failed or is still in flight must not stand between you and the picture — and the two notes that
  bar carries ("first 32 KB", "saved copy from …") are claims about that text, so they are hidden
  while the frame is what you are looking at.
- **`sandbox="allow-scripts"`, with no `allow-same-origin`.** An artifact is a file the agent wrote;
  rendering it is running it. The opaque origin means its scripts work (a deck with a script still
  behaves) while its requests carry `Origin: null`, which `host/src/origin.ts` refuses by name — an
  artifact cannot call the API that produced it. `referrerPolicy="no-referrer"` keeps the repo path
  out of anything it loads. Adding `allow-same-origin` back would hand a generated page the whole
  daemon; it is the one attribute here that must not be relaxed.

The frame is `fileSrc`, so a copy already pulled to this phone paints with the host down, like
every other media kind in this viewer.

### `ArchiveSheet.tsx`

- `ArchiveSheet.tsx` — **the route back to a session you closed.** The × on a session row is an
  ARCHIVE, not a delete, and the toasts now say so. It sends **`session.remove`, never
  `session.kill`** (`closeSession`, and the `closecheck` answer that fires it): kill ends the PTY but
  leaves the row listed as `exited`, so the tap looked like it did nothing — and that leftover row is
  what `conversationOpen()` reads as "this conversation is already open", which SUPPRESSED its
  "Recently closed" entry, hiding the route back in the same gesture. `remove` kills a live session
  first, so both states take one verb. `session.remove` is answered with the session list even for an
  UNKNOWN id: the client asking is holding a row for it (a snapshot painted offline, a list from
  before a restart) and silence leaves that row on screen for good. `e2e-archive.mjs`; this is where the conversations live once
  "Recently closed" has rolled over. Repo-scoped (a log lives under its directory), titled by first
  prompt, paged, and search is a SUBMIT rather than a keystroke filter — matching a query costs the
  host a title read of every log in the directory. A conversation that is already open shows as
  *open now* and offers a jump, never a second `--resume` of the same chat. Its entry point is the
  launcher header, deliberately NOT the "Recently closed" section header: that section disappears
  when the shortlist empties, which is exactly when the archive is the only way back.

### `FilesSheet.tsx`

- `filesDir.ts` — the folder the browser was last in, per repo, so Files reopens there rather than at the root (asked 2026-11-07). A host key, because repo ids are that desktop's; never synced, because two phones are in two places. A file named from another screen neither reads nor moves it: that is the other screen's errand. A remembered folder deleted since is not special-cased: the sheet's error note says it could not be read and the crumbs lead out, so Back still walks up one folder at a time.

- `FilesSheet.tsx` — the repo browser, and the rare edit. Deliberately NOT a Gallery tab: a gallery
  listing is keyed by COVERAGE so one can be re-filtered into another (`shared/gallery.ts`), and a
  directory listing has no coverage — it is the folder you asked for or it is not. Listings and
  opened files are cached and SAY how old they are; **saving is never queued**, because a write
  composed now and replayed in an hour carries a base the file left behind long ago, so the save
  button is disabled with that reason when the socket is down. A `stale` refusal keeps the typed
  text and offers a reload — it never re-sends with a fresh base, which is the one move that would
  overwrite whatever the agent just wrote.

### `backendCaps.ts` — what this backend cannot do, said in words

The phone can drive more than one binary now (`host/src/backends/`), and the second one can do
less: opencode prints no context gauge, has no account quota, keeps no per-repo conversation log,
and draws a permission prompt whose armed option is a BACKGROUND COLOUR — which `render.ts`
discards, so a text reader can see the options and cannot see which one is selected. Every one of
those is a capability the host declares as absent on `BackendInfo`.

Absent is not zero, and it is not a greyed control. `capReason`/`reasonText` turn a missing
capability into the sentence that replaces the control — `ContextSheet`'s `unmeasured` says
*nothing here is measured* rather than drawing 0%, and it does no host read at all; `SlashSheet`'s
`unsupported` does the same. That is the no-grey rule (`Unavailable.tsx`) applied to a whole class
of controls at once instead of one button at a time, and it is why the sentences live in a pure
slice a test can read rather than inline in eight components.

**The gate is the important part.** `backends` arrives as a hello message, and a phone that never
receives it is talking to an OLD host: then the picker does not render AT ALL, every capability
answers `true`, and the claude tables are the catalogue — so the UI is pixel-identical to the day
before this existed. The gate is enforced twice on purpose: once at render, and once on the wire in
`launchFor()`, which strips a stored `launch.backend` (and any `effort`/`permissionMode` the chosen
backend never declared) off EVERY `session.create`. Without the second one, a queued op written by
a new phone could reach a host that ignores the field and spawn `claude` with another binary's
model string.

"EVERY `session.create`" was, for a while, a claim rather than a fact: two of the five create sites —
the worktree start-point row and `startSessionWithPrompt`, which is the *primary offline entry
point* — sent the raw persisted `launch`, and `launch` is synced, so the bad pair arrives from
another desktop rather than being chosen on this phone. It is now structural instead of stated.
`core/launch/useLaunch.ts`'s **`createOp()` is the only place a `session.create` is built**: it applies `wireLaunch`
itself and owns `cols`/`rows`, so a sixth site inherits the gate by having nowhere else to get an op
from, and `createOp.test.mjs` reads the source and fails `test:unit` if one is written by hand
anyway. A comment could not do that job — the two sites that bypassed the rule sat directly under
three comments asserting it. `fanout.run` carries the same `launch` and is gated the same way; it is
N spawns, so an ungated one is the wrong binary N times.

**A list that exists and does not name the id is not the same case, and is NOT stripped.** That is a
described host lacking this backend — a launch synced from a desktop with more of them, a rollback
to a claude-only build, a queued create replayed across either. Deleting the field there does not
degrade to absent, it degrades to a *different binary*: a silent `claude` spawn against an account
the user deliberately routed away from. So it goes on the wire and `resolveBackend()` refuses it in
words, naming the id and the ids this host does have; `op.ack` lands that sentence on the queue row
before anything is spawned. Refusing client-side instead would be a second copy of that rule judging
an offline create against a list from a host the phone may not be talking to when the queue drains.

The list is also scoped to the connection: `backends` resets to `null` on every `welcome` (not on a
disconnect — an outage is not a downgrade, and blanking the picker under a thumb already on it is a
worse lie than a stale one). A capable host sends the frame in the same batch as the hello, so the
picker is absent for at most one paint, and the list always means "what THIS host agreed to honour".

The claude fallback tables (`CLAUDE_MODEL_ALIASES`/`_IDS`/`_EFFORTS`/`_PERM_MODES`) moved here out
of `App.tsx`. A backend whose catalogue comes back EMPTY gets a free-text field, never a guessed
list — an empty catalogue means "the host could not ask", and inventing model names there would be
the wrong-number failure this repo keeps refusing to make.

**Superseded: the app carries NO catalogue any more.** claude's list used to live here (the host
answered empty on purpose) and `modelChoices` fell back to it. That was two tables; it is now one, on
the host (`packages/host/src/backends/claudemodels.ts`, overridable by `models.json`, see host.md), and
`modelChoices` only reads `BackendInfo.models`. Before the first `backends` frame, or on a host too
old to send one, claude too gets the typed field plus a sentence (`freeTextNote`), never a list
invented here. Demo mode's fake host sends a small fixture catalogue in its `backends` frame.

Two smaller things were wrong with those tables in the same place. The ids had drifted — the list
was missing the model the app itself was running on while still offering a `[1m]` variant the
installed binary does not name — so they are now **read off that binary's own strings** (the one-liner that
re-derives them lives in `claudemodels.ts`, whose shape `claudemodels.test.mjs` pins). And the
control offered `aliases || ids`, never both: since claude's aliases are never empty, its version
list was unreachable by construction. `ModelField.tsx` is that control now — one drop-down with
*Aliases* and *Versions* as two groups, the typed field kept for a genuinely empty catalogue, and
**a stored id the catalogue does not name shown as ITSELF**. That last one is the readout rule, not
a nicety: a `<select>` whose value matches no option renders as the first one, so a model typed on
another device would have read back as "default" — the control stating something about the launch
that is not true.

## Moved out of skill `web-files` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

### annKnobs.ts — provenance

an arrow/line wears a knob per END instead of size + turn (owner, 2026-10-15)

### installPolicy.ts — why it exists

The transport already
  put a fresh build on the phone; what was left was four taps per build, per app. **One dialog per
  app, EVER**

### installPolicy.ts — the platform mechanics

 — API 31's `USER_ACTION_NOT_REQUIRED` + `UPDATE_PACKAGES_WITHOUT_USER_ACTION`, plus API 34's update
  OWNERSHIP, which is requested on the loud install that buys it. **A refused silence is not a
  failure** — it returns `STATUS_PENDING_USER_ACTION` carrying the same confirm intent, so asking can
  never cost an install; a confirmation that cannot be raised from the background becomes a
  NOTIFICATION and the row reads *waiting for you to confirm*, never *failed*.

### storagePlan.ts — the dead stat

`SweepSheet` for the desktop's transport dirs; this is the same question
  about the device, where `used 340 MB` was a dead stat on a screen somebody had opened looking for
  something to act on. **Two kinds

### SweepSheet.tsx — the measurement behind it

the
  bulk answer to 6.8 GB of transport files across fourteen repos. **Nothing

### SweepSheet.tsx — bytes beside counts

 — 27 of 31 files reads as "most", and was 97% of the size

### sweepfamilies.ts — the measurement

33 of
  one repo's 38 outbox files are APKs across 13 families; another holds ONE family of 72. `keep the
  newest N of each`

### `pasteImages.ts` — which pasted files are a picture someone meant to send

Ctrl+V of a screenshot on a desktop takes the picker's route (`routeFiles`): one image to the annotator, several to the combine-or-not question. Text wins: Office and many editors put a rendered PNG of the selection on the clipboard beside its text, so any non-blank `text/plain` leaves the paste to the textarea (`pastedFiles` drops the pictures, never other files). The ONE paste handler is `useFileDrop.ts`'s document listener: `ComposeBar.tsx` had a second, which routed a picture the listener then took again, and skipped the annotator-busy question so a paste into the box beside the annotator replaced the picture being marked (2026-10-19). A paste of the picture already held is a repeat: toasted, never offered as an Append.

### `GalleryViewer.tsx` and `useGalleryOpen.ts` — the gallery's viewer half

`gallery/useGalleryOpen.ts` holds the viewer's open file and its one writer (`showFile`), plus `directRef` (a viewer opened straight at a file closes the gallery on close and honours `returnTo`). `gallery/GalleryViewer.tsx` draws it; the rendered HTML branch frames the FILE in an `<iframe sandbox="allow-scripts">` with no `allow-same-origin`.

Second trim pass (2026-10-17, review): sentences with a measured number or an incident story and no imperative, moved verbatim.

- (an arc that moves the instant the finger lifts is worse than one that overhangs)
- : clamping the origin alone kept the width, so a crop dragged in from off the left GREW as it went
- (a box-like gains `Mark.angle`; a turned blur pixelates the box AROUND it, clipped), sized in screen px, working off the total delta from `base` and settling through `settleMove`
- (Office puts a PNG beside the cells)
- three repos here all build `app-debug.apk`;
- , and the count said *2 apps install themselves* with nowhere to tap
- (the thumb warmer's `queued` then refuses to refill what it just emptied, `screenlog`'s `logs` re-saves on the next beat, the dictation INDEX names blobs that are gone, the transcript prefetch thinks it is warm)
- A repo's outbox can be mostly APK families.
- (inbox photos are all-variable names ⇒ every file its own family ⇒ a control that can only select nothing)
- ("14 of 38" could be one family or nineteen)
- Not a policy control: prune is already on by default, so the recurrence lever is the scaffold `CLAUDE.md` line, not a switch.
- Warm push, cold push and the row all take the same path; closing returns to the feed.
- (a 4h listing may never answer "all time")
- the text cache is keyed on `(repo, relPath, mtime)` and a seed with no mtime is 0, so every rewrite of one path files under one key —
- (those return early when the page is not visible, which is exactly this case)
- Replaces a hidden `<a download>` that did **nothing at all in the APK**.
- — small text survives the mark and not the upload shrink, which is the whole reason
- : a browser tab and the APK on one phone each have their own, so both fetched every build
- ; an `.html` deck was written to be looked at, not read as tags
- , because a thumb starting a box on the edge of a phone-sized image taps the edge instead of dragging from it
- (a finger cannot land on them anyway)
- `ImageAnnotator.tsx` is a 40-line composer.
- — a WebView drops a `blob:` anchor download SILENTLY
- (API 31 `USER_ACTION_NOT_REQUIRED`, API 34 update OWNERSHIP requested on the loud install)
- , and `failureText` turns Play Protect's `VERIFICATION_FAILURE` and an abandoned session into sentences
- — that verb lives on the queue screen with the words in front of you
- : the service still runs and the queue still drains, there is simply nowhere for alerts to appear
- `27 · 3.9 GB` opens exactly those 27;
- Lifted out of `Gallery.tsx` because the notification feed decides before any viewer exists — a notification
- Decodes ONCE; paranoid encode (size ladder, `toDataURL` fallback, canvases zeroed).
- It is attached in `main.tsx` (`startInstallLog`); there is no `App.tsx` branch.
- **Chromium freezes the DOCUMENT on its own, 300 s after `visibilitychange`**, so
- A browser is told NOTHING (`installIntroText` → null);

## Offline reads, offline writes, slow jobs — `resourceCache.ts`, `offlineGate.tsx`, `slowJobs.ts`, `slowJobsLogic.ts` (2026-11-13)

The owner reads the phone on a link that drops every evening, and leaves screens whose work takes minutes. Before
this, 29 of 34 host-read screens had no cache — "Reading…" on every visit and nothing offline — and Skills & plugins
or the setup checklist lost their answer when the screen closed, because `useRemoteResource` aborted the request on
unmount and the answer lived in component state.

- `resourceCache.ts` holds the pure rules for the default cache `useRemoteResource` now uses when a caller passes no
  `fromCache`/`toCache`: one IndexedDB store `rescache`, key `<host>|<resource key>`, newest 200 by `savedAt`, entries
  over 1 MB not stored, `v` (the caller's `cache:{shape}`) discards an entry whose DTO changed. Keys had to become
  namespaced and stable: a bare repoId collided between compliance, git status and branches, and a refresh counter in
  the key missed the cache and piled rows. Opt-outs (`cache:false`) are secrets, pairing, shell process lines and peer
  jobs (a stale copy would show finished jobs running).
- `kit/offlineGate.tsx` (`useOfflineGate`) is how "offline is read-only" is said: a guarded tap runs nothing and the
  note says why. It reads the socket (`link.ts`), not `navigator.onLine`. The send queue is deliberately not gated.
- `slowJobs.ts` is the phone half of host `slowjobs.ts` (see host.md): a store outside any component, fed by
  `slowjob.state` on the one socket and re-synced from `GET /api/jobs` on `welcome`; the result is fetched by GET (the
  frame never carries it) and kept in `rescache`. `slowJobsLogic.ts` is its pure reducer (fetch or not, toast or not).
  It sits at the src root because both `SetupSheet.tsx` and `features/skills` read it and a feature cannot import a feature.

What is still to move is listed in [offline-cache-audit](../../analysis/offline-cache-audit.md).
