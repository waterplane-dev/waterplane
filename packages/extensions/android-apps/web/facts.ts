/**
 * The desktop's half of every app (`readiness`): which repo builds it, its newest APK, its buttons, its rule.
 * One store for every reader (the list, the launcher's count, a build's line), so no two of them can disagree.
 * The read walks every repo on the desktop: it is joined while one is out, and a plain reconnect asks again only
 * after `FRESH_MS`. A thing that changes the answer (a build ended, a file arrived, a rule saved) forces it.
 */
import { core, pluginClient } from "@waterplane/sdk";
import type { AndroidAppsMethods, ReadinessReply } from "../shared/wire.mts";
import { facts, loadCachedLog, setFacts } from "./state.ts";

const client = pluginClient<AndroidAppsMethods>("android-apps");
const FRESH_MS = 10 * 60_000;

/** The read under way. `old` = something changed after it had begun: its answer may be from before, so it is not used. */
let reading: { answer?: Promise<ReadinessReply>; old: boolean } | null = null;

/** Read them now. Throws the desktop's sentence (`useRemoteResource`'s shape). */
export function readFacts(): Promise<ReadinessReply> {
  loadCachedLog();
  if (reading?.answer) return reading.answer;
  const mine = reading = { old: false } as NonNullable<typeof reading>;
  return mine.answer = readUntilFresh(mine).finally(() => { reading = null; });
}
async function readUntilFresh(mine: { old: boolean }): Promise<ReadinessReply> {
  for (;;) {
    mine.old = false;
    const r = await client.read("readiness", undefined);
    if (mine.old) continue;
    if (!r.ok) throw new Error(r.error);
    setFacts(r.result.apps);
    if (mine.old) continue; // asked for again by a reader of this very answer
    return r.result;
  }
}

/** A repo's rule was just saved from here: said at once, the desktop's own answer follows (`refreshFacts(true)`). */
export function noteAppsRule(repoDir: string, on: boolean): void {
  const had = facts.get().apps;
  if (had) setFacts(had.map((f) => (f.repoDir === repoDir ? { ...f, autoPull: { ...f.autoPull, apps: on } } : f)));
}

/** Read them in the background where they are old, or at once with `force`. Says nothing: the screen shows its own state. */
export function refreshFacts(force = false): void {
  if (core().conn.status !== "open") return;
  if (!force && Date.now() - facts.get().at < FRESH_MS) return;
  if (force && reading) reading.old = true;
  void readFacts().catch(() => undefined);
}
