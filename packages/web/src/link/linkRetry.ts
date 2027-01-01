/**
 * "Try the desktop again NOW", for a refresh tapped while the link is down. `ws.ts` redials by itself a second after
 * every failed dial, but a dial that hangs in a dead tunnel is only cut by its fuse, many seconds later; a tap cuts it.
 * A latch and not a store: nobody watches it, and there is one socket (`local/no-second-socket`).
 */
const at: { retry: (() => void) | null } = { retry: null };

/** The socket's one call, at its construction. */
export function onLinkRetry(fn: () => void): void { at.retry = fn; }

export function retryLink(): void { at.retry?.(); }
