/**
 * Auto-compact settings for one repo and for every repo, each change PROVEN: the desktop writes the
 * settings file, asks the CLI's own free `/context` which window it now uses, and answers with the
 * whole document again. What it says back is what this sheet shows — a value the CLI does not take
 * is an alarm here, never a quiet "saved".
 *
 * Only knobs with a proof are offered (`COMPACT_WINDOW_PROOF`, `IDLE_COMPACTION_PROOF` in shared).
 * Nothing is greyed: while a write is in flight the chips stay and a line says so.
 */
import { useCallback, useEffect, useState } from "react";
import { Minimize2, RefreshCw, TriangleAlert } from "lucide-react";
import { COMPACT_WINDOW_OPTIONS, type CompactScope, type CompactSettingsDoc } from "@waterplane/shared";
import { Sheet } from "../../Sheet";
import { TITLE } from "../../sheetNames";
import { SetChoice, SetGroup, SetNote, SetWarn } from "../../SettingsKit";
import { Button } from "../../kit";
import { api } from "../../api";
import { core } from "../../sdk";
import type { CompactSubject } from "../../compactSettingsDoor";
import { closeCompactSettings } from "./actions";
import { IDLE_NOT_OFFERED, IDLE_WHAT, NONE, chipOf, idleLine, proofLine, strayValue } from "./logic";

export function CompactSettingsSheet({ subject }: { subject: CompactSubject }) {
  const [doc, setDoc] = useState<CompactSettingsDoc | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const read = useCallback((force: boolean, signal?: AbortSignal) => {
    setBusy(force ? "Asking Claude Code again…" : "Asking Claude Code which window it uses…");
    api.compactSettings(subject.cwd, subject.model, force, signal)
      .then((r) => { if (signal?.aborted) return; if (r.doc) { setDoc(r.doc); setError(null); } else setError(r.error ?? "the desktop sent no settings"); })
      .catch((e) => { if (!signal?.aborted) setError(String((e as Error).message || e)); })
      .finally(() => { if (!signal?.aborted) setBusy(null); });
  }, [subject.cwd, subject.model]);
  useEffect(() => { const ac = new AbortController(); read(false, ac.signal); return () => ac.abort(); }, [read]);

  async function write(scope: CompactScope, window: string | null) {
    core().say.track(`action:compactSettings.${scope}`);
    setBusy("Writing, then asking Claude Code whether it took…");
    try {
      const r = await api.setCompactSettings({ cwd: subject.cwd, scope, model: subject.model, window });
      if (!r.ok) { core().say.toast(`not changed — ${r.error}`); return; }
      setDoc(r.doc); setError(null);
      core().say.toast(r.doc.alarms.length ? `${r.note} It did not take — see the warning.` : r.note);
    } catch (e) {
      core().say.toast(`not changed — ${String((e as Error).message || e)}`);
    } finally { setBusy(null); }
  }

  const opts = (none: string) => [{ value: NONE, label: none }, ...COMPACT_WINDOW_OPTIONS.map((c) => ({ value: c, label: c }))];
  return (
    <Sheet title={TITLE.compactSettings} icon={<Minimize2 size={18} />} onClose={closeCompactSettings}>
      <div className="sheet-scroll">
        <div className="set-group">
          <div className="budget-who">{subject.title}</div>
          {/* One line that says either what is happening or what the CLI said: it never pushes the sheet down. */}
          {(busy || doc) && <SetNote>{busy ?? proofLine(doc!)}</SetNote>}
          {error && <SetWarn icon={TriangleAlert}>Could not read this repo's settings: {error}</SetWarn>}
          {/* An ignored value is said under the chips that rewrite it (`strayValue`), not twice. */}
          {doc?.alarms.filter((a) => a.kind !== "ignored-value").map((a) => <SetWarn key={a.kind} icon={TriangleAlert}>{a.text}</SetWarn>)}
          {/* Also after a failed first read, which would otherwise leave nothing to tap. */}
          {(doc || error) && (
            <Button onClick={() => read(true)}><RefreshCw size={14} /> check again</Button>
          )}
        </div>
        {doc && (<>
          <SetGroup id="compact-repo" title="This repo">
            <SetChoice id="compact-repo-window" label="window" icon={Minimize2}
              value={chipOf(doc.repo.window) ?? ""} options={opts("inherit")}
              onChange={(v) => void write("repo", v === NONE ? null : v)}
              note={strayValue(doc.repo.window, doc.repo.perModel) ?? `Written to ${doc.repo.file}.`}
              more={<p>{doc.repo.file.endsWith("local.json") ? "This desktop only." : "Committed: every checkout of this repo gets it."} "inherit" removes it, so "All repos" decides.</p>} />
          </SetGroup>
          <SetGroup id="compact-user" title="All repos">
            <SetChoice id="compact-user-window" label="window" icon={Minimize2}
              value={chipOf(doc.user.window) ?? (doc.user.perModel.length ? "" : NONE)} options={opts("auto")}
              onChange={(v) => void write("user", v === NONE ? null : v)}
              note={strayValue(doc.user.window, doc.user.perModel) ?? `Written to ${doc.user.file}.`}
              more={<p>A repo's own window beats it. "auto" lets Claude Code pick per model, which is the full 1M on most of them.</p>} />
          </SetGroup>
          {/* A plain group, not SetGroup: a [data-group] with no setting row is hidden by the
              settings CSS (06-settings.css), and this one holds only sentences until the switch is proven. */}
          <section className="set-group">
            <h3 className="set-title">Idle compaction</h3>
            <SetNote more={<p>{IDLE_WHAT} {!doc.knobs.idle && IDLE_NOT_OFFERED}</p>}>{idleLine(doc)}</SetNote>
          </section>
        </>)}
      </div>
    </Sheet>
  );
}
