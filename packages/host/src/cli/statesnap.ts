/**
 * The state snapshot `<slug> update` takes before it switches versions, and the
 * restore `--rollback` puts back (docs/notes/distribution.md, "Self-update").
 *
 * Why: a newer host may convert its stores on first boot (`intents.json`'s
 * `schema`, a moved file). Rolling the CODE back alone then leaves the older
 * host facing files it does not understand — at best read-only
 * (`intents/disk.ts`), at worst a store it starts empty. So the update copies
 * the state dir's top-level stores aside, keyed by the version being LEFT, and
 * a rollback to that version restores them.
 *
 * What is copied: the regular files directly in the state dir ending `.json`,
 * `.jsonl` or `.bak` — the stores. Never a `.corrupt-*` copy (evidence, kept
 * where it is), a `.tmp` file, a dot-file, a symlink or a subdirectory (logs,
 * screen archives: not converted, and large).
 *
 * A restore never deletes: what it replaces is MOVED into
 * `<state dir>/.before-rollback-<ts>/` first, so the work done on the newer
 * version is still on disk for a person to look at.
 *
 * Filesystem only (and `jsonstore.ts` for the one JSON it writes), so
 * `selfupdatestate.test.mjs` drives it on temp dirs.
 */
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { writeJsonAtomic } from "../jsonstore.js";

/** Is `name` one of the stores a snapshot carries? */
export function isSnapshotFile(name: string): boolean {
  // A NAME, never a path: `snapshot.json` is read back by `--rollback`, and a
  // hand-edited entry with a separator in it would copy outside the state dir.
  if (name.includes("/") || name.includes("\\") || name.includes("\0")) return false;
  if (name.startsWith(".") || name.includes(".corrupt-") || name.endsWith(".tmp")) return false;
  return /\.(json|jsonl|bak)$/.test(name);
}

/**
 * Stores a rollback must NEVER put back, however old the snapshot: they hold who
 * may connect and what was already delivered, and the snapshot can be weeks old
 * (the previous version stays installed until the next update). Restoring them
 * would bring back a revoked phone's token or an old LAN password, a rotated
 * update/TLS key, and acks/intents/deliveries that let a prompt run twice.
 * They are neither copied into a snapshot nor moved aside or replaced by a restore.
 */
export const NEVER_RESTORE: ReadonlySet<string> = new Set([
  "auth.json", "devices.json", "update-key.json", "lan-tls.json", "lan-identity.json",
  // The certificate a laptop's browser trusts on the LAN and the leaf pin the phones pin (public bytes
  // only, but `lan-cert remove`/`issue` rotate it on purpose): an old copy would revive a removed or
  // replaced trust anchor and pin.
  "lan-browser.json",
  "acks.json", "intents.json", "intents-archive.jsonl", "sent.json", "deliveries.json", "peer-jobs.json",
  // Who else may connect (a revoked peer's token, the kids' device PIN), push
  // delivery (subscriptions and the key they were made with, which must stay
  // a pair), the at-most-once list of follow-up launches, and the latches a
  // person set on purpose: the emergency halt (absent reads as OFF, so a restore
  // would lift one nobody lifted), the force-a-tap rules and the wait before new versions.
  "peers.json", "passive-pin.json", "push-subs.json", "apns-subs.json", "vapid.json", "followup-launched.json", "halt.json", "askrules.json", "update-wait.json",
  // Which prompt pad notes were moved into the backlogs, and the notes as they came (`padmove.ts`): an old copy
  // forgets moves whose rows are in the never-restored store above, and the raw words of the newest ones.
  "pad-moves.json", "pad-archive.jsonl", "pad-archive.1.jsonl",
]);

/**
 * Never-restored stores with a `schema` gate: a newer host converts them on first
 * boot, and the older code then holds the file read-only (`intents/disk.ts`).
 * Putting an old copy back would undo the conversion but also re-run delivered
 * work, so the restore keeps the file and SAYS it (`RestoreResult.newerSchema`);
 * the snapshot records the schema the older host wrote (`SnapshotMeta.schemas`).
 */
const SCHEMA_GATED: readonly string[] = ["intents.json"];

function schemaOf(file: string): number | null {
  try {
    const v = (JSON.parse(readFileSync(file, "utf8")) as { schema?: unknown })?.schema;
    return typeof v === "number" ? v : null;
  } catch { return null; }
}

/** Is `name` a store a restore leaves alone (also its `.bak` twin)? */
export function isNeverRestored(name: string): boolean {
  return NEVER_RESTORE.has(name.replace(/\.bak$/, ""));
}

export const SNAPSHOT_META = "snapshot.json";

export interface SnapshotMeta {
  from: string; to: string; at: number; stateDir: string; files: string[];
  /** The `schema` of each schema-gated never-restored store as the version being left wrote it. */
  schemas?: Record<string, number>;
}

/**
 * Copy `stateDir`'s stores into `snapDir`, replacing an older snapshot there.
 * Built in a sibling tmp dir and renamed into place, so a half-copied snapshot
 * never sits under the real name. Throws on failure (the caller refuses the
 * update: no snapshot, no switch). A state dir that does not exist yet is an
 * empty snapshot, not a failure.
 */
