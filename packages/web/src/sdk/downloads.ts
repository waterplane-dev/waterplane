/**
 * The phone's downloads and the per-repo auto-download rules, for an extension's web half
 * (`@waterplane/sdk`). Read-only over the download records and their bytes (the extension never writes one); the
 * rules are the top-level `pullRules.ts` store — `sdk/` may not import `features/pull` — and its two
 * writes (`enableBuilds`, `setRepoApps`) are that module's own bodies.
 */
import { useEffect, useState } from "react";
import type { AutoPullConfig } from "@waterplane/shared";
import { autoPull, pulls, setAutoPull, type PullRecord } from "../pull.ts";
import { cfgs, enableBuildsRule, setAppsRule } from "../pullRules.ts";
import { nativeShareSupported, shareFromDownloads } from "../nativeSave.ts";
import { bgFetch } from "../webapi/webapiFetch.ts";
import { core } from "../core/api.ts";
import { useStore } from "./store.ts";

export type { PullRecord };

/** Every download record on this phone, newest first, re-rendering as they change. */
export function usePullRecords(): PullRecord[] {
  const [records, setRecords] = useState<PullRecord[]>(() => pulls.list());
  useEffect(() => pulls.subscribe(setRecords), []);
  return records;
}

/** The same records outside React — for a `boot` that must hear every change with no sheet mounted
 *  (`App.tsx` returns early once per overlay). Called with the current list at once, then on every
 *  change; returns the unsubscribe. */
export function watchPullRecords(fn: (records: PullRecord[]) => void): () => void {
  return pulls.subscribe(fn);
}

/**
 * The bytes of a finished download, by its record's `item.id`, while this phone still holds them inside the app; null once
 * they are gone (saved out to the phone's own folder and dropped here, or evicted by age). Never asks the desktop: the URL is
 * a blob's or the shell's mapping of its own file.
 */
export async function pullBytes(id: string): Promise<Blob | null> {
  const url = await pulls.objectUrl(id);
  if (!url) return null;
  try {
    const r = await bgFetch(url);
    return r.ok ? await r.blob() : null;
  } catch {
    return null; // dropped between the look and the read
  } finally {
    if (url.startsWith("blob:")) URL.revokeObjectURL(url);
  }
}

/** Can this phone's app open the share menu for a saved file? False in a browser, and in an app from before it could. */
export const canShareSaved = (): boolean => nativeShareSupported();
/**
 * The phone's own share menu with the file of a finished download, as it lies in Downloads. "gone": it is not there any more.
 * "opened" says that the menu came up, not that anything was sent. THROWS a sentence when it did not open.
 */
export async function shareSaved(r: PullRecord): Promise<"opened" | "gone"> {
  const name = r.savedTo?.split("/").pop() || r.item.name;
  return shareFromDownloads(name, r.item.size || r.received);
}

/** Stop a download on its way, by its record's `item.id`: what arrived is kept, and the next tap on it goes on from there. */
export function stopFetch(id: string): void {
  pulls.pause(id);
}

/** The repos' auto-download rules as the host last said them (or this phone just saved them). */
export const pullRules = {
  /** One repo's rule (keyed by worktree path); undefined until the host has answered `pull.get`. */
  use(repoDir: string): AutoPullConfig | undefined {
    // A hook: called at a component's top level, like any other.
    return useStore(cfgs).get(repoDir);
  },
  /** Has the host answered for this repo? Until then a tap must not write its rule. */
  known(repoDir: string): boolean {
    return cfgs.get().has(repoDir);
  },
  /** Ask the host for a repo's rule (an answer lands in the store); false with no connection. */
  ask(repoDir: string): boolean {
    return core().conn.trySend({ t: "pull.get", repoDir });
  },
};

/** Turn a repo's auto-download on for its builds, keeping the rest of the rule; `done` is the receipt.
 *  A rule this phone has not read yet is asked for and the tap says to come back — never a default
 *  written over typed patterns. */
export function enableBuilds(repoDir: string, done: string): "asked" | "saved" | "unsent" {
  const c = core();
  return enableBuildsRule(repoDir, done, c.conn, c.say.toast);
}

/** Fetch a repo's apps by themselves, or stop: only the rule's `apps` switch, everything else it says is kept. Silent. */
export function setRepoApps(repoDir: string, on: boolean): Promise<"saved" | "same" | "unsent"> {
  return setAppsRule(repoDir, on, (frame) => core().conn.trySend(frame));
}

/** This phone's own switch over everything that comes by itself (`pull.auto`, never synced). */
export const phoneDownloads = {
  use(): boolean {
    const [on, setOn] = useState(() => autoPull());
    useEffect(() => pulls.subscribe(() => setOn(autoPull())), []);
    return on;
  },
  on: (): boolean => autoPull(),
  set: (on: boolean): void => setAutoPull(on),
};

/** A repo's APK onto this phone, inside the app only (not saved out to Downloads, no toast); the record's id. A second call
 *  resumes the same transfer, and one that is already here is left as it is. */
export function fetchBuild(f: { repoId: string; repoName?: string; repoDir?: string; relPath: string; name: string; size?: number; mtime?: number }): string {
  if (!/\.apk$/i.test(f.name) || !/\.apk$/i.test(f.relPath)) throw new Error("fetchBuild fetches app files only");
  return pulls.addLocal(f);
}
