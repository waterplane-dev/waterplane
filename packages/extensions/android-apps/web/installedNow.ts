/**
 * Which of the known apps are on this phone right now, and who installed them — asked of the phone, one answer for
 * every reader. null = the phone has not said, or is too old to say; then the install log decides (`appList.ts`).
 */
import { createStore, shellInstall, type InstallSources, type PullRecord } from "@waterplane/sdk";
import { facts, installLog } from "./state.ts";

export const sources = createStore<InstallSources | null>(null);

let timer: ReturnType<typeof setTimeout> | null = null;

/** Ask again, soon: several changes at once are one question. */
export function refreshSources(records: readonly PullRecord[]): void {
  if (!shellInstall.supported()) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    const pkgs = new Set<string>(shellInstall.allowed());
    for (const f of facts.get().apps ?? []) for (const p of [f.pkg, ...(f.variants ?? [])]) if (p) pkgs.add(p);
    for (const e of installLog.get().doc.entries) pkgs.add(e.pkg);
    for (const r of records) if (r.pkg) pkgs.add(r.pkg);
    void shellInstall.sources([...pkgs].sort()).then((s) => { if (s || !pkgs.size) sources.set(s); });
  }, sources.get() ? 250 : 0);
}
