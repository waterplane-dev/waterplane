# backlog

The desktop's list of saved items as data, the assessment of it (*what is left*), and the page of items that start
together. The list itself is the screen "Backlog" (`features/waiting`); `AssessSheet.tsx` (+ `assessRows.ts`, `assessPicks.ts`)
has its rules in the `web-work` skill.

**Owns** (`store.ts`; one writer, `actions.ts`):

- `backlog`: the host's `backlog.list` as one value. `items/auto/snapAt` are seeded from `waterplane.snap.backlog`, so the
  list stands offline; `waiting` is a fact about this second and is never snapshotted.
- `assessRuns` (per repo, `assess.state`, never persisted), `assessRepo`, `assessScope`, and
  `assessBusy` — the assess ops not yet acked.
- `assessSlot` — what `assessScope`'s ids ARE when the sheet was opened as a slot check, so *run
  again* sends the slot too; cleared with the sheet.
- `togetherAim` — the group the page of items that start together was opened on, and the item a timed send just
  added. What is in that group now is never stored: `togetherLogic.ts` reads it off `backlog` on every render.
  `togetherAsked`: the ack id of that page's own check, dropped when the link comes back.

**Sheets**: `assess` (null without a repo), `together` (null without a group). **Messages**: `welcome` (asks
`assess.state`), `backlog.list`, `assess.state`: a chatty push, kept at `prev` unless the assess sheet is on top
(`core().nav.overlay`), never swallowing a transition, a new run or a null.

**Strip**: `ProposalsStrip.tsx` on the start page, one cut for its number and its doors (`proposalsLogic.ts`).

**Reads from core**: `conn.liveSend/liveAsk` (live-only, with `BL_OFFLINE`), `queue.mintAckId` (the assess ops' ack ids),
`world.cwdVisible/schedules/pending/budget/intents`, `nav.open/close/overlay/openSend/attach`.

**Exports for App**: `useBacklog()`, `openAssessFor(repo, ids)`, `openSlotCheck(check, added)` (the page of the items that start together; it runs
nothing, `askSlotCheck` does. Also registered at boot as `slotAskStore`'s opener, because the ask card beside the
toast cannot import a feature), and
`onAssessAck(ackId)` for App's `op.ack`. `onBacklogList` feeds every list
to `onSlotAskList`.
