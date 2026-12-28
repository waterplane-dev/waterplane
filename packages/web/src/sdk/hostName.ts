/** Kept out of `hooks.ts`: `hosts.ts` is the core's; a feature or extension reaches it only through this read. */
import { normalizeHostBase } from "@waterplane/shared";
import { activeHost, listHosts, realHosts } from "../hosts.ts";
import { hostBase, isNativeShell } from "../hostUrl.ts";

/**
 * The name this phone gave the desktop it is driving now (`SavedHost.name`, as the launcher shows it), or null
 * when none is saved (a browser on the desktop itself, a blank name). A live read, not a subscription: switching
 * desktops reloads the screens that name it. Null ⇒ say "the desktop", never a guessed name.
 */
export function activeHostName(): string | null {
  const name = activeHost()?.name?.trim();
  return name ? name : null;
}

/** The address this phone reaches the desktop at, or null. In a browser, the address of the page itself. For handing on to another app, never for a call. */
export function activeHostBase(): string | null {
  const base = activeHost()?.base ?? hostBase();
  if (base || typeof location === "undefined") return base || null;
  return isNativeShell() ? null : normalizeHostBase(location.origin);
}

/** The name of the OTHER saved desktop an address belongs to; null for the one in use, and for an address this phone does not know. */
export function otherDesktopAt(at: string | undefined): string | null {
  const base = at ? normalizeHostBase(at) : null, now = activeHost()?.id;
  if (!base || !now) return null;
  const rows = realHosts(listHosts()).filter((h) => normalizeHostBase(h.base) === base);
  return rows.length && !rows.some((h) => h.id === now) ? rows[0]!.name : null;
}

/** One desktop this phone has saved. `id` is this phone's own name for it and stays the same for as long as it is saved. */
export interface SavedDesktop { id: string; name: string; active: boolean }

/**
 * Every desktop saved on this phone, the demo left out. Two saved entries that are known to be one desktop (the same `hostId`) are one row, under the first
 * entry's id. A live read, like the name above. Use it only for what is kept on the phone per desktop, never to reach another desktop.
 */
export function savedDesktops(): SavedDesktop[] {
  const now = activeHost()?.id, rows = realHosts(listHosts()), out: (SavedDesktop & { hostId?: string })[] = [];
  for (const h of rows) {
    const same = h.hostId ? out.find((o) => o.hostId === h.hostId) : undefined;
    if (same) same.active ||= h.id === now;
    else out.push({ id: h.id, name: h.name, active: h.id === now, ...(h.hostId ? { hostId: h.hostId } : {}) });
  }
  return out.map(({ id, name, active }) => ({ id, name, active }));
}

/**
 * The same list with nothing merged: one row per saved entry, so one desktop saved twice is two. For what must never be lost to the wrong desktop: a
 * `hostId` is what a desktop says of itself, and so is the TLS pin a row learned from its `welcome`; a copied state folder carries both. The two rows prove nothing by saying the same.
 */
export function savedEntries(): SavedDesktop[] {
  const now = activeHost()?.id;
  return realHosts(listHosts()).map(({ id, name }) => ({ id, name, active: id === now }));
}
