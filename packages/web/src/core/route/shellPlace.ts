/**
 * A place another app on this phone asks to have opened: `place:<json>` in the Android shell's `shellOpen(string)`
 * (`shellOpenTarget.ts`). Any app can send it, so it is a wish and no command: every name in it is looked up in this app's
 * own lists, and all that can come of it is that a screen opens. An old bundle finds no session by that string and does nothing.
 *
 * `at` is the desktop's address as the other app knows it. It is compared with the saved ones and never dialled: a session of
 * another desktop is not to be looked for on this one.
 */
export type Place = { at?: string } & (
  /** `filled`: the other app typed a password there that this app had asked it for (`compose/fillAway.ts`); said only when that is so. */
  | { k: "session"; id: string; filled?: "yes" | "unsure" }
  | { k: "backlog"; cwd: string; id: string }
  | { k: "devices" } | { k: "downloads" }
  /** An extension's first screen, as its line in the launcher's menu opens it. */
  | { k: "extension"; id: string }
);

const PREFIX = "place:", MAX = 2000;
const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);

export function shellPlace(s: string): Place | null {
  if (!s.startsWith(PREFIX) || s.length > MAX) return null;
  let o: Record<string, unknown>;
  try { o = JSON.parse(s.slice(PREFIX.length)) as Record<string, unknown>; } catch { return null; }
  if (!o || typeof o !== "object") return null;
  const id = str(o.id, 200), cwd = str(o.cwd, 1000), at = str(o.at, 300), here = at ? { at } : {};
  switch (o.k) {
    case "session": return id ? { k: o.k, id, ...(o.filled === "yes" || o.filled === "unsure" ? { filled: o.filled } : {}), ...here } : null;
    case "extension": return id ? { k: o.k, id, ...here } : null;
    case "backlog": return id && cwd ? { k: o.k, cwd, id, ...here } : null;
    case "devices": case "downloads": return { k: o.k, ...here };
    default: return null;
  }
}
