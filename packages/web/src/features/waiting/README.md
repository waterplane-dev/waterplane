# waiting

The screen "Backlog": every piece of work that waits, runs or ran, in every repo, as one list in six groups. What an
item is, which group it is in, its line and its verbs are `../../waiting/` (pure, tested there); this folder is the
live data under it, the way around in it, and what a person sees.

**Owns**

- The sheet `waiting` (`BacklogScreen.tsx`), which draws the page on top of `store.ts`'s `place`: the list
  (`ListPage.tsx`), a group or what is not sent yet (`GroupPage.tsx`, rows in `Cards.tsx` and `UnsentLanes.tsx`),
  exactly the items a door named (`CutPage`), the next seven days as a picture (`WeekPage.tsx`), one item (`ItemPage.tsx`).
- Several at once: `pickLogic.ts` says what the ticked items can be told and which of them each verb acts on,
  `PickFoot.tsx` draws it, the `…Many` verbs in `actions.ts` send it. `HowCard.tsx`: how things start by themselves.
  `OrderRows.tsx` with `orderLogic.ts`: an order changed by arrow or drag, of a repo's items or a session's messages.
- `data.ts`: the one reading for the whole phone app (`useWaiting`, `waitingNow`, `findItem`). Worked out once per
  change, however many read it, and again every ten seconds because lines tell the time.
- `nav.ts` and `placeLogic.ts`: list, group and item are one Back step each; the repo and the group are in the
  address (`wt`, `wr`), so a reload lands on them. The page the screen was opened on has no step: Back leaves.
- `keepActions.ts`: the usage pace, and a copy of the desktop's items for a start without a connection.

**Rules**

- The one door is `openWaiting({ group?, repo?, keys?, label?, item? })` in `waitingWork.ts`. Never `nav.open("waiting")`.
- A number on this screen and the rows behind it come from the same call (`groupOf`, `openOf`, `cutOf`, `goThroughIds`).
- A row shows one button, or in words why it cannot run. Nothing here applies itself.
- Two or more picked never start at once: they go one after another in each repo, and the footer says so. The number on
  a button is the items its tap acts on; the rest is a sentence.
- A tap on an item that is still on this phone, or that the desktop refused, is said by that item (`facts.asked`,
  `facts.refused`). "Not sent yet" holds only what is nowhere else. The next tap on an item drops the failed one.
- That starting by itself is switched off is said once, in the band; a row says it only while nobody knows.
- "Ask Claude to go through these" is the backlog feature's, handed over through `goThrough` in `waitingWork.ts`.
