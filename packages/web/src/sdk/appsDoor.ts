/**
 * `FeatureManifest.appsDoor`: how core opens the screen an extension owns for this phone's own apps,
 * without importing the extension or naming its sheet id (docs/notes/android-apps-architecture.md §5).
 * Core reads it only through `useAppsDoor()`/`appsDoor()` (`extensions.ts`), which answer null while
 * no extension declaring one is switched on — then the caller takes its OFF state: omit the control
 * (an omitted prop is `undefined`, never a no-op function), or say why in words; never a grey control.
 */
import type { ComponentType } from "react";
import type { BuildRun, RepoTarget } from "@waterplane/shared";
import type { CoreApi } from "./types.ts";

/** Which apps the door opens on: all, the ones that need the person (a count is a filter), or one repo's
 *  (its app's own page where it builds one app). */
export type AppsDoorCut = { kind: "all" } | { kind: "waiting" } | { kind: "repo"; repo: string };

export interface AppsDoor {
  open(core: CoreApi, cut: AppsDoorCut): void;
  /** Drawn on a finished build run that made an APK: the way of THAT build onto this phone. Draws nothing where it has nothing to say. */
  RunLine?: ComponentType<{ repo: RepoTarget; run: BuildRun }>;
  /** Drawn on top of Downloads: the one row that leads to the apps, with how many need the person. */
  DownloadsLine?: ComponentType;
}
