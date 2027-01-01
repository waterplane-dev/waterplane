# context

The context window as a SHAPE, for one session: the `context` sheet. `ContextSheet.tsx` is
the screen; its charts are `SessionCharts.tsx`, which VS Code's session view draws too. Their rules (one y
axis, a total never without its split, two doors on the cost panel with `/compact` leading) are in
the `web-numbers` skill. This folder is WHICH session it is about and its two doors.

**Owns**

- `store.ts` — `ctxSid`: whose sheet is open when it is NOT the attached session's. Null means the
  attached one. Written only by `actions.ts`: `openContextFor(s)` (a launcher row's cost tile —
  deliberately no `attach`, the series is read by id over HTTP), `openContext()` (the header chip)
  and `closeContext()`, and cleared by the sheet's fresh-session door (`freshFromContext(repo)`,
  which is `closeContext()` then `nav.openRepo`).
- `logic.ts` — `contextSubject` (the row's session, else the attached one, else null so the sheet
  falls through to the screen underneath) and `compactToast`.
- `ContextEntrySheet.tsx` — the wiring. Sheet: `context`, persisted.
- Two doors under the title (`ContextSheet`'s `.ctx-doors`): `openSetupFromContext(repoId)` → the
  repo readings sheet's agents region, whose first card is the always-on list (`nav.openSetup(repoId, { region: "agents" })`), and
  `openTokensFromContext()` → the all-sessions token screen (`nav.open("tokens")`). Neither closes
  the context sheet; Back returns. A session whose repo the desktop does not list gets the Setup
  door as a sentence (`setupCant`), never a greyed button. Beside them the sheet draws
  `CarriedSection.tsx` (what the first request carried), off the same `GET /api/context` doc.
- The "auto-compact has stopped here" card (R-token-stats-016): `logic.ts`'s `compactOverdue`
  over the same doc, drawn directly under the row that holds the sheet's one
  `/compact`. The only panel between the charts, because it is about that button.
- Track ids: `action:session.context`, `action:ctx.compact`, `action:ctx.setup`, `action:ctx.tokens`.

**Reads from core**: `world.sessions/active/backends/sessionRepo/sessionRowTitle/sessionCan/
sessionCant` (the `/compact` door is drawn only where the backend takes slash commands, and its
absence is a sentence), `queue.submitInput` (the `/compact` goes through the send queue with an
ackId, aimed at the SUBJECT, never the attached session), `compose.pushHistory`, `nav.open/close/
openRepo/openSetup`, `conn.status`, `say.toast/track`.

**Exports for App**: `openContextById(id)` (nav.openContext; an unknown id says which session it showed), `openContextFor(s)` (launcher row cost tile), `openContext()` (header chip).

**Tests**: `logic.test.mjs`.
