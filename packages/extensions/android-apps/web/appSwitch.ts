/**
 * **"Updates by itself": one switch per app, kept in two places** — this phone's allow-list (synced, so it is
 * the answer on every phone) and the repo's own "fetch the apps" rule on the desktop. It reads as on only when
 * both hold (`appList.ts` `auto`), and this file is the one writer of both together.
 *
 * It also holds the rule *installing is the yes*: the first time an app goes onto a phone from here, its switch
 * comes on. Never for an app that was installed anywhere before (`firstInstalls`): those were there when the
 * switch was a decision of its own, and one card asks about them once.
 */
import { createStore, setInstallAllow, setRepoApps, shellInstall, type InstallCaps } from "@waterplane/sdk";
import { isPlayBuild } from "@waterplane/shared";
import { repoFetches, type AppRecord, type AppRow } from "./appList.ts";
import { firstInstalls } from "./firstInstall.ts";
import type { InstallLogEntry } from "../shared/wire.mts";
import { noteAppsRule, refreshFacts } from "./facts.ts";
import { facts, mem } from "./state.ts";

/** Repos whose rule must also change for these apps. */
const reposToOpen = (rows: readonly AppRow[]): string[] =>
  [...new Set(rows.filter((r) => r.facts && !repoFetches(r.facts)).map((r) => r.facts?.repoDir ?? "").filter(Boolean))];

/** Can this switch-on be done with no desktop? False = the repo's rule has to change too. */
export const needsDesktop = (rows: readonly AppRow[]): boolean => reposToOpen(rows).length > 0;

/** Switch these apps on. False = the desktop did not take a repo's rule: those apps stay off. */
export async function switchOn(rows: readonly AppRow[]): Promise<boolean> {
  const refused = new Set<string>();
  for (const dir of reposToOpen(rows)) {
    if (await setRepoApps(dir, true) === "unsent") refused.add(dir); else noteAppsRule(dir, true);
  }
  const on = rows.filter((r) => r.pkg && !refused.has(r.facts?.repoDir ?? "")).map((r) => r.pkg ?? "");
  decided(on);
  // Read after the waiting: the desktop may have taken seconds, and another switch may have been turned meanwhile.
  if (on.length) setInstallAllow([...new Set([...shellInstall.allowed(), ...on])]);
  refreshFacts(true);
  return refused.size === 0;
}

/** Switch one app off. Its repo stops fetching apps only where no other app of that repo is on; the file rule is left alone. */
export function switchOff(row: AppRow, all: readonly AppRow[]): void {
  if (!row.pkg) return;
  decided([row.pkg]);
  setInstallAllow(shellInstall.allowed().filter((p) => p !== row.pkg));
  const dir = row.facts?.repoDir;
  const others = all.some((r) => r.key !== row.key && r.auto && r.facts?.repoDir === dir);
  if (dir && row.facts?.autoPull.apps && !others) void setRepoApps(dir, false).then((r) => { if (r !== "unsent") noteAppsRule(dir, false); refreshFacts(true); });
}

/** Apps the one-time card must not ask about (again). */
export const decidedApps = (): string[] => mem.read<string[]>("decided", []);
export function decided(pkgs: readonly string[]): void {
  mem.write("decided", [...new Set([...decidedApps(), ...pkgs])]);
}

/** Being switched on right now. */
const switching = new Set<string>();
/** Apps no repo was named for, with the facts held when the desktop was asked about them (once): other facts are its answer. */
const askedFor = new Map<string, unknown>();
/** First installs whose switch is still to come on: the one-time card does not ask about those. */
export const settling = createStore<readonly string[]>([]);
/** A desktop that will not take the rule is not asked for ever: this often per page, then at the next start. */
const tried = new Map<string, number>();
const TRIES = 3;

/**
 * After every change of a download, the log, the repos' facts or the link: an app that went on for the first time
 * ever gets its switch on. It counts as seen only once that WORKED (or the person decided): a desktop that is away
 * at that moment, or that has not listed the repo yet, must not turn "installing is the yes" into a no.
 */
export function noteInstalls(x: { records: readonly AppRecord[]; log: readonly InstallLogEntry[]; caps: InstallCaps; rows: readonly AppRow[]; online: boolean }): void {
  const seen = mem.read<string[] | null>("seenInstalled", null);
  const r = firstInstalls(x.records, x.log, seen);
  const open = isPlayBuild(x.caps) ? [] : r.first.filter((p) => !decidedApps().includes(p));
  const later = new Set<string>();
  const now: AppRow[] = [], alone: string[] = [];
  for (const pkg of open) {
    const row = x.rows.find((o) => o.pkg === pkg);
    if (!row || row.asks || (row.auto && row.facts)) continue;
    later.add(pkg);
    // Which repo it comes from is not known yet, so neither is the rule that has to change with the switch.
    if (!row.facts) {
      if (askedFor.has(pkg)) { if (!row.auto && askedFor.get(pkg) !== facts.get()) alone.push(pkg); }
      else if (x.online) { askedFor.set(pkg, facts.get()); refreshFacts(true); }
    }
    else if (!switching.has(pkg) && (x.online || !needsDesktop([row])) && (tried.get(pkg) ?? 0) < TRIES) now.push(row);
  }
  const wait = [...later].filter((p) => (tried.get(p) ?? 0) < TRIES);
  if (wait.join() !== settling.get().join()) settling.set(wait);
  const settled = r.seen.filter((p) => !later.has(p));
  if (settled.length !== (seen?.length ?? -1)) mem.write("seenInstalled", settled);
  // Asked, and no repo builds it (an exported game): on without a rule. It stays unsettled, so a repo named later still gets its rule.
  if (alone.length) setInstallAllow([...new Set([...shellInstall.allowed(), ...alone])]);
  for (const row of now) {
    const pkg = row.pkg ?? "";
    switching.add(pkg);
    tried.set(pkg, (tried.get(pkg) ?? 0) + 1);
    void switchOn([row]).then((ok) => { if (ok) mem.write("seenInstalled", [...new Set([...mem.read<string[]>("seenInstalled", []), pkg])]); }).finally(() => switching.delete(pkg));
  }
}