export function snapshotState(stateDir: string, snapDir: string, meta: { from: string; to: string }, now = Date.now()): SnapshotMeta {
  const parent = dirname(snapDir);
  mkdirSync(parent, { recursive: true });
  const tmp = join(parent, `.tmp-${basename(snapDir)}-${process.pid}`);
  rmSync(tmp, { recursive: true, force: true });
  // 0700: the stores include auth.json and the device ledger (0600 each, which
  // `copyFileSync` keeps), and the directory should say the same.
  mkdirSync(tmp, { recursive: true, mode: 0o700 });
  try {
    const files: string[] = [];
    const schemas: Record<string, number> = {};
    let names: string[] = [];
    try { names = readdirSync(stateDir); } catch { names = []; }
    for (const name of names.sort()) {
      if (!isSnapshotFile(name)) continue;
      const src = join(stateDir, name);
      if (isNeverRestored(name)) {
        const sc = SCHEMA_GATED.includes(name) && lstatSync(src).isFile() ? schemaOf(src) : null;
        if (sc !== null) schemas[name] = sc;
        continue;
      }
      if (!lstatSync(src).isFile()) continue;
      copyFileSync(src, join(tmp, name));
      files.push(name);
    }
    const full: SnapshotMeta = { ...meta, at: now, stateDir, files, ...(Object.keys(schemas).length ? { schemas } : {}) };
    writeJsonAtomic(join(tmp, SNAPSHOT_META), full, { space: 2, newline: true });
    rmSync(snapDir, { recursive: true, force: true });
    renameSync(tmp, snapDir);
    return full;
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}

/** The snapshot's description, or null when `snapDir` holds none. */
export function readSnapshot(snapDir: string): SnapshotMeta | null {
  try {
    const m = JSON.parse(readFileSync(join(snapDir, SNAPSHOT_META), "utf8")) as SnapshotMeta;
    return Array.isArray(m?.files) ? m : null;
  } catch { return null; }
}

/**
 * Remove the never-restored stores from an EXISTING snapshot (one taken before the
 * list grew, or by an older version's `snapshotState`), and from its `files`, so
 * that no stale copy of them can be put back by anyone's restore. (The older version's
 * `--restore-state` has no list and would move the LIVE ones aside: `rollback()` therefore
 * never hands the restore to it, it prints the command of the version just left.) A schema-gated store's schema is kept in `schemas` first. Returns the
 * snapshot as it is now, or null when `snapDir` holds none.
 */
export function scrubSnapshot(snapDir: string): SnapshotMeta | null {
  const meta = readSnapshot(snapDir);
  if (!meta) return null;
  const schemas: Record<string, number> = { ...(meta.schemas ?? {}) };
  let changed = false;
  let names: string[] = [];
  try { names = readdirSync(snapDir); } catch { names = []; }
  for (const name of names) {
    if (!isSnapshotFile(name) || !isNeverRestored(name)) continue;
    const p = join(snapDir, name);
    if (SCHEMA_GATED.includes(name) && !(name in schemas)) {
      const sc = schemaOf(p);
      if (sc !== null) schemas[name] = sc;
    }
    rmSync(p, { force: true });
    changed = true;
  }
  const files = meta.files.filter((n) => !isNeverRestored(n));
  if (files.length !== meta.files.length) changed = true;
  if (Object.keys(schemas).length !== Object.keys(meta.schemas ?? {}).length) changed = true;
  if (!changed) return meta;
  const next: SnapshotMeta = { ...meta, files, ...(Object.keys(schemas).length ? { schemas } : {}) };
  writeJsonAtomic(join(snapDir, SNAPSHOT_META), next, { space: 2, newline: true });
  return next;
}

export interface RestoreResult {
  restored: string[]; keptIn: string | null; at: number;
  /** Schema-gated stores a newer host converted: kept as they are, so the older host holds them read-only. */
  newerSchema: { name: string; now: number; then: number }[];
}

/** One sentence for `newerSchema`, or "" when it is empty. */
export function newerSchemaNote(r: Pick<RestoreResult, "newerSchema">): string {
  if (!r.newerSchema.length) return "";
  return `; ${r.newerSchema.map((n) => `${n.name} (format ${n.now}, this version knows ${n.then})`).join(", ")} stays as the newer version left it, so scheduled and queued work is read-only here until the host is updated again`;
}

/**
 * Put `snapDir`'s stores back into `stateDir`. Every file the snapshot carries,
 * and every store the state dir holds now that the snapshot does NOT (a file
 * the newer version created), is first moved into `.before-rollback-<ts>/`.
 * Run only with the host STOPPED: a running host flushes its stores on exit
 * and would write the newer state straight back over the restore.
 */
export function restoreState(stateDir: string, snapDir: string, now = Date.now()): RestoreResult {
  const meta = readSnapshot(snapDir);
  if (!meta) throw new Error(`no state snapshot in ${snapDir}`);
  mkdirSync(stateDir, { recursive: true });
  const keptIn = join(stateDir, `.before-rollback-${new Date(now).toISOString().replace(/[:.]/g, "-")}`);
  let moved = 0;
  let names: string[] = [];
  try { names = readdirSync(stateDir); } catch { names = []; }
  for (const name of names) {
    if (!isSnapshotFile(name) || isNeverRestored(name)) continue;
    const p = join(stateDir, name);
    if (!lstatSync(p).isFile()) continue;
    mkdirSync(keptIn, { recursive: true, mode: 0o700 });
    renameSync(p, join(keptIn, name));
    moved++;
  }
  const restored: string[] = [];
  for (const name of meta.files) {
    if (!isSnapshotFile(name) || isNeverRestored(name)) continue; // a hand-edited meta never names anything else
    const src = join(snapDir, name);
    if (!existsSync(src)) continue;
    copyFileSync(src, join(stateDir, name));
    restored.push(name);
  }
  const newerSchema: RestoreResult["newerSchema"] = [];
  for (const name of SCHEMA_GATED) {
    const then = meta.schemas?.[name] ?? schemaOf(join(snapDir, name));
    const cur = then === null || then === undefined ? null : schemaOf(join(stateDir, name));
    if (then !== null && then !== undefined && cur !== null && cur > then) newerSchema.push({ name, now: cur, then });
  }
  return { restored, keptIn: moved ? keptIn : null, at: meta.at, newerSchema };
}
