/**
 * The images feature's state, out of App. Each store is written only by
 * `actions.ts` (and the `session.images` handler, through it).
 *
 * `flow` is the one exception to "stores only": the annotator's ROUTING refs
 * (where its result goes, which repo the sheet that opened it attached into,
 * which backlog item is being re-marked). They were `useRef`s in App for the
 * reason they are plain here — nothing renders from them; they are read at the
 * moment an upload lands, and a render-cycle copy would be the stale one.
 */
import type { Overlay } from "../../routing";
import type { AnnDispatch, AnnSource } from "../../ImageAnnotator";
import type { RepoTarget } from "@waterplane/shared";
import { createStore, useStore } from "../../sdk";
import { LS, lsJson } from "../../storage";
import type { FavFile, GalleryCtx, ImageReturn, NewImages, NewImg, SwipeState, SweepFor } from "./logic";
import { cleanFavs, favsOf, isFav } from "./logic";

/** The picture on the annotator. `rest`/`total`/`index` drive a multi-image
 *  batch through it one by one; `facts` is what the image IS rather than what
 *  was marked on it — a collage's arrangement, which the combined picture
 *  states in pixels and nowhere else. */
export type AnnState = { source: AnnSource; repoId: string; rest?: AnnSource[]; total?: number; index?: number; facts?: string };
export const ann = createStore<AnnState | null>(null);

/**
 * What a picked picture IS, in words, when its opener knew (a simulator's picture: which device, when; R-plugins-071).
 * Keyed on the File itself, so it stays right through the collage sheet's reordering and a batch. Writer: `nameFacts`.
 */
const fileFacts = new WeakMap<File, string>();
export function nameFacts(files: readonly File[], facts: readonly (string | undefined)[] | undefined): void {
  files.forEach((f, i) => { const w = facts?.[i]; if (w) fileFacts.set(f, w); });
}
export function factsOf(s: AnnSource): string | undefined { return s instanceof File ? fileFacts.get(s) : undefined; }

/** When the annotator last closed back onto the session's compose box (ms; 0 =
 *  nothing pending). The box puts the caret home on a desktop (`ComposeBar`):
 *  a Ctrl/⌘+Return on the annotator otherwise left focus nowhere, and the next
 *  words needed the mouse. Written by `bootImages`, taken by `takeBoxReturn`. */
export const boxReturn = createStore(0);
export function useBoxReturn(): number { return useStore(boxReturn); }

/** More than one image was picked, and the combine-or-not question is on
 *  screen. `separate` is the flow that WOULD have run — held as a closure so
 *  each pick site keeps its own answer (a batch through the annotator for the
 *  session/start flows, a plain multi-upload for the backlog one) instead
 *  of this sheet re-deriving it from a ref and getting one of them wrong. */
export type CollageAsk = { files: File[]; repoId: string; separate: (files: File[]) => void };
export const collage = createStore<CollageAsk | null>(null);

/** New-image strip → full-screen browse. Only the position is held for a
 *  session's strip; the list is read live from `newImages`, so a dismissal or
 *  an arrival is reflected while it is open. Seeded from the route by
 *  `seedFromRoute` (a cold notification tap). */
export const swipe = createStore<SwipeState | null>(null);

/** When the gallery is opened from somewhere other than a session. */
export const galleryCtx = createStore<GalleryCtx | null>(null);

/** The sweep sheet's target; null = nothing to sweep (the sheet falls through). */
export const sweepFor = createStore<SweepFor | null>(null);

/** Repo the file tree opens on when it was picked on the LAUNCHER (`⋯` →
 *  browse files, on a repo that may have no session): `activeRepo` is derived
 *  from the ACTIVE SESSION, so without this the sheet had nothing to open on.
 *  Cleared on close, so the toolbar's own `browse` goes on meaning "the repo I
 *  am looking at". */
export const browseRepoId = createStore<string | null>(null);
/** A file the tree opens STRAIGHT into, and the screen its close returns to —
 *  set together by a sheet that names a file (the readings' longest-files
 *  tape), cleared together on close. Null back = the ordinary close. */
export const browseAim = createStore<{ file: string; back: Overlay } | null>(null);

/**
 * New images produced by sessions, keyed by session id (repo-tagged).
 *
 * Hydrated from localStorage: the host reports each artifact once (at turn end)
 * and then marks it seen, so it never re-broadcasts — and the phone reloads
 * often (the zombie-socket watchdog), which would wipe it and lose the strip for
 * ever. Written through on every change (`bootImages`).
 */
export const newImages = createStore<NewImages>(new Map(Object.entries(lsJson<Record<string, NewImg[]>>(LS.newImages, {}))));

export const flow: {
  /** Where `afterUpload` routes the path. */
  ret: ImageReturn;
  /** Repo the next file pick targets. */
  pickRepo: string | null;
  /** The repo the open sheet attached into, read when the annotator comes back:
   *  a Send seed does not necessarily name one until a file is
   *  picked, and by then the sheet that knew has been unmounted. */
  sendRepo: RepoTarget | null;
  /** The path a picture already in the Send sheet's words has, while it is being marked: the marked one takes its place. */
  sendSwap: string | null;
  /** The start page's held picture that is being marked again: the result takes its place. */
  startId: string | null;
  /** The pictures of this batch on their way into that box: "Add & start" waits for all of them. */
  startHolds: (Promise<boolean> | undefined)[];
  /** The start page's box itself (`bindStartSink`). */
  startSink: StartSink | null;
} = { ret: "session", pickRepo: null, sendRepo: null, sendSwap: null, startId: null, startHolds: [], startSink: null };

/** The start page's box, for a flow that ends in it (`flow.ret` "start"): it knows no repo yet, so what comes back is
 *  HELD there and uploaded at the start (`core/start/heldFiles.ts`). Core hands it in; a feature never imports core. */
export interface StartSink {
  /** False: its bytes could not be read, and that was said. */
  hold(f: AnnDispatch, replaces?: string): Promise<boolean>;
  text(block: string, replaces?: string): void;
  /** What `startNext` names was tapped. What it returns starts it, called once every picture is in the box. */
  go(mode: "run" | "free"): () => void;
}
/** What the box could go on to right after "Add", in its button's words; null: nothing. A store, since on a wide window
 *  the box is beside the picture and may change meanwhile. */
export const startNext = createStore<{ label: string; free: boolean } | null>(null);
export function noteStartNext(n: { label: string; free: boolean } | null): void {
  const was = startNext.get();
  if (was?.label !== n?.label || was?.free !== n?.free) startNext.set(n);
}
export function bindStartSink(s: StartSink): void { flow.startSink = s; }

/** This session's new images, [] when none. */
export function useNewImagesOf(sessionId: string): NewImg[] {
  return useStore(newImages).get(sessionId) ?? EMPTY;
}
const EMPTY: NewImg[] = [];

/** Favourite files, every repo's (`logic.ts` `FavFile`). Written only by `favActions.ts` `setFav`. */
export const favFiles = createStore<FavFile[]>(cleanFavs(lsJson<unknown>(LS.favFiles, [])));
/** One repo's favourites, in the order they were starred. */
export function useFavsOf(repoId: string | null | undefined): FavFile[] { return favsOf(useStore(favFiles), repoId); }
export function useIsFav(repoId: string, path: string): boolean { return isFav(useStore(favFiles), repoId, path); }
/** Whether the header's favourites list is down. Written only by `favActions.ts` `setFavMenu`. */
export const favMenu = createStore(false);
export function useFavMenuOpen(): boolean { return useStore(favMenu); }
