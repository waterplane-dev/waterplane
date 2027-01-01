# The rows of waiting work (`activityRows.ts`)

`packages/web/src/activityRows.ts` is the facade over `packages/web/src/activity/`: pure, `.ts` specifiers, no React. It says
what one entry of the send queue and one `Intent` of the desktop are called, what state they are in and what may be done with
them. `waiting/items.ts` turns these rows into the items of the Backlog; nothing draws them directly.

| file | holds |
|---|---|
| `activityTypes.ts` | the row, its actions, what the builders are handed (`ActivityDeps`: no store is imported) |
| `activityQueueRow.ts` | an entry of the send queue: its state, and why an action is refused, in words |
| `activityIntentRow.ts` | an `Intent`, read DIRECTLY: no lifecycle is inferred here |
| `activityIntentWords.ts` | `intentTitle`, `intentProse`: what each kind is titled by |
| `activityPieces.ts` | what both builders share |
| `activitySelect.ts` | `activityRows(input)`: all of them, and the helpers outside readers use |

Gates: `tools/webshapesplits.test.mjs` (every file listed, with its cap) and `tools/activitypins.test.mjs` (the export surface,
and a digest of what the builders return over a matrix).
