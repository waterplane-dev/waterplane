/** A strip's height, px. Room for a 44 px tap target and the line under it; restated in `.dock` (`styles/01-frame.css`),
 *  and `dockPlaces.test.mjs` holds the two together. */
export const DOCK_H = 48;

/** Where each shown strip stands, px below core's own strips, in the order of `keys`; and the height all of them take
 *  together, which every screen pads itself clear of (`--ui-dock-h`). A key not shown has no place. */
export function dockPlaces(keys: readonly string[], shown: ReadonlySet<string>): { at: ReadonlyMap<string, number>; height: number } {
  const at = new Map(keys.filter((k) => shown.has(k)).map((k, i) => [k, i * DOCK_H]));
  return { at, height: at.size * DOCK_H };
}

/** `shown` with `key` in or out; the same set when that changes nothing, so a re-render reports nothing. */
export function withShown(shown: ReadonlySet<string>, key: string, on: boolean): ReadonlySet<string> {
  if (shown.has(key) === on) return shown;
  const next = new Set(shown);
  if (on) next.add(key); else next.delete(key);
  return next;
}
