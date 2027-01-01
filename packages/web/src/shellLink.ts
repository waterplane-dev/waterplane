/**
 * The background link — the half that isn't Java.
 *
 * Backgrounded, the APK used to do nothing at all. Not for one reason but for a
 * chain of them, and the middle link is the one that matters: with no foreground
 * service the process drops to Android's cached bucket within minutes and the
 * **cached-app freezer suspends the whole thing** — JS, timers, the socket.
 * `ws.ts` even anticipates its own death; its `freeze` handler closes the socket
 * on the way down. Capacitor is not the problem (`KeepRunning` defaults to
 * true); the process being frozen is.
 *
 * `ShellLinkService` fixes that by existing, and this module is how the page asks
 * for it. Two directions:
 *
 *  - **Out**: switch the service on, point it at the host, tell it how deep the
 *    send queue is. Everything it needs is a parameter, because none of it is a
 *    fact about the APK — `PROTOCOL_VERSION` ships in the over-the-air bundle
 *    while the binary does not update, and the host address lives in this
 *    page's own localStorage. A constant on the Java side would drift.
 *  - **In**: two globals the shell calls. `shellNudge` wakes `ws.ts` when
 *    the phone's network changed — `ws.ts` verifies its socket on
 *    `visibilitychange`, `online`, `focus` and `pageshow`, every one of them a
 *    VIEWPORT event, so a page that is alive but not on screen when the network
 *    flaps gets no signal at all. `shellOpen` is a tapped notification
 *    asking for a session, the same errand `sw.js`'s `notificationclick` runs
 *    in the browser.
 *
 * Both arrive as ordinary `window` events, so the modules that act on them
 * (`ws.ts`, `App.tsx`) need no import from here and no knowledge that a native
 * shell exists. And both are **optional at the far end**: the shell guards its
 * own calls, because the UI updates over the air and the APK does not — a
 * bundle that has never heard of either global must be exactly as well off as
 * it was before.
 *
 * As with `hostUrl.ts`, `webUpdate.ts` and `nativeSave.ts`, the plugin is
 * reached off the global Capacitor injects rather than an npm import: no
 * native-shell dependency enters the bundle every browser downloads.
 */
import {
  PROTOCOL_VERSION, parkedKeyFor, relayPlanKey, wsUrlFor, type PairTarget, type RelayClaim, type RelayPlan, type SavedHost,
} from "@waterplane/shared";
import { isNativeShell, savedHostBase } from "./hostUrl";
import { activeHost, listHosts, realHosts } from "./hosts";
import { shellLinkSet, type ShellLinkCreds, type ShellLinkSpec } from "./shellLinkSet";
import { giveAppPairAsk, readAppPairAsk } from "./sdk/appPairs";
import { installMediaKeys } from "./sdk/nowPlaying";
import { hasShellTls } from "./sdk/shellTls";
import { DEVICE_TOKEN_EVENT, WS_BASE_PROTOCOL, heldTokens, sealedMode, tokenForHost } from "./deviceToken";
import { LS, lsGet } from "./storage";
import { isDemo } from "./demo/mode";
import { PAIR_LINK_INVALID, pairLinkRequest } from "./pairRedeem";
import { defineShellGlobal, nativePlugin } from "./shellBridge";
import { showToast } from "./toast";
import type { RelayOwner } from "./core/queue/relayOwner";

/** The shell nudged us: the phone's network changed while nobody was looking.
 *  `ws.ts` listens for this beside its four viewport events. */
export const SHELL_NUDGE_EVENT = "app:shell-nudge";
/** A tapped OS notification wants a session opened. `detail.sessionId`. */
export const SHELL_OPEN_EVENT = "app:shell-open";

/** What `ShellLink.status()` answers. Every field is a fact the settings row
 *  shows; none of it is derived twice. */
export interface ShellLinkStatus {
  supported: boolean;
  enabled: boolean;
  running: boolean;
  /** `stopped` | `starting` | `connecting` | `connected` | `reconnecting` |
   *  `auth` (the host wants the LAN password) | `unconfigured`. */
  state: string;
  /** The ACTIVE desktop's label (the link's first). */
  host: string | null;
  /** One row per watched desktop, active first — absent on a shell older than `multiLink`,
   *  which watches only one. Each link's state is its own; none is folded into the top line. */
  links?: { hostId: string | null; label: string; state: string; error?: string }[];
  queueDepth: number;
  connectedAt?: number;
  lastFrameAt?: number;
  error?: string;
  /** POST_NOTIFICATIONS. False is not fatal — see `enableShellLink`. */
  notifications: boolean;
  /** Exempt from battery optimisation. False is not fatal either. */
  batteryExempt: boolean;
}

