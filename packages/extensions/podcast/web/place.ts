/** Where each episode was left, as this phone keeps it: a few numbers per episode, read back from storage that anybody may have broken. */
import type { Place } from "./playerLogic.ts";

export type Places = Readonly<Record<string, Place>>;
/** More than the desktop keeps episodes; past it the places left longest ago go. */
export const PLACES_MAX = 40;

const isPlace = (v: unknown): v is Place => {
  const p = v as Partial<Place> | null;
  return !!p && typeof p === "object" && typeof p.key === "string" && Number.isFinite(p.ms) && Number.isFinite(p.at);
};

/** What was stored, junk left out. */
export const readPlaces = (v: unknown): Places =>
  (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, p]) => isPlace(p))) as Places : {});

/** With this episode's place set, or taken away (null). */
export function keepPlace(all: Places, id: string, place: Place | null): Places {
  const { [id]: _was, ...rest } = all;
  if (!place) return rest;
  const kept = Object.entries({ ...rest, [id]: place }).sort(([, a], [, b]) => b.at - a.at).slice(0, PLACES_MAX);
  return Object.fromEntries(kept);
}
