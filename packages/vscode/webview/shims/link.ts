/** `useRemoteResource`'s link verdict in a webview: there is no socket to lose, so the caller's `offline` decides. */
export const linkOnline = (): boolean => true;
/** Nothing here ever changes that verdict, so a subscriber is never called. */
export const subscribeLink = (_listener: () => void): (() => void) => () => {};
/** The one field `kit/ReadAgain.tsx` reads. */
export const useLink = <T,>(select: (s: { status: "open" }) => T): T => select({ status: "open" });
export const retryLink = (): void => {};
