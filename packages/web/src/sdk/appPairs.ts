/**
 * Another app of this phone asks to be connected to the desktop this app drives: `<scheme>://pair?for=<name>&n=<number>`.
 * It comes down the same road as a pairing link (`shellLink.ts`), so an app shell that knows pairing links knows this one.
 *
 * Any app can send it. So it names nothing that is used: no address, no code. Whoever registered for the name (`onAppPairAsk`)
 * may only SHOW the question; a code is made after the person's tap and goes to the app of a fixed name (`openApp`), never to
 * whoever asked. `n` is the asking app's own number, handed back so that it knows the answer is to its question.
 */
import { BRAND } from "@waterplane/shared";
import { showToast } from "../toast.ts";

export interface AppPairAsk { for: string; n: string }
export const NOBODY = "Another app asked to be connected, but this app has no screen for it. Is a desktop connected, and is it up to date?";
/** Features register when the app has started; a link that starts the app is here before them. */
const WAIT_MS = 10_000;

export function readAppPairAsk(url: unknown): AppPairAsk | null {
  if (typeof url !== "string") return null;
  const m = new RegExp(`^${BRAND.pairScheme}://pair/?\\?(.*)$`, "i").exec(url.trim());
  if (!m) return null;
  const q = new URLSearchParams(m[1]), who = q.get("for") ?? "", n = q.get("n") ?? "";
  return /^[a-z][a-z-]{0,30}$/.test(who) && /^[A-Za-z0-9_-]{16,64}$/.test(n) ? { for: who, n } : null;
}

const takers = new Map<string, (n: string) => void>();
let held: AppPairAsk | null = null, timer: ReturnType<typeof setTimeout> | undefined;
const drop = (): void => { held = null; clearTimeout(timer); };

/** From an extension's `boot`. `fn` opens a question, and does nothing else. Returns the unregister. */
export function onAppPairAsk(name: string, fn: (n: string) => void): () => void {
  takers.set(name, fn);
  if (held?.for === name) { const { n } = held; drop(); fn(n); }
  return () => { if (takers.get(name) === fn) takers.delete(name); };
}

/** From the shell's link. */
export function giveAppPairAsk(ask: AppPairAsk): void {
  drop();
  const fn = takers.get(ask.for);
  if (fn) { fn(ask.n); return; }
  held = ask;
  timer = setTimeout(() => { drop(); showToast(NOBODY); }, WAIT_MS);
}
