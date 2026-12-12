/**
 * Favourite files — the writes: star or unstar one (the file viewer's heart),
 * drop the header's list down or up, open one. Re-exported by `actions.ts`.
 */
import { core } from "../../sdk";
import { LS, lsJson, lsSetJson } from "../../storage";
import { cleanFavs, withFav } from "./logic";
import { favFiles, favMenu } from "./store";

/** Star or unstar a file, written straight through — the ONE writer of `favFiles`. */
export function setFav(f: { repoId: string; path: string }, on: boolean, now = Date.now()): void {
  const next = withFav(cleanFavs(lsJson<unknown>(LS.favFiles, [])), f, on, now);
  lsSetJson(LS.favFiles, next);
  favFiles.set(next);
  // The last one gone: the list is shut, so a later star does not find it open.
  if (!next.length) favMenu.set(false);
}

/** The header's list down or up. The header shuts the burger's menu when this opens. */
export function setFavMenu(open: boolean): void { favMenu.set(open); }

/** A row of the list: the file viewer on that file; Back returns to the session. */
export function openFav(repoId: string, path: string): void {
  core().say.track("action:favfiles.open");
  favMenu.set(false);
  core().files.browseTo(repoId, path, null);
}