interface LinkPlugin {
  /** `powerSave` is absent on a shell older than the tab-sync offer. */
  /** `multiLink` is absent on a shell that watches one desktop only. */
  isSupported(): Promise<{ supported: boolean; notifications: boolean; batteryExempt: boolean; powerSave?: boolean; multiLink?: boolean }>;
  status(): Promise<ShellLinkStatus>;
  /** BOTH shapes in one call: an old shell reads `url`/`label` (the active desktop) and never
   *  looks at `links`; a `multiLink` shell takes `links` when present. */
  start(opts: StartOpts): Promise<ShellLinkStatus>;
  stop(): Promise<void>;
  setQueueDepth(opts: { depth: number }): Promise<void>;
  requestNotifications(): Promise<{ granted: boolean }>;
  requestBatteryExemption(): Promise<void>;
  /** Absent on a shell older than the phone-setup checklist. */
  openNotificationSettings?(): Promise<void>;
  /** Absent on a shell older than memory tokens: `memoryTokens` means `start` takes `tokensInMemory`;
   *  `relay` means the three relay methods below exist (the background relay, `core/queue/relayOwner.ts`). */
  caps?(): Promise<ShellCaps>;
  /** `relay` only: the queue's relay plan, replacing the last one (sent only on a change). */
  setQueue?(opts: { plan: RelayPlan }): Promise<void>;
  /** `relay` only: the page is freezing — the service may send the plan once the app is hidden. */
  releaseOwnership?(): Promise<void>;
  /** `relay` only: ownership back to the page, synchronously before it answers; what the relay did since. */
  claimQueue?(): Promise<RelayClaim>;
}

interface ShellCaps { memoryTokens?: boolean; relay?: boolean }

function plugin(): LinkPlugin | null {
  // The demo starts no background link and tells it nothing (no queue depth):
  // the service dials a desktop directly, around the demo transport.
  if (isDemo()) return null;
  const p = nativePlugin<LinkPlugin>("Link");
  return p && typeof p.start === "function" ? p : null;
}

/** Can this device keep a link open with the app closed? False in every
 *  browser, where Web Push is the answer and `push.ts` already gives it. */
export function shellLinkSupported(): boolean {
  return isNativeShell() && plugin() !== null;
}

let capsAsked: Promise<ShellCaps> | null = null;
/** The shell's caps, asked once: a shell does not change under a running page. A throw or an
 *  absent `caps` is `{}` — an old shell has none of them. */
function shellCaps(): Promise<ShellCaps> {
  const p = plugin();
  if (!p) return Promise.resolve({});
  capsAsked ??= (async () => {
    try { return typeof p.caps === "function" ? ((await p.caps()) ?? {}) : {}; } catch { return {}; }
  })();
  return capsAsked;
}

/**
 * Can this shell's link hold sign-ins in memory only? Anything but a plain yes is no, so an old
 * shell gets no token while sealed.
 */
export async function shellLinkMemoryTokens(): Promise<boolean> {
  return (await shellCaps()).memoryTokens === true;
}

/** Is the phone's battery saver on? Null in a browser, or a shell too old to say. */
export async function phonePowerSave(): Promise<boolean | null> {
  const p = plugin();
  if (!p) return null;
  try {
    const r = await p.isSupported();
    return typeof r.powerSave === "boolean" ? r.powerSave : null;
  } catch {
    return null;
  }
}

/** What the link is doing right now, or null where there is no link to ask. */
export async function shellLinkStatus(): Promise<ShellLinkStatus | null> {
  const p = plugin();
  if (!p) return null;
  try {
    return await p.status();
  } catch {
    return null;
  }
}

/**
 * Switch the background link on.
 *
 * Resolves with the status the service reports — which, immediately after a
 * start, is `enabled` with `running` still catching up: starting a foreground
 * service is asynchronous and the answer to "is it connected?" is a poll of
 * {@link shellLinkStatus}, not this return value.
 *
 * **A refused notification permission is not a failure here.** The service
 * still runs, the process still stays out of the freezer and the send queue
 * still drains in the background — there is simply nowhere for the alerts to
 * appear. Say that; do not refuse to enable the link over it.
 */
