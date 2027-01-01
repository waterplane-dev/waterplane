# The Backlog: what lives where

| layer | place | rule |
|---|---|---|
| one entry or intent as a row | `activityRows.ts`, `activity/` | [activity-architecture.md](activity-architecture.md) |
| rules shared with the host's verdicts | `backlogFilter.ts` | run again, re-time, whom an item waits for; pure, exports pinned by `tools/backlogpins.test.mjs` |
| what an item is: group, line, verbs, counts, times | `waiting/` | pure; imported from `waiting/index.ts` only (`times.ts` is a leaf open to all) |
| live data, the way around, what a person sees | `features/waiting/` | its README |
| the desktop's saved items as data, the assessment, items that start together | `features/backlog/` | its README |
| the desktop's rules as data | `features/schedule/` | its README |
| doors and the one reading for everybody else | `waitingWork.ts`, `core/waitingCounts.ts` | `openWaiting`, `useWaitingList`; `tools/waitingcounts.test.mjs` refuses a second count |

Imports go down this table only, and a feature never imports another: what one offers the others goes through `waitingWork.ts`.
Every file in `waiting/` is listed with its cap in `tools/webshapesplits.test.mjs`.

The old overlay ids `activity`, `queue`, `backlog` and `schedule` stay as aliases (`routing.ts` `OVERLAY_ALIAS`): arranged
toolbars, kept addresses and notifications name them, and each lands on the matching page of the list.
