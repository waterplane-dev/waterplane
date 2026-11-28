# Host: shared modules

_Split out of `docs/notes/host.md` (index: [host.md](../host.md)); headings and text moved verbatim, relative links one directory deeper. Notes index: [docs/notes/README.md](../README.md)._

## `shared/index.ts` → `shared/wire/`

1,768 lines, 85 exports, and twenty commits deep — one of the three files (with `App.tsx` and
`main.ts`) that every feature in the project touched, which made it a permanent merge-conflict
surface and made the protocol itself unreadable: 49 interfaces interleaved with two unions and a
codec.

Split by what a field is ABOUT — `wire/session.ts`, `wire/backend.ts`, `wire/oracle.ts` (removed in 41585a9ee, 2026-09-27, when the Gemini oracle left core for a plugin; what stayed lives in `wire/sent.ts`, the plugin contract in `plugin.ts`),
`wire/telemetry.ts`, `wire/notify.ts`, `wire/work.ts`, `wire/repo.ts`, `wire/transcript.ts` — with the
two unions and `PROTOCOL_VERSION` in `wire/messages.ts`. That last separation is the one with an
argument behind it: `messages.ts` changes when a MESSAGE is added and the DTO files change when a
FIELD is, and keeping them together meant both kinds of edit landed in the same place.

`wire/backend.ts` is `BackendInfo` — the wire subset of a host-side `BackendDescriptor`, added so the
host can drive more than `claude` in the same PTY substrate without re-implementing anything: a
second backend is DATA (capability booleans, a model catalogue, an optional context-window size)
plus the same delivery machinery, never a second code path. Every `caps` flag says whether the
backend HAS a feature at all, not whether it is on right now, so a backend that declares fewer of
them is structurally incapable of making the claude path worse. `contextWindowTokens` absent means
unknown and must never render as a number — the same "degrade to null, not to a wrong number" rule
as everywhere else. `LaunchOpts.backend` and `SessionInfo.backend` (`wire/session.ts`) are the two
fields that name one; both are additive and optional, and an absent `SessionInfo.backend` means
`claude` — the shape every session had before this field existed — so an old phone reading a new
host's claude sessions sees exactly the document it already knew. The `{ t: "backends", list }`
message (`wire/messages.ts`) is sent on hello and is additive too: an unknown `t` is ignored on both
ends, which is why none of this bumps `PROTOCOL_VERSION`, and a new phone talking to an old host that
never sends it must not render a backend picker at all — absent, not greyed.

`index.ts` is now 92 lines and re-exports everything, so `import { SessionInfo } from "@waterplane/shared"`
is unchanged and no import site anywhere names a file — which is precisely what made the split safe
to do at all. It stays the index; nothing new should be declared in it.


### `packages/shared`

