/**
 * The demo's answers for this extension's host methods (`registerDemoPlugin("android-apps", …)` in
 * `index.ts`, `always: true`: the demo desktop lists this builtin as on, so the screen answers in
 * every demo, not only under `?demoPlugins`). Pure data, relative to the (frozen) demo clock. Every
 * name is the demo's own fiction (`todo-garden`, a "Pixel 8").
 *
 *  - `readiness`: three repos that build an app: one with a newer build, one never installed, one never built.
 *  - `log`: three installs of todo-garden on another phone, the "Pixel 8" (its page's version list).
 *  - `report`: a receipt that keeps nothing — the demo desktop stores no records.
 */
import type { PluginView } from "@waterplane/shared";
import type { AppRepoFacts, InstallLogDoc, ReadinessReply, ReportReply } from "../shared/wire.mts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MIN = 60_000;

export function demoLog(now: number): InstallLogDoc {
  const ago = (ms: number) => now - ms;
  const base = { deviceId: "dev-pixel", deviceName: "Pixel 8", deviceModel: "Pixel 8", pkg: "app.todogarden.debug", label: "todo-garden", file: "todo-garden-debug.apk", repo: "todo-garden" };
  return {
    entries: [
      { ...base, key: "dev-pixel:pu-apk3:1", reportedAt: ago(26 * HOUR) + 4_000, pullId: "pu-apk3", version: "0.4.1", code: 42, outcome: "installed", auto: true, at: ago(26 * HOUR) },
      { ...base, key: "dev-pixel:pu-apk2:1", reportedAt: ago(3 * DAY) + 4_000, pullId: "pu-apk2", version: "0.4.0", code: 41, outcome: "failed", error: "Not enough storage on the device", auto: false, at: ago(3 * DAY) },
      { ...base, key: "dev-pixel:pu-apk1:1", reportedAt: ago(3 * DAY - 10 * MIN) + 4_000, pullId: "pu-apk1", version: "0.4.0", code: 41, outcome: "installed", auto: false, at: ago(3 * DAY - 10 * MIN) },
    ],
    devices: [{ id: "dev-pixel", name: "Pixel 8", model: "Pixel 8", lastAt: ago(26 * HOUR), installs: 2, failures: 1 }],
    total: 3,
  };
}

export function demoFacts(now: number): AppRepoFacts[] {
  const app = (id: string, name: string, pkg: string, apk: { file: string; ago: number; size: number } | null): AppRepoFacts => {
    const newest = apk ? { rel: `.claude/outbox/${apk.file}`, mtime: now - apk.ago, size: apk.size } : undefined;
    return {
      repoId: id, repoName: name, repoDir: `~/dev/${name}`, pkg, module: "app/build.gradle", targetSdk: 36, key: "desktop",
      apks: apk ? 1 : 0, ...(newest ? { newestApk: newest } : {}), newestApks: newest ? [newest] : [],
      builds: [{ id: "apk", name: "Debug APK", apk: true }], autoPull: { enabled: true, builds: true, maxBytes: 0, newestMatches: !!apk, apps: true },
    };
  };
  return [
    app("r1", "todo-garden", "app.todogarden.debug", { file: "todo-garden-debug.apk", ago: 2 * HOUR, size: 8_400_000 }),
    app("r2", "pocket-notes", "app.pocketnotes", { file: "pocket-notes-debug-1.2.0.apk", ago: 20 * HOUR, size: 5_100_000 }),
    app("r3", "trail-log", "app.traillog", null),
  ];
}

/** The whole `PluginCallResult` per method, as `registerDemoPlugin` takes it. */
export const demoCalls: Record<string, (args: unknown) => unknown> = {
  readiness: () => ({ ok: true, result: { at: Date.now(), apps: demoFacts(Date.now()) } satisfies ReadinessReply }),
  log: () => ({ ok: true, result: demoLog(Date.now()) }),
  report: () => ({ ok: true, result: { n: 3, at: Date.now(), kept: false } satisfies ReportReply }),
};

/** The demo desktop's `plugin.list` row: on and active, as on a desktop whose repo builds an Android
 *  app (the demo's `todo-garden` does). The manifest words are `waterplane-plugin.json`'s. */
export const demoListed: PluginView = {
  manifest: {
    id: "android-apps", name: "Android apps", version: "0.1.0", apiVersion: "2.9", optional: true, autoOn: "androidRepo",
    description: "Your repos' Android apps on this phone: build, download and install each one, and the history of what installed itself where. On by itself when a repo here builds an Android app.",
  },
  source: "builtin", builtin: true, enabled: true, state: "active", values: {},
  auto: { state: "on", why: "a repo here builds an Android app" },
};