export async function enableShellLink(): Promise<ShellLinkStatus | null> {
  const p = plugin();
  if (!p) return null;
  const opts = startOpts(await shellLinkMemoryTokens());
  if (!opts) return null; // No host paired — there is nothing to hold open.
  try { await p.requestNotifications(); } catch { /* refused; the link still runs */ }
  const st = await p.start(opts);
  lastStarted = JSON.stringify(opts);
  return st;
}

/**
 * What `start` is handed: every real saved desktop as `links` (active first, `shellLinkSet`),
 * plus the active one as the old single `url`/`label` an older shell reads.
 *
 * The SAVED (tailnet) address, never the LAN route in force: the service outlives this page and
 * the Wi-Fi it verified — the tailnet works anywhere, and a LAN address is only ever dialled
 * right after its MAC was checked.
 */
/** `wsProtocol` is the base subprotocol a link carrying a token offers beside `<base>-tok.<tok>`
 *  (`deviceToken.ts` `wsProtocols`) — a parameter like `protocol`, never a Java constant. */
interface StartOpts { url: string; protocol: number; label: string; links?: ShellLinkSpec[]; wsProtocol?: string; tokensInMemory?: true }

/** What this phone holds for a saved desktop: the ACTIVE one's token is the live key, every other
 *  one's is its parked copy (`parkedKeyFor`) — the same split `features/hosts/actions.ts` reads. */
function credsFor(activeId: string | null): (h: SavedHost) => ShellLinkCreds {
  return (h) => {
    const key = (k: string) => (h.id === activeId ? k : parkedKeyFor(k, h.id));
    return { token: tokenForHost(h.id), passive: lsGet(key(LS.passive)) === "1" };
  };
}

/** Sealed, a token rides only to a shell that keeps it off the disk (`memory`); any other shell
 *  would store what it is handed, so it gets none. */
