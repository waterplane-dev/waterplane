---
name: ux
description: waterplane's interaction rules for the phone UI, across every screen — how a control explains itself (long press, the `?` chip, `Explain`, explain mode), first-run aids such as a worded label or a one-time ask, and the rule that anything which changes its own look or disappears tells the person at that moment and names the way back. Also how a refusal, an empty list, a confirm and a receipt are worded. Load BEFORE adding or changing a label, a hint, a toast, a first-run or one-time behaviour, or any control whose look depends on state.
---

# waterplane UX — one grammar for what the phone says and shows

The area skills (`web-*`) hold each module's rules. This one holds the rules that
cut across all of them, so two screens never teach the same thing two ways. The
reasoning is in [web.md](../../../docs/notes/web.md), *Chrome that changes itself says so*.

The always-on rules in `CLAUDE.md` still apply and are not repeated here: no greyed
buttons, a count is a filter, no emoji icons, no `window.confirm`, never overwrite
typed words.

After building or reworking a screen (core, vault or any other extension's web half), ask the
`screen-review` agent to look at it before committing. It also checks that one bucketing function feeds
a count, its rows and its cut. It is a habit, not a gate: its verdict is for the person to act on. [Why an agent.](../../../docs/notes/testing-and-ops.md#screen-review-is-an-agent-because-a-script-cannot-judge-fit)

## 1. A control changes itself only out loud

Some chrome is meant for the first time and then gets out of the way. The person
learns its first look, so **a change they did not ask for reads as a bug or a lost
button.** Anything that changes its own look or goes away without the person
choosing it:

1. **Says so when it changes, on the screen they are on.** A toast for a change of
   look; a one-time ask (a hint card with two answers) when a CONTROL is removed.
   Never just at some later render.
2. **Says what it becomes**, in its new form's words, or that it is
   gone and **where it comes back** ("Settings › Writing & reading brings it back").
3. **Uses ONE predicate** for "show the aid" and "say it retired". The label and
   the sentence key off the same function, as the count and the cut do.
4. **Ask when removing, tell when restyling.** Taking away a control is the
   person's decision (the `?` chip asks). Dropping a word from a button that stays
   is a notice.

Where it already holds, as patterns to copy:

| aid | when it changes | what it says | way back |
|---|---|---|---|
| start page `?` (`HintToggle`, `HintLayer.tsx`) | first exit from explain mode | one-time ask: *keep it / remove it* | Settings › Writing & reading, toast names it |
| first-use hint card (`confirm: true` entries in `shared/hints.ts`, run by `web/hints.ts`) | after it explained once | card foot: *"Explained once. The next tap on this button just does it."* | long press; explain mode |
| reader → terminal hold (`core/session/TermArea.tsx`, `SessionInfo.cliSetup`) | claude not signed in, CLI in its first-launch setup | toast from `cliSetupHold()`, then `cliSetupDone()` (`backendCaps.ts`, worded per backend) when it lets go | automatic: the first hook clears it |
| first-run card (`features/onboard`) | first session; *not now* | *not now*'s `title` says "until the app reloads" | reload |

## 2. Explaining a control: pick one route, never write the words twice

- **Long press, everywhere, free.** Delegated in `hints.ts`, falls back to the
  element's `title`. A good `title` is the floor for every button. It is NOT seen
  on a phone without that press, so it is never the only place a reason lives.
- **`HintChip`**: a `?` for a TERM (a percentile, a rate). Text in the shared
  catalog (`shared/hints.ts`), checked by `packages/shared/test/hints.test.mjs`. No catalog entry = no chip.
- **`Explain`**: a `?` for a sentence about THIS screen's state. Closed by default.
- **Explain mode** (start page `?`, a session's ☰ › Help): the relearn route once everything was dismissed.
- **A refusal is never a hint.** A verb that cannot run says why in text, always
  (`Unavailable.tsx`).
- **The kit props carry these rules** (`kit/Button.tsx`, `Hint.tsx`): `variant="primary"` is the
  sheet's ONE next verb (never two per sheet); `variant="danger"` only for something destructive;
  never `disabled` to mean "not now" (say why, `Unavailable`); `Hint tone="mono"` only for a key or
  a command, `tone="warn"` only for why something cannot or should not run.
- **A first-run aid is a word, not a tour.** Put the word on the control itself
  (`+ now`) rather than a coach mark pointing at it. A card that says "tap the X"
  must name the X exactly as drawn ("tap + now on one of your repos below").

## 2a. Three looks for one-of-N, never mixed up

- **A pill is a filter** (`FilterChip`): it cuts the rows already on screen.
- **Same rows, another order/axis/unit** (sort, weeks vs commits, chart vs values): `FilterChip clears={false}`.
- **Another view** (a different body, section or page): **`ViewTabs`**, an underlined strip. Never a pill or a
  boxy `.seg` row: a view switch that looks like a filter reads as "narrows this list" and then opens a
  page (owner, 2026-11-30, vault Use › History/Users/Reach; R-ui-146). Nested views are a second strip.
  `tools/viewtabs.test.mjs` lists every `clears={false}` site with its reason; a new one is classified there.

## 3. Every tap ends in something visible

- A screen opening, a row changing, or a toast. Never nothing (`liveSend` /
  `liveAsk`, eslint `no-silent-send`; web.md *No tap may be silent*).
- **A toast is never the only sign when the tapped thing stays on screen** (owner, 2026-12-25: a success
  toast over a row that looks the same reads as broken). The row loses what was answered, or carries a
  receipt line, or the button itself says "copied". Read the list again BEFORE the words, and keep the row
  busy until then (R-ui-149, R-vault-339). `kit/tapState.ts` has the three moments (`useBusy` "removing…",
  `useFlash` "checked", `useSent` "sent"); a copy is kit `CopyButton`; a slash command a button sends is
  `markCmd`/`useCmdState` (sdk). Offline, `conn.send` queues in memory and changes nothing: use `liveSend`.
- A toast's clock is the length of its words (`toastMs`) and it is logged in
  *On this phone*. One sentence. It is a receipt, not a manual.
- Empty, loading, offline and error are four different sentences (`Empty.tsx`,
  `useRemoteResource`). Cached data says how old it is.
- "Are you sure?" goes through `Confirm.tsx` and disarms after `ARM_MS`.

## 4. Words

- Verbs on buttons, lower case, short: *new*, *keep it*, *remove it*, *done*, *not now*.
- Settings paths with `›`: *Settings › Writing & reading*. Name the real section.
- Name things as drawn. If the button shows `+ now`, the sentence says `+ now`,
  not "the plus" and not "a repo".
- What the person controls is *you*; the desktop is *the desktop*; the CLI is
  `claude`. No "we".
- Icons are `lucide-react`, one icon per meaning: two verbs never share a glyph.

## 5. Phone room

- Design for 390 px. Repo header buttons are 38×40 (`.focus-btn`); an idle repo's
  name keeps a 7em floor. A worded button costs ~70 px, so put words on one
  control at a time and keep them short (`new`, not `new session`).
- 44 px is the platform touch minimum; next to a destructive button it is a rule.
- **No button after a long list's last row — ever.** Every list-level control sits ABOVE the
  rows: search, filter chips, a repo picker, bulk verbs (`assess these N`, `archived · N`) and
  the create verb (`Add a secret`, `new …`). Below the rows they are found only by scrolling past
  everything they act on — and a long list hides them entirely (owner, 2026-10-25, the backlog's
  ids cut; 2026-11-15, the vault's `Add a secret` under 40 cards). The one way to keep a button at
  the bottom is a fixed footer outside the scroll, always visible. Per-row verbs stay on the row;
  a "show N older" pager may end a list.
- A state that changes a control's width moves its neighbours. Do it when the
  person caused it, not mid-glance.

## Checklist before you ship a visible change

- [ ] Does anything here change its look or vanish on its own? → §1: said, when, way back.
- [ ] Does every new control have a `title`, and a hint or `Explain` if its glyph is a guess?
- [ ] Does every tap end in a visible result, offline included?
- [ ] Do the words name controls exactly as drawn?
- [ ] Are a list's filters, bulk and add verbs above its rows (or in a fixed footer), none after them?
- [ ] Does it fit 390 px without wrapping the header onto a third line?
