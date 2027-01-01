/**
 * The per-repo auto-download rules, as the host last said them (`pull.config`)
 * or as this phone just saved them. Top-level, not in `features/pull`, because
 * two owners write them: the Downloads feature and the Android apps extension's
 * "updates by itself" switch, and `sdk/` may not import a feature. `features/pull/{store,actions}.ts` re-export these names.
 */
import type { AutoPullConfig } from "@waterplane/shared";
import { createStore } from "./sdk/store.ts";
import { mapWith } from "./sdk/hooks.ts";

/** Per-repo rules, keyed by worktree path (filled in as the host answers). */
export const cfgs = createStore<Map<string, AutoPullConfig>>(new Map());

export function putCfg(repoDir: string, config: AutoPullConfig): void {
  cfgs.set((prev) => mapWith(prev, repoDir, config));
}

/** The two socket verbs `enableBuildsRule` needs (core's `conn.liveAsk` / `conn.liveSend`). */
export interface RuleConn {
  liveAsk(frame: { t: "pull.get"; repoDir: string }, blocked?: string): boolean;
  liveSend(frame: { t: "pull.save"; repoDir: string; config: AutoPullConfig }, done: string, blocked?: string): boolean;
}

/**
 * The rule with the repo's APPS switched and everything the person typed kept: the apps' own field
 * where the desktop knows it (`AutoPullConfig.apps`, always sent by one that does). An older desktop
 * has one switch for files and apps: ON turns that on, OFF leaves it alone, because turning it off
 * would stop the files too.
 */
export function withApps(cur: AutoPullConfig, on: boolean): AutoPullConfig {
  if (cur.apps !== undefined) return cur.apps === on ? cur : { ...cur, apps: on };
  return on && !(cur.enabled && cur.builds) ? { ...cur, enabled: true, builds: true } : cur;
}

/**
 * Have a repo's apps come to the phone. **Never write defaults over a rule nobody has read** — its
 * patterns are typed words — so a rule this phone has not been told yet is ASKED for and the tap
 * says to come back. For the set-up offers, which read the rule while their row is up; the Android
 * apps screen waits for the answer itself (`setAppsRule`).
 */
export function enableBuildsRule(repoDir: string, done: string, conn: RuleConn, toast: (m: string) => void): "asked" | "saved" | "unsent" {
  const cur = cfgs.get().get(repoDir);
  if (!cur) {
    conn.liveAsk({ t: "pull.get", repoDir }, "no connection — the rule lives on the desktop");
    toast("reading this repo's download rule — tap again in a moment");
    return "asked";
  }
  const config = withApps(cur, true);
  putCfg(repoDir, config);
  return conn.liveSend({ t: "pull.save", repoDir, config }, done, "no connection — the rule lives on the desktop and was not saved")
    ? "saved" : "unsent";
}

/** How long `setAppsRule` waits for the desktop to say the rule. */
const RULE_WAIT_MS = 8_000;

/**
 * The same write, both ways, waiting for the desktop's rule instead of asking for a second tap. The rule is
 * ALWAYS asked for first, also where this phone holds one: it is saved back whole, and the patterns in an old
 * copy may be missing what somebody typed on another phone since.
 * Silent: the caller's screen says how it went. `unsent` = no connection or no answer, nothing changed here
 * either; `same` = the rule already said so.
 */
export async function setAppsRule(repoDir: string, on: boolean, send: (frame: { t: "pull.get"; repoDir: string } | { t: "pull.save"; repoDir: string; config: AutoPullConfig }) => boolean, waitMs = RULE_WAIT_MS): Promise<"saved" | "same" | "unsent"> {
  const held = cfgs.get().get(repoDir);
  const cur = await new Promise<AutoPullConfig | undefined>((done) => {
    const stop = (v?: AutoPullConfig) => { clearTimeout(timer); off(); done(v); };
    const timer = setTimeout(() => stop(), waitMs);
    // Every answer is an object of its own, so one that says the same is still told apart from the copy held.
    const off = cfgs.subscribe(() => { const v = cfgs.get().get(repoDir); if (v && v !== held) stop(v); });
    if (!send({ t: "pull.get", repoDir })) stop();
  });
  if (!cur) return "unsent";
  const config = withApps(cur, on);
  if (config === cur) return "same";
  if (!send({ t: "pull.save", repoDir, config })) return "unsent";
  putCfg(repoDir, config);
  return "saved";
}