function startOpts(memory: boolean): StartOpts | null {
  const activeId = activeHost()?.id ?? null;
  const sealed = sealedMode();
  const links = shellLinkSet(realHosts(listHosts()), activeId, credsFor(activeId), { carry: !sealed || memory, enforcing: hasShellTls() });
  const first = links[0];
  if (first) {
    return { url: first.url, protocol: PROTOCOL_VERSION, label: first.label, links, wsProtocol: WS_BASE_PROTOCOL, ...(sealed && memory ? { tokensInMemory: true as const } : {}) };
  }
  // No host list (never, once the shell has booted one): the active base alone, as before.
  const base = savedHostBase();
  const url = wsUrlFor(base, "/ws");
  if (!url) return null;
  return { url, protocol: PROTOCOL_VERSION, label: base ? base.replace(/^https?:\/\//, "") : "host" };
}

/** What this page last handed `start`, so a re-sync with nothing changed crosses no bridge. */
let lastStarted: string | null = null;

/**
 * Re-point a background link that is ON at the saved desktops as they are now: after a desktop
 * was added, renamed, re-addressed or removed, and once per boot (an edit that reloaded the page
 * happened before this page existed). Never turns the link on, never asks for a permission —
 * the Settings switch is the only thing that starts it — and a set it already has is not resent.
 */
export async function resyncShellLink(): Promise<void> {
  const p = plugin();
  if (!p) return;
  // Sealed and not opened this run: there is nothing to hand, and a tokenless `start` would take
  // from a link still holding its tokens in memory the ones the next unlock gives back anyway.
  if (sealedMode() && !heldTokens()) return;
  const opts = startOpts(await shellLinkMemoryTokens());
  const key = opts ? JSON.stringify(opts) : null;
  if (!opts || key === lastStarted) return;
  try {
    const st = await p.status();
    if (!st.enabled) return;
    await p.start(opts);
    lastStarted = key;
  } catch { /* the link keeps the set it had; the next edit or boot tries again */ }
}

/** Switch it off: the service stops, its notification goes, the periodic
 *  health check is cancelled and the boot receiver will not start it again. */
export async function disableShellLink(): Promise<void> {
  const p = plugin();
  if (!p) return;
  lastStarted = null;
  try { await p.stop(); } catch { /* already gone */ }
}

/** Send the user to the battery-optimisation exemption. Not only a battery
 *  question: an app the system may doze cannot start a foreground service from
 *  the background, which is what the boot receiver and the periodic health
 *  check do — so this is also what makes the recovery paths work. */
export async function requestShellBatteryExemption(): Promise<void> {
  const p = plugin();
  if (!p) return;
  try { await p.requestBatteryExemption(); } catch { /* no such screen */ }
}

/**
 * Ask for the notification permission, and where Android will no longer ask
 * (refused twice), open the app's notification settings instead — the only
 * place the switch can then be turned on. Resolves with whether it was granted
 * by the dialog; a trip to Settings is read back by the next status poll.
 */
export async function requestShellNotifications(): Promise<boolean> {
  const p = plugin();
  if (!p) return false;
  let granted = false;
  try { granted = (await p.requestNotifications()).granted; } catch { /* treated as refused */ }
  if (granted) return true;
  if (typeof p.openNotificationSettings === "function") {
    try { await p.openNotificationSettings(); } catch { /* no such screen */ }
  }
  return false;
}

/**
 * Tell the service how many sends are queued and undelivered.
 *
 * The service cannot see the queue — it is in localStorage and its upload bytes
 * are in IndexedDB — so this is the one number it is told, and it matters only
 * in the case the page cannot cover itself: **the app swiped away with prompts
 * still queued.** The prompts are safe either way; the count is what turns
 * "sits there until you next open the app" into "the phone tells you the moment
 * sending would work". Persisted natively, because the process death that lost
 * the page is exactly what it has to survive.
 *
 * Cheap enough to call on every outbox write — a no-op in the browser, and a
 * single SharedPreferences write in the shell — but it only reports CHANGES,
 * since an outbox write happens per keystroke-batch and this crosses a bridge.
 */
let lastDepth = -1;
export function reportShellQueueDepth(depth: number): void {
  const p = plugin();
  if (!p) return;
  const n = Math.max(0, Math.floor(depth));
  if (n === lastDepth) return;
  lastDepth = n;
  void p.setQueueDepth({ depth: n }).catch(() => { lastDepth = -1; });
}

// ── The background relay (plan: .claude/outbox/bg-link-send/PLAN.md) ────
// The APK half of `core/queue/relayOwner.ts`'s `RelayOwner`. These four are the bridge only:
// what is handed, when ownership moves and what a claim does to the queue are the owner
// module's and the queue's. An APK without the `relay` cap gets none of these calls.

/** Does this shell carry the relay (`caps().relay`)? Plain yes only; a browser, the demo and an
 *  older APK say no, and the queue behaves exactly as it did before the relay existed. */
export async function relayCaps(): Promise<boolean> {
  const p = plugin();
  return !!p && typeof p.setQueue === "function" && typeof p.claimQueue === "function"
    && (await shellCaps()).relay === true;
}

let lastPlanKey: string | null = null;
/**
 * Hand the shell the queue's relay plan — crossing the bridge only when `relayPlanKey` changed,
 * like `reportShellQueueDepth`. A failed hand forgets the key so the next write tries again.
 */
export function handQueue(plan: RelayPlan): void {
  const p = plugin();
  if (!p?.setQueue) return;
  const key = relayPlanKey(plan);
  if (key === lastPlanKey) return;
  lastPlanKey = key;
  void p.setQueue({ plan }).catch(() => { lastPlanKey = null; });
}

/** The page is going away (`freeze`): the relay may own the queue once the app is hidden. Fire
 *  and forget — a frozen page cannot wait, and the shell's 330 s fallback covers a lost call. */
export function releaseOwnership(): void {
  const p = plugin();
  if (!p?.releaseOwnership) return;
  try { void p.releaseOwnership().catch(() => {}); } catch { /* a document being torn down */ }
}

/** Take the queue back and read what the relay did. Rejects when the shell cannot answer;
 *  the owner module retries. Anything not array-shaped is read as empty, never guessed. */
export async function claimQueue(): Promise<RelayClaim> {
  const p = plugin();
  if (!p?.claimQueue) return { receipts: [], written: [] };
  const r = await p.claimQueue();
  return {
    receipts: Array.isArray(r?.receipts) ? r.receipts : [],
    written: Array.isArray(r?.written)
      ? r.written.filter((w) => w && typeof w.ackId === "string" && typeof w.firstSentAt === "number") : [],
    ...(r?.lost === true ? { lost: true } : {}),
  };
}

/**
 * The APK's `RelayOwner` (`core/queue/relayOwner.ts`), or null when this shell has no relay
 * methods at all — decided synchronously, so a browser and an older APK never hold the
 * queue's gate even for a microtask. `available()` is the `caps().relay` check.
 */
export function shellRelayOwner(): RelayOwner | null {
  const p = plugin();
  if (!p || typeof p.setQueue !== "function" || typeof p.claimQueue !== "function") return null;
  return { kind: "apk", available: relayCaps, hand: handQueue, release: releaseOwnership, claim: claimQueue };
}

// ── The two globals the shell calls ──────────────────────────────────────

/** Session ids the shell asked for before anything was listening. A cold start
 *  from a notification reaches native's first attempt long before React has
 *  mounted, and the shell retries — but holding the last one means the handler
 *  that registers a moment later still gets it. */
let pendingOpen: string | null = null;
const openHandlers = new Set<(sessionId: string) => void>();

/**
 * Register interest in "a tapped notification wants this session".
 *
 * Returns an unsubscribe. Registering also drains anything the shell delivered
 * before there was a listener, which is the normal case on a cold start.
 */
export function onShellOpenSession(fn: (sessionId: string) => void): () => void {
  openHandlers.add(fn);
  if (pendingOpen) {
    const id = pendingOpen;
    pendingOpen = null;
    fn(id);
  }
  return () => { openHandlers.delete(fn); };
}

/** A pairing deep link the shell handed over before anything was listening. */
let pendingPair: PairTarget | null = null;
const pairHandlers = new Set<(t: PairTarget) => void>();

/**
 * Register interest in "a pairing deep-link `…://pair` link arrived". The handler must only
 * OPEN the pair form, prefilled — any app can fire that link, so nothing is
 * redeemed until the person taps pair. Drains a link that came first.
 */
export function onShellPair(fn: (t: PairTarget) => void): () => void {
  pairHandlers.add(fn);
  if (pendingPair) {
    const t = pendingPair;
    pendingPair = null;
    fn(t);
  }
  return () => { pairHandlers.delete(fn); };
}

/**
 * Install the globals. Idempotent, and safe in a browser — where it simply
 * defines two functions nothing will ever call.
 *
 * Called once at boot (`main.tsx`). Deliberately not done on import so the
 * moment it happens is visible in one file, the way `installHostRouting` and
 * the traffic meter's transport patches are.
 */
export function installShellBridge(): void {
  installMediaKeys();
  // A token minted, re-minted or dropped on the active desktop re-points a link that is on
  // (`resyncShellLink` resends only a changed set, and never turns the link on).
  try { window.addEventListener(DEVICE_TOKEN_EVENT, () => { void resyncShellLink(); }); } catch { /* no window */ }
  defineShellGlobal("Nudge", (reason: string) => {
    try {
      window.dispatchEvent(new CustomEvent(SHELL_NUDGE_EVENT, { detail: { reason } }));
    } catch { /* a document being torn down */ }
  });
  // Returns whether anything took it. The shell retries on false, because on a
  // cold start it asks before the bundle has booted.
  defineShellGlobal("Open", (sessionId: string): boolean => {
    if (!sessionId) return true;
    try {
      window.dispatchEvent(new CustomEvent(SHELL_OPEN_EVENT, { detail: { sessionId } }));
    } catch { /* as above */ }
    if (openHandlers.size === 0) {
      pendingOpen = sessionId;
      return false;
    }
    for (const fn of openHandlers) fn(sessionId);
    return true;
  });
  // A pairing deep-link `…://pair?u=…&c=…` link. ALWAYS truthy once looked at — the shell
  // retries a falsy answer for 20 s, and a link held here (no listener yet) is
  // taken: the next `onShellPair` drains it. An invalid link is said once and
  // dropped; a valid one only ever opens the form (never a redeem).
  // One that names an app (`for=`) is that app's question, not a desktop to add (`sdk/appPairs.ts`).
  defineShellGlobal("Pair", (url: string): boolean => {
    const app = readAppPairAsk(url);
    if (app) { giveAppPairAsk(app); return true; }
    const r = pairLinkRequest(url);
    if (r.kind === "invalid") { showToast(PAIR_LINK_INVALID); return true; }
    if (pairHandlers.size === 0) { pendingPair = r.target; return true; }
    for (const fn of pairHandlers) fn(r.target);
    return true;
  });
}
