/**
 * The android-apps extension's host half: the methods the phone's Apps sheet calls
 * (`shared/wire.mts`) over the install-log store and core's `repoApps()` facts. Contributed through
 * the same `HostPluginApi` an external plugin gets.
 *
 * Spends nothing; no poller. The transport is the generic plugin channel with its caps in mind
 * (architecture section 4): `report` arrives in idempotent chunks and answers `{ n, at, kept }` (`kept: false` while the store is read-only or its file is unreadable); the only
 * push is the `changed` ping `{ n, at }` after a chunk changed the log (phones then call `log` — a
 * pull); `log` is the one large reply and is trimmed oldest-first under 480 KB.
 */
import { join } from "node:path";
import { handleAll, type HostPluginApi } from "@waterplane/shared";
import { PUSH_CHANGED, type AndroidAppsMethods, type ChangedPush, type InstallReporter } from "../shared/wire.mjs";
import { deviceKey, InstallLogStore, type InstallLogOpts } from "./installlog.mjs";
import { readiness } from "./readiness.mjs";

export { deviceKey, InstallLogStore, WRITE } from "./installlog.mjs";

const deviceOf = (v: unknown): InstallReporter => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  // The id is cleaned here once, the way `shared/wire.mts` cleans it for a row, so the claim in `bind` and the
  // rows `report` writes are keyed on the same string: a padded copy of another phone's id is that id.
  return { id: typeof o.id === "string" ? deviceKey(o.id) : "", name: typeof o.name === "string" ? o.name : undefined, model: typeof o.model === "string" ? o.model : undefined };
};

/** Wire a store to `api`'s methods. Exported so the tests drive the real handlers. */
export function serve(api: Pick<HostPluginApi, "handle" | "push" | "repoApps" | "devicePaired">, store: InstallLogStore, now: () => number = Date.now): () => void {
  const refusedPairs = new Set<string>();
  return handleAll<AndroidAppsMethods>(api, {
    readiness: () => readiness(api, now),
    log: () => store.doc(),
    report: (a, caller) => {
      // A passive (kids') device reaches a plugin only while unlocked and must not write the install log.
      if (caller?.scope === "passive") throw new Error("a passive device cannot report installs");
      const args = (a ?? {}) as { device?: unknown; entries?: unknown };
      const rows = Array.isArray(args.entries) ? args.entries : [];
      const device = deviceOf(args.device);
      // The id is the phone's own pick; the caller's authenticated device id says who may use it, and the
      // host's ledger (`devicePaired`, 2.17) says when the device that claimed it is gone.
      if (!store.bind(device.id, caller?.deviceId ?? null, (id) => api.devicePaired(id))) {
        // The phone swallows the refusal, so the desktop says it once per pair: a phone paired again without
        // its old token has two rows until the old one is revoked (Settings -> Devices).
        const who = `${device.id}\u0000${caller?.deviceId ?? ""}`;
        if (!refusedPairs.has(who)) {
          if (refusedPairs.size >= 64) refusedPairs.clear();
          refusedPairs.add(who);
          console.warn(`android-apps: installs from "${caller?.deviceName ?? "a device"}" were refused: its device id ${device.id.slice(0, 8)}… was reported by another paired device. If that is the same phone paired again, revoke its older entry in Settings -> Devices.`);
        }
        throw new Error("that device id was reported by another paired device");
      }
      const changed = store.report(device, rows);
      const kept = store.saves;
      const n = store.count();
      if (changed.added || changed.updated) {
        const ping: ChangedPush = { n, at: now() };
        const refused = api.push(PUSH_CHANGED, ping);
        // `push` answers a refusal as a STRING, it does not throw: say it, or phones never hear.
        if (typeof refused === "string") console.warn(`android-apps: the changed ping was refused: ${refused}`);
      }
      return { n, at: now(), kept };
    },
  });
}

let off: (() => void) | null = null;
let store: InstallLogStore | null = null;

export async function activate(api: HostPluginApi, opts: InstallLogOpts = {}): Promise<void> {
  store = new InstallLogStore(join(api.stateDir, "installs.json"), opts);
  off = serve(api, store);
}

export function deactivate(): void {
  off?.();
  off = null;
  store?.flush();
  store = null;
}

/** The daemon is exiting: flush synchronously, whether or not the extension is still switched on. */
export function shutdown(): void {
  store?.flush();
}