- **`packages/shared`** — wire types (`ClientMessage`/`HostMessage` unions, DTOs) + the pure logic
  both ends must agree on, kept here because `shared/dist` is node-runnable so e2e can pin it.
  `index.ts` is an INDEX, not the protocol: the DTOs live in `wire/` (`session` `oracle` `telemetry`
  `notify` `work` `repo` `transcript`) and the two unions in `wire/messages.ts`, all re-exported, so
  no import site anywhere names a file. Split because it was 1,768 lines that every feature edited —
  one of the three permanent conflict surfaces with `App.tsx` and `main.ts` — and because a union
  changes when a MESSAGE is added while a DTO changes when a FIELD is. Add a message ⇒
  `wire/messages.ts`; add a field ⇒ the domain file. The rest:
  `queue.ts` (send-queue **transport**: lanes, `holdUntilIdle`+`release`, `retargetEntry`,
  `pendingCreate`/`bindPendingSession` — which bind on the create's own `createAck`, not on the
  lane, because `create:<cwd>` is per REPO and two offline "open a session and run these" for one
  repo otherwise gave the second one's chain to the first session (`ownedPendingCreates` is the
  same ownership rule the fail paths read) —, `answerInsertAt`, `adoptReferencedUploads`,
  `serial`+`busySerialGroups` — a lane frees at the ACK, which for a `session.create`
  means five queued opens for one repo all start at once, so a serialized entry waits for its group
  to go quiet; the group is the **cwd**, hence worktrees stay independent,
  `goneLanes` — a queued prompt for a session that has GONE is blocked, never fired: the host refuses
  it un-retryably, so a lane of five was delivered one per flush and buried as five red rows and five
  toasts, one fact told five times and none of them naming the re-aim that fixes it. `input` ONLY —
  a work item is added to the REPO and the host falls back to its default session, an upload is an
  HTTP POST to the inbox, an op lane is not a session id — so the lane is not held either.
  **THERE IS NO CLOCK IN THIS MODULE.** `ttlMs`, `noTtl`, `hold`/`applyHold` and every age-based
  `expire` are deleted: "queued too long" was a sentence about a thirty-minute timer told for
  failures that were never about time, and it is what shredded prompts somebody had spent an evening
  on. It was deletable because at-most-once moved off the host's 45-minute ack ledger and onto an
  intent id that lives as long as the row (`intents/`); `applyRelease` therefore only drops the park
  flag, and `maxAttempts` — a host that keeps ANSWERING no — is the one give-up left),
  and the RESCUE is gone from this module entirely — `rescuableEntries` and its `RESCUE_GRACE_MS`
  are deleted. Blocking a gone lane was only half an answer (nothing ever un-blocked it), and the
  client-side other half was worse than it looked: it re-aimed stranded prompts at that repo's work
  items on a 45-second grace measured by the PHONE's clock, which only ticks while a tab is
  foregrounded. Worse still, the block itself made the HOST's rescue unreachable — `deliverInput`
  has written the words to the repo's work items and answered `rescued` since the day it landed, but
  a blocked entry never reaches the socket, so in the queued-offline case both halves sat idle. Now
  a gone lane is only held when the entry names no `cwd` (nowhere to rescue it TO); with one it is
  sent, and the host answers `rescued`,
  `promptid.ts` (question fingerprint), `settings.ts` (synced-key allow-list), `hints.ts`
  (button catalog + `decideHint`), `hosturl.ts` (Android address rules), `netfuse.ts` (fetch fuse),
  `screenlog.ts` (what scrolled off an alt screen: `scrollOffCount` anchors on the TOP of the new
  grid, because the bottom of a claude screen redraws every frame whether it scrolled or not),
  `urls.ts` (a URL the terminal GRID broke across rows, put back together: `findUrls` rejoins on the
  WRAP GEOMETRY — full rows, one inset, one width — never on "the next row also looks URL-ish",
  which would swallow a path printed under a link; a row carrying its own scheme ends the run),
  `schedule.ts` (wall-clock rules: anchor + named zone + lead time, `nextFireAt`, and the
  zone↔epoch helpers `limit.ts` also parses banners with), `gallery.ts` (what a CACHED file listing
  may be re-filtered into: `coversQuery` is strict containment, never a broadness score, because
  images-all-time and everything-4h are incomparable), `wire/localrt.ts` + `localrt.ts` (what the
  local model runner is holding, and the pure "will a second model fit" sentence the phone says under
  the picker — the shapes moved out of the host the moment the PHONE had to draw them, because
  `reachable: false` is not an empty model list and one copy of that distinction is all there may
  be), `wire/backendtokens.ts` (**a backend's OWN token ledger, `BackendTokensDoc` — a SECOND
  document that is never summed with `TokenTotals`**: different cache tiers, different multipliers
  behind `sessioncost.ts`, an account limit that exists for one and not the other, and kinds that are
  the backend's own (a `Record`, never folded into claude's four to make the shapes match).
  `available: false` rides at 200 with a stated reason, because "this desktop has no such store" is
  an answer and not an error. A backend extension whose ledger predates the generic shape keeps its
  own document type in its folder; the host serves it verbatim at `/api/tokenstats/<id>` and the
  phone draws it through that extension's `LedgerViewDef`), `attach.ts` (what became of the FILES a
  prompt names: `attachState` ranks the host's own listing over the send queue over bytes still on
  the phone over a local "that upload died" record — and `unknown` (host unasked) is never collapsed
  into `missing` (host asked, hasn't got it), because one is a dead tunnel and the other is a lost
  photo), `launch.ts` (what is LEFT of the old launch gate — `safeRel`, `describeLaunch`,
  `LAUNCH_WAIT_MS`. `launchVerdict` and `cleanIntent` are DELETED: `intent.ts` below owns both jobs
  now, and its presence-before-deadline rule is the same one — a file that arrives one second early
  opens the session rather than being expired by the same tick that would have opened it),
  `intent.ts` (the durable INTENT — the model, and `intentVerdict`, the ONE ladder that decides
  whether a piece of deferred work may run yet: gate, budget, trigger, serial, target readiness, in
  that order, because the order is by what the user can DO about it. It is `backlog.waiting()`'s
  ladder, which is `tick()`'s ladder, kept as one function for every subsystem at once — an
  explanation derived from a second reading of the state drifts from the behaviour it describes.
  `cleanIntentRow` caps counts and labels and NEVER the words; `busyIntentGroups` drops
  `busySerialGroups`' startup grace, because the host holds an intent in `starting` across exactly
  the window that timer existed to cover — a fact instead of a timer. **Only QUEUED work holds a
  serial group** (`intentSerialHolders`, the one derivation behind both `busyIntentGroups` and the
  sentence): rows `starting`/`running`, and live sessions opened FOR queued work
  (`SerialSessionState.automatic` — `isAutomaticOrigin` or the `backlog · ` title mark) behind a
  wall, where a turn that ended asking in prose (`asking`) counts as an open question. A session a
  person opened by hand never holds one — a serial row sat five hours behind *'<repo>' (working)*, a
  hand session, while its owner worked in that repo by hand all day. An idle automatic predecessor
  lets the next row go; one with a question open holds it, the sentence says *waiting for your
  answer in 'x'*, and the session's id travels (`IntentVerdict.holderSessionId` →
  `Intent.blockSessionId` → `BacklogItem.holderSessionId`) so the row can open it. The phone's own
  send queue (`busySerialGroups`) still counts every session: its serial entries are a person's
  own sequential creates),
  `collage.ts` (several pictures as ONE picture: `pickCols` optimizes the ASPECT that comes out, not
  the count — two phone screenshots stacked are a 0.23:1 ribbon whose marks are untappable, so
  portraits go side by side and landscapes stack, from one target number and no per-orientation
  case; rows normalize on HEIGHT, a short last row is centered, and `maxWidth` caps width ALONE
  because the upload rule does),
  `pad.ts` (`mergePad`, the PER-NOTE merge that stops a synced pad from deleting notes behind your
  back. `notesToRescue` — the diff that guessed which drops were losses, and the device-local rescue
  store behind it — is deleted: the merge is fixed instead, so there is nothing to rescue. One JSON
  array of notes AND tombstones, discriminated by fields, so an older bundle drops the tombs and
  keeps a working pad; `serializePad` is CANONICAL or the two devices never stop pushing at each
  other; the tie-break is lexical, never *prefer mine*; an EDIT after a delete keeps the note and
  drops the tombstone; and a merge NEVER sheds for size — the caps bind on a local add, which
  REFUSES in words. **There is no clock in it**: the tombstone TTL is cut against the newest stamp
  in the UNION of the two documents, never `Date.now()`, because a per-device cutoff made two
  clock-skewed phones push a tombstone back and forth at each other once per debounce for the whole
  skew window — same union ⇒ same function ⇒ same bytes, whatever either device thinks the time is.
  The cap is applied AFTER the resurrection rule, so reviving one note costs no other delete its
  place),
  `budget.ts` (the usage BUDGET: stop starting AUTOMATIC work past a percentage of the session
  window, and start again when it resets. `limit.ts` is recovery *after* the wall — always too
  late, because the queue already spent the reserve on whatever was next in line. `budgetVerdict`
  FAILS OPEN on an unreadable or stale reading — it is scraped off a TUI, and a parse broken
  upstream must not freeze every queue on every host — and clears past a known reset instant on
  the CLOCK alone, so auto-continue needs no fresh scrape and no observer),
  `assess.ts` (**what an assessment is ALLOWED to conclude** — a CLI verdict on the user's own open
  work is the most dangerous input this app takes, and "implemented" said of something
  half-implemented is the EXPECTED failure. `cleanAssessment` is where a claim earns its verdict: a
  retiring verdict citing nothing is downgraded to `unclear` (which retires nothing), a `superseded`
  naming itself or an unknown id or a cycle is flattened to one hop and otherwise downgraded, a
  merge — the one verdict that writes a prompt in place of the user's words — needs
  2..`MAX_MERGE_SIZE` ids each in exactly one group with the prompt actually present, and an item
  the run never mentioned comes back `unclear`, because silence about a row is not a decision about
  it. Every cap is on a COUNT, a citation or a label, never on the words: prose past
  `MAX_PROMPT_CHARS` is DROPPED with a note, half an instruction that runs being worse than one that
  never ran. `applyAssessment` decides the mutations and the host performs them, which is what makes
  "nothing applies itself" checkable),
  `naming.ts` (**a title and a kind for a row, and who wrote them.** A headline is the one string in
  this app a MODEL writes FOR a person, over words that person wrote themselves, in the place a
  reader looks first — everything else a model produces here either runs (a prompt), cites
  (evidence) or explains (a note). So three rules, each enforced rather than asked for.
  **It never stands in for them:** `itemHeadline` is the ONE display rule for both ends — a `label`
  somebody typed wins, always, and a machine's `headline` stands only where they put nothing; two
  copies of that rule would be two answers to "whose words are on this row". **It never replaces a
  name they typed:** every value carries a `NameAuthor` (`hand`/`assess`/`name`) and is stored with
  it or dropped with it, because a title that cannot say who wrote it cannot say whether a person
  may be overwritten — `hand` is what makes *never overwrite typed words* checkable instead of
  promised, and `IntentManager.name()` refuses a `hand` field PER HALF, since a row whose title
  somebody typed and whose kind nobody ever set is the ordinary case. **It is never guessed:**
  `cleanCategory` knows four words and no synonyms — `"bugfix"` is `undefined`, never rounded to
  `chore` — because a synonym table is a second vocabulary, and a second vocabulary is how "no kind"
  becomes "chore" for every row nobody looked at. Absent is a real answer on both fields and means
  NOBODY SAID. A fourth rule is the shape of the caps: a headline is a LABEL, so it is CLIPPED for
  length rather than dropped — the opposite of `assess.ts`'s prompts, because half a title is still
  a title and half an instruction is a different instruction.
  **`cleanHeadline`'s one strictness is that a "title" which is merely its own item's first words is
  not a title** — the truncation the display rule exists to hide, the same string twice on one card,
  cut once by a slice and again by CSS ellipsis. That test is deliberately ONE-directional
  (`text.startsWith(headline)`) and is NOT `typedName`'s. `typedName` answers a different question —
  *is the string in the NAME slot a name, or the derivation this app itself wrote there?* — and both
  ends fill that slot with `text.slice(0, sliceLen)` when nobody typed one, so it has to refuse in
  both directions. A headline has no such derivation behind it: nothing in this app ever writes one
  out of the prompt. Borrowing the second clause refused, for every prompt under 40 characters,
  every title that began with the whole prompt — text `dark mode`, title
  `dark mode toggle for settings`, dropped — and dropped in SILENCE, since `edit()` wrote nothing
  and answered as though it had. Hence `headlineRefusedText`/`categoryRefusedText`, here beside the
  rules that refuse: *never overwrite typed words* has a quieter twin, which is never to DROP typed
  words without saying so. Both sides of the comparison are whitespace-collapsed, or a prompt that
  wraps between two of its own opening words reads as a different string and the truncation goes
  through),
  `itempaths.ts` (`imagePaths`/`transportPaths`: the image and `.claude/outbox|inbox` paths a work item's words name). Build before host/web.

### `shared/hosts.ts` — the desktops a phone knows, as data

One host used to be one `waterplane.hostBase` string; now it is a list of `SavedHost` rows with exactly
one ACTIVE (its keys live bare in storage, every other host's are PARKED under `waterplane.h.<id>.`). This
module owns the rules both the web store and its tests must agree on, kept pure so they are
node-tested: `cleanSavedHost` (anything unreadable is dropped, never defaulted into a host nobody
added), `planHostMigration` (the one legacy `hostBase` becomes the first entry, idempotent — a second
run writes nothing), `planHostSwitch` (which keys a switch copies and in what order — every copy
lands BEFORE the bare key it came from is removed, so a switch interrupted at any step has lost
nothing), and `dbNameFor` (which IndexedDB a host's caches live in). `HostLan` is a host's LAN side —
address, saved Wi-Fi names, and the "switch to LAN automatically" setting, off by default; the
DECISION that setting feeds is `lanroute.ts`'s.

### `shared/lanroute.ts` — LAN or tailnet, decided the same way on both ends

Three gates, ANDed, all fresh evidence rather than remembered: the phone is on Wi-Fi with a saved
SSID, the LAN address answered `/api/health` inside `LAN_PROBE_TIMEOUT_MS`, and `/api/lan/verify`'s
HMAC proved it is this desktop. Anything missing, unknown or failed — or a LAN failure newer than the
last good probe — is `tailnet`, the route that always works, until the next trigger re-probes.
`decideLanRoute` is pure and carries the one sentence the UI says about its verdict; a number the
input does not have (the probe time) is left out rather than guessed. `NetState` is also the contract
of the Android `ShellNet` plugin (`packages/app`'s `ShellNetPlugin.java`): `ShellNet.current()` resolves
to one, `window.shellNetChanged(json)` delivers one on every change.

### `shared/pairing.ts` — a QR code that expires and is spent once

An 8-character code (`PAIR_ALPHABET`, no 0/O or 1/I, so it can be typed off a screen) that lives
`PAIR_TTL_MS` and is spent by its first successful redeem. The QR carries the landing URL
(`<base>/pair/<code>`, host-rendered — see host's `pair.ts`); the installed app is reached through
the `waterplane://pair?u=<base>&c=<code>` deep link. Both parse to the same `{base, code}`
(`parsePairDeepLink` / `parsePairLandingUrl` / `parsePairInput`), and the base always runs through
`normalizeHostBase` so a scanned or pasted link can never aim the app at a `javascript:` or `data:`
base — the QR is not a place to smuggle a URL scheme.

### `shared/devices.ts` — the paired-device ledger, as the phone sees it

The host keeps one row per device (`deviceledger.ts`, token hashed at rest); this is that row without
the hash — `DeviceRow` (`id`, `name`, `createdAt`, `lastSeenAt`, `lastKind`, `current?`). Revoking a
row kills its token at once. `lastSeenAt` is throttled to once per `DEVICE_SEEN_THROTTLE_MS`, so it
reads "seen within the last minute", never a live presence. `sortDevices` / `cleanDeviceRow` /
`normalizeDeviceName` are the pure half both the host's ledger and the phone's "paired devices" list
use, so a row cannot read differently in the two places.

### `pluginfile.ts` and `pluginreadings.ts` (shared) — plugin contract types

`shared/pluginfile.ts` holds `api.offerFile`'s options and offer (plugin API 1.5): one file a plugin wrote into its own `dataDir`, handed to the phone's one download path and deleted once fetched or at its TTL; the host half is `plugins/pluginfiles.ts`. `shared/pluginreadings.ts` holds the readings a plugin contributes to the machine and account readouts (`api.thermalReader`, `api.usageProbe`) and the 8 s wait the core gives a thermal reader. Both are re-exported from `plugin.ts`; reasoning in [plugins.md](../plugins.md).
## Moved out of skill `shared` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

The `shared` skill keeps the rules; the measurements, incidents and design history that used to sit inside its bullets are here, prose verbatim as it stood. Sections for modules the skill newly names follow.

### `intent.ts` — the requeue count and the released-rung stamp (failures behind the rules)

`Intent.budgetPass`. Also owns **`intentKind` + the classifiers** — one classification for BOTH ends. `cleanIntentRow` caps counts and labels and
**NEVER the words**. **`IntentRequeue` is one record per time a SETTLED row was put back**
(`REQUEUE_KEEP`, newest last, oldest dropped): it carries the `result` the row had, because
the next run overwrites `Intent.result` and losing why it failed last time loses the only
reason a person had to think twice — capped by COUNT, never by the words inside an entry, and
an entry that cannot say when or WHO is dropped rather than defaulted. `by` is THREE taps:
`assess` (a verdict applied), `hand` (the row's own *run it again*, which leaves it WAITING) and
`run` (the first half of *run it now* — already going, so "put back in the queue" must not be
drawn over it). **The LIST is the capped words; `Intent.requeueCount` is the uncapped NUMBER** —
`requeues.length` froze at 5 and said *(5th time)* on the ninth, a reading degrading to a WRONG
number. The count is cleaned strictly (a real, whole, positive number) and absent means NOBODY
COUNTED, which is also how *never put back* is spelled. **A row rung 3 has RELEASED is never re-judged by rung 3** (`clearedOccurrence`, persisted): every
tick re-runs the ladder from scratch, so a row held by a rung BELOW rung 3 used to spend its own
`graceMin` on the waits it was told to perform and then be failed for it — a real `waits until
free` rule died that way on a desktop that never stopped running, and the sentence blamed the
machine. The stamp is per-OCCURRENCE; only `HELD_MAX_MS` (24 h, never < the grace) still expires
one, in its own wording. Two OPT-IN rungs sit between serial and target readiness, most specific

### `sessioncost.ts` — measurements behind the break-even and the cold-cache guard

- `sessioncost.ts` — **what one more turn in THIS session costs, against a fresh one.** Denominator
  is the session's own FIRST reading (a measured per-repo fact — baseline is mostly `CLAUDE.md` +
  tools), never a constant; a truncated log yields NO baseline rather than a guess. `breakEvenTurns`
  is derived from `pricing.ts`'s cache multipliers **at the 1-hour write tier** (measured: 8,160
  of 8,160 main-conversation cache writes; only subagents write 5m, so a blended ratio is the
  wrong input) — it read 1.25× and was ~65% low, the one number here that was WRONG and not
  absent. That is why it can say *a quick question is still cheaper here* and mean it — **except
  on a cache that has expired**, where re-READING becomes re-WRITING and that sentence is an
  order of magnitude wrong: `cacheLikelyCold` is the guard, `true` only past the TTL PLUS
  HALF AN HOUR (the hour is a 36%-wide coin toss at its edge and the log stamps generation END,
  not request start). **Measuring this from logs has two traps that both fake WARM**: a compaction
  inside the gap (excluded, never counted warm) and `write > read`, which is the wrong test — a
  cold resume still reads the 32.5-36.8k preamble, so a 60k conversation comes back reading 36.8k
  and writing 30.6k. Corrected: 89% cold by 70 min, 96% by 90, 100% (48/48) at 2-4 h, one warm in
  118 past four (a fork continuing the prefix in another file). **Never mid-turn, no countdown, no
  dollar figure**, and the clock is the PHONE's at
  render — a host-computed flag is stale on arrival. **It produces sentences and never a refusal.** `seriesCostFields`
  is the ONE derivation, so the host's spark and the sheet's full document cannot disagree.

### `pricing.ts` — a cached table rots

`pricing.ts` (**list prices, per model, asked for a DAY** — an unknown model prices to `null`
never to a guess, `PRICES_AS_OF` rides to the UI. Cache read is 0.1× of input EXCEPT where the
list publishes its own (`Rate.cacheRead`: Fable 5.1 at $0.25 against $10 input, 0.025× — and
cache reads are 96% of the tokens, so the rule alone is 4× on the dominant line); writes are
1.25×/2× by TTL and the 1-hour tier is READ. **A cached table rots**: Sonnet 5 sat at an
`intro` $2/$10 "until 2026-08-31" over a $3/$15 base that the list does not have, so every
sonnet reading after 1 September was half again too dear. Fast mode was once knowingly absent
on the belief that the log does not record the speed; it does (`usage.speed`, on every record), so
since 2026-11-15 a fast request prices under `<alias>@fast` at the `FAST` card, and a model with no
fast card is unpriced rather than charged the standard rate) ·

### `ptysize.ts` — the grid that was not a viewport

`ptysize.ts` (**a grid too small for the CLI to draw a composer in is not a viewport** — the
client withholds a fit measured on a collapsed container, the host CLAMPS one; a session left at
`54x3` made every delivery into it unreadable, so unconfirmable, for forty minutes) ·

### `sendstamp.ts` — when was this ackId first put on the wire

`SendStamp` is `{ firstSentAt?, sentAt? }`, mixed into every ackId-carrying durable client message (`& SendStamp`; see `wire/messages.ts`). `firstSentAt` is stamped once by the phone's queue and never changes on a retry; `sentAt` is stamped at the socket write in `web/ws.ts`. Both are the PHONE's clock, so the host uses the difference as an AGE on one clock and places the first send on its own clock as `receivedAt - age`; `LOST_LEDGER_MARGIN_MS` (5 s) covers transit. It lets a host whose ack ledger was lost fail CLOSED for a pre-loss retry instead of refusing every new send for the ack TTL. Optional and additive, so `PROTOCOL_VERSION` does not move. `preLossRefusal` holds the decision.

### `clientframe.ts` — the one shape check on a decoded frame

`isClientFrame(x)`: a non-null, non-array object with a string `t`. The host makes it on every WebSocket frame before dispatch, because `decode` is a cast and `null`, a string or `{}` used to throw at `msg.t`. It deliberately does not check that `t` is known: an unknown `t` is a versioned no-op (`routes/index.ts`), and each handler validates its own fields.

### `stream.ts` — binary frames on the one socket

Plugin live streams (plugin API 1.4, `api.stream`): the `stream.*` JSON messages open, steer and close a stream, and the bytes ride as binary WebSocket frames behind a 12-byte little-endian header (magic `0x57`, version, streamId, seq, kind, flags). Never durable, never ackId'd, never retried: an input event delivered late lands on a different screen, which is `intent.cancel`'s reasoning. A dead socket ends its streams; the client reopens them on reconnect. There is never a second socket (`local/no-second-socket`).

### `envresolve.ts` and `nodemin.ts` — precedence helpers

`resolveEnv(env, key)` reads a knob across renames: the current name wins, then each legacy name newest first; a legacy hit is REPORTED (once per name by the reader), not refused, so an old `.env` keeps working. The environment is a parameter, so tests hand it a plain object. `nodemin.ts` is the ONE Node floor (`NODE_MIN` 22.12.0): the root `package.json` `engines`, the doctor's `node` row and the early refusal in `env.ts` / `cli/index.ts` cannot disagree, and `packages/host/test/nodepin.test.mjs` holds `engines` to it. 20.12 because `.env` files are read with `util.parseEnv`.

### `brandmigrate.ts` — localStorage across a rename

The pure half over a Storage-shaped object: COPY (never move) legacy-prefixed keys to the current prefix, only if the new key is absent, once, marked. An older bundle (the APK rolls back to built-in assets after failed boots) still reads the legacy keys, a value under the new name is newer than any legacy one, and after the mark a key the person cleared must stay cleared.

### `period.ts` — budget periods

A subscription has two ROLLING periods read off `/usage` (`session` 5 h, `weekly` 7 d, unit `pct`); an API-key or cloud account is governed by spend per usd calendar period, often starting on the billing day. `periodBounds` is the only place a period's start and reset are decided; zone maths goes through `Intl` (kept local to avoid a cycle through `schedule.ts` and `budget.ts`). Pure, no clock, null when it cannot answer.

### `transcriptfold.ts` — the caps and folds every conversation reader shares

`MAX_TURNS` 500, `TOOL_INPUT_CAP`, `TOOL_RESULT_CAP`, `TEXT_CAP`, `LABEL_CAP`, `MAX_SAMPLES` 1200 and two pure folds. It is in shared and not the host because a second backend's store reader lives in an extension, which reaches core only through `@waterplane/shared`; the reader view and the context graph must cap and thin it by the same rule as claude's `host/transcript.ts` and `host/ctxlog.ts`. Moved verbatim; the host re-exports every name.

### `followup.ts` — flag for follow up

What a follow-up flag may say and the one wording of it (R-sessions-041..045). The host keeps flags per conversation and stamps `SessionInfo.followUp` / `ClosedSession.followUp`; both ends read through `cleanFollowUp` and word through `followUpText`. A reading list, not a status: it never changes what a session does and only a person's tap clears it.

### `peer.ts` — the peer job contract

Everything both ends must word and judge the same way for peer desktops, pure: the DTOs of `/api/peer/*` and the loopback `/api/agent/peer/<peer>/intents` twin, the `peers.json` row, the repo-identity key two clones are matched by, the address rule, the report prompt, the tag's words and the version-mismatch sentence. `PEER_API_VERSION` follows `PROTOCOL_VERSION`'s rule: an additive field never bumps it.

### `spendwarn.ts` — spend warnings

Orange and red marks a session wears past a threshold the person chose: percent of the weekly limit where a weekly calibration (`weekUsdPerPct`) exists, dollars otherwise (API key, or a week not yet calibrated). A readout like `sessionCostPill`: it disables, holds and refuses nothing; `sessionbudget.ts` is the thing that can hold a queue. The scale is decided per reading, never stored.

### `healthindex.ts` and `contextweight.ts` — one number in two places

The context entry's good line is `HEALTH_CONTEXT_GOOD_SHARE` × the repo's own warn line (`WATERPLANE_CONTEXT_WARN_CHARS`, else `DEFAULT_CONTEXT_LIMITS.maxChars` in `contextweight.ts`). `healthindex.ts` restates the default as `HEALTH_INDEX_DEFAULT_WARN_CHARS` because importing it would close an import cycle; a test pins the two equal, so changing the default means changing both. `HEALTH_ALERT_WARN` (50), `HEALTH_ALERT_SEVERE` (25), `HEALTH_SCORE_CAP_GAP` (30) and `HEALTH_INDEX_MIN_WEEKS` (8) live only in `healthindex.ts`.

### Second trim pass (skills review, 2026-10-17) — sentences moved verbatim out of the `shared` skill

Each sentence carried a measured number or an incident and no imperative; the rule beside it stayed in the skill.

- `sendstamp`/`stream`: (12-byte header, never durable, never a second socket).
- `queue.ts`: and a turn that ended asking in prose holds it as a question. / (there were FOUR hand-written copies and one had drifted).
- `intent.ts`: (`REQUEUE_KEEP` 5, newest last, oldest dropped): it carries the `result` the row had, because the next run overwrites `Intent.result` and losing why it failed last time loses the only reason a person had to think twice — capped by COUNT, never by the words inside an entry. / `by` is THREE taps: `assess` (a verdict applied), `hand` (the row's own *run it again*, which leaves it WAITING) and `run` (the first half of *run it now* — already going, so "put back in the queue" must not be drawn over it). / (a reading degrading to a WRONG number otherwise). / every tick re-runs the ladder from scratch, so a row held by a rung BELOW rung 3 would spend its own `graceMin` on the waits it was told to perform and then be failed for it. The stamp is per-OCCURRENCE; only `HELD_MAX_MS` (24 h, never < the grace) still expires one, in its own wording. / `cleanTarget` ... the shared per-repo backlog conversation is RETIRED, and `sessioncost.ts` is why. / **Derived, never stored**, so editing *once* → *weekly* moves the row with no migration. / Rung 5's `repo` case asks `fresh` BEFORE `facts.repoSession`: opening the session IS the work, so a repo whose last item's session is still lingering must not gate the next one on it. / (`budgetWaived`: one start long, until the reset it was granted against — `budgetHold` asks it beside `budgetPass`) — nothing below rung 2 reads it.
- `dictateterms.ts`: (what moves the SPELLING — a lone term is said twice, because `Kwixel.` alone was MEASURED to change nothing).
- `tokens.ts`: (1,200 of them per document — the key names would be most of the bytes). 96% of all tokens are **cache reads**, so the four kinds are never merged.
- `sessioncost.ts`: (a measured per-repo fact — mostly `CLAUDE.md` + tools). (main-conversation writes are 1 h; a blended ratio is the wrong input and read ~65% low — the one number here that was WRONG, not absent). (the hour is a coin toss at its edge; the log stamps generation END). `write > read` as the test (a cold resume still reads the 32.5–36.8k preamble). `REBUILD_WROTE` is measured against what the read LEFT OVER, never the whole window (that second half also catches a compaction nobody wrote down).
- `ctxwindow.ts`: (`claude-opus-5` at 998,242 tokens with no `[1m]`), and a 200k table drew those at five times their real fullness.
- `pricing.ts`: (`Rate.cacheRead`: Fable 5.1 at $0.25 against $10 input, 0.025× — and cache reads are 96% of the tokens, so the rule alone is 4× on the dominant line); writes are 1.25×/2× by TTL. **A cached table rots**: an `intro` rate "until <date>" left in past its date priced every later reading too low.
- `naming.ts`: NOT `typedName`'s two-way rule, which refused every title that merely OPENED with a prompt under 40 chars.
- `pad.ts`: or two clock-skewed phones push one tombstone back and forth once per debounce for the whole skew window.
- `sessionbudget.ts`: Percent units reuse `weekUsdPerPct` and `BUDGET_STALE_MS`.

## `block.ts` (shared) — why a session is blocked on something outside it (2026-11-02)

Four reasons a session cannot move had four state machines and no common model: the usage limit
(`limit`), the spend wall (`limit.spend`), the host's net retry (`netRetry`) and signed out
(`signedOut`/`login`/`cliSetup`). `blockOf(info)` is the one derivation both ends ask (phase A
of the blocked-sessions consolidation), off TODAY's wire fields — no wire change.

- **Precedence auth > spend > limit > net.** Nothing works while signed out; a spend wall needs the
  person where a usage window clears by the clock; a net retry most often clears itself.
- **Phase** is what the host is doing about it: `waiting` (a try is scheduled, or a place in the
  resume queue), `retrying` (a try in flight: limit `resuming`, net `sent`), `needsYou` (nothing by
  design: signed out, a spend wall nobody can date, a backend's `needsYou`, auto-continue off),
  `gaveUp` (the host stopped). A limit with nothing scheduled reads `gaveUp`; today's wire cannot tell
  that from the instant between a block landing and its first schedule, nor say when a limit-EXITED
  session will be resurrected (`resume.ts`) — a later `SessionInfo.block` wire field settles both.
- **A net stall probe is never `gaveUp`**: a `gaveup` row with a next probe is `waiting`, a probe
  running is `retrying` — the stall is retrying slowly. Only a `gaveup` with no next probe is `gaveUp`.
- **A dismissed net retry is still a block**: dismiss only hides the line (see `apiretry.ts` above).
- **No `running` filter**: whether an exited session's block matters is the caller's question.

`sessionWall` reads it as `LaneSessionState.block` (`blockOf(info)?.kind`): `auth` and `net` are walls
after `limit` (limit/spend stay `limitBlocked`'s), so backlog auto-fire (`autoFireBlocker`), the intent
ladder (`sessionBlocker`, new `BlockReason`s `auth`/`net`) and hold-until-idle stop typing into a
signed-out session or one whose net retry is due, running or stalled. A person's
own send is not asked (`holdWall` drops only `limit`/`awaitingAnswer`). ABSENT = today's behaviour,
so a builder that does not fill it (the phone, for now) changes nothing. The serial sentence
words both (`signed out`, `retrying a network error`); a stalled net holder keeps its own sentence.

**A signed-out turn ENDS** (`backends/claude-sources.ts`): `StopFailure` `authentication_failed`
joined `server_error`/`overloaded` on the `on.ended` path — before, the turn never ended for the host
and the session read busy until the next hook. `settleStop` carries `TurnEndNet` `signedOut` for it
WITHOUT asking the net retry (its log read could answer `checking`, whose late verdict would complete
the work): no turn-finished ping, and the row waiting on the turn stays `running`, as for `gaveup`.
The silence ceiling still fails such a row with its generic sentence (not yet worded for a sign-out).

**The 529 row** (checked against every log on the owner's desktop): an
`overloaded` `StopFailure` writes a log row with `error: "server_error"` ("API Error: 529 Overloaded…"),
so `netRowVerdict`'s `server_error` gate was right. The same sweep found one real transient shape not
matched — "The response stopped arriving. The response above may be incomplete." (`server_error`) —
added to `TRANSIENT`. Pinned by `packages/shared/test/block.test.mjs`,
`packages/host/test/claudehooks.test.mjs` and `packages/host/test/netlog.test.mjs`.
