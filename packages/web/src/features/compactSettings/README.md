# compactSettings

Auto-compact settings for the repo a session runs in and for every repo on this desktop, opened from
the context sheet's "Context window" heading, beside `/compact`. Claude Code changes these knobs from
release to release, so **a knob is offered only with a proof that it changes what the CLI does**, and
the proof is re-run, not remembered: after every write the desktop asks the CLI's own free
`claude -p "/context"` which window it now uses, and a value that does not show up there is a warning
on this sheet, never a quiet "saved". The rules, the proofs and every alarm are `@waterplane/shared`'s
`compactsettings.ts`; the desktop half is the host's `compactsettings.ts`.

**Owns**

- `CompactSettingsSheet.tsx` — the sheet, `compactSettings` (an Overlay literal in `routing.ts`, not
  persisted: its subject, the session's directory and model, is held in memory by
  `compactSettingsDoor.ts`). Two scopes: "This repo" (the repo's `.claude/settings.local.json` when
  it already holds the key, else `.claude/settings.json`) and "All repos" (`~/.claude/settings.json`).
  Idle compaction is shown with what the logs saw; its switch appears only once
  `IDLE_COMPACTION_PROOF` is set in shared.
- `logic.ts` — the words: which chip a stored value lights (only a NUMBER counts in a settings file —
  measured on 2.1.353, text such as `"400k"` is ignored), the proof line, the idle line.
- Track ids: `overlay:compactSettings`, `action:compactSettings.repo`, `action:compactSettings.user`.
