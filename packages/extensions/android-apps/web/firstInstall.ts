/**
 * Which apps went onto a phone for the first time ever — pure, the ground of *installing is the yes*
 * (`appSwitch.ts`). "Ever" is any phone in the desktop's log: a second phone installing an app whose switch
 * somebody turned off on the first must not turn it on again, and the first run after this came must not turn on
 * a thing for what was already there.
 */
import type { InstallLogEntry } from "../shared/wire.mts";

interface Rec { install?: string; installedAt?: number; pkg?: string; pkgAsks?: boolean; item: { src?: string } }

/** `seen` null = the first run: everything known now is old. */
export function firstInstalls(records: readonly Rec[], log: readonly InstallLogEntry[], seen: readonly string[] | null): { first: string[]; seen: string[] } {
  const on = records.filter((r) => r.install === "installed" && r.pkg);
  const known = new Set(seen ?? []);
  const first: string[] = [];
  for (const r of on) {
    const pkg = r.pkg ?? "";
    if (known.has(pkg)) continue;
    known.add(pkg);
    if (seen === null || r.pkgAsks || r.item.src) continue;
    // The log may already hold this very install: only an EARLIER one makes it not the first.
    const before = log.some((e) => e.pkg === pkg && e.outcome === "installed" && (r.installedAt === undefined || (e.at ?? e.reportedAt) < r.installedAt - 1000));
    if (!before) first.push(pkg);
  }
  if (seen === null) for (const e of log) if (e.outcome === "installed") known.add(e.pkg);
  return { first, seen: [...known] };
}
