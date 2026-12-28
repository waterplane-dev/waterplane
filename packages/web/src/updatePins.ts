/**
 * **Which key this phone believes for its desktop, and how it comes to.** The
 * stateful half of `updateTrust.ts`: it holds what a protected welcome offered,
 * gathers the facts for `decide`, and carries out the three things a person can
 * answer. Everything it touches arrives through `TrustDeps`, so node runs it.
 *
 *  - **A welcome is believed by the address its own socket dialled** (`conn.dialUrl`),
 *    which `webUpdate.ts` checks before calling `offer`. Never `plainHostRoute()` at
 *    message time: the ladder moves the route before the redial opens.
 *  - **A key is learned with no action on a shipped APK, and through a native dialog
 *    on one that can ask.** The dialog is page-proof, so it is the only thing that
 *    moves the native store; the row in LS is what the JS check reads. A changed key
 *    is never taken silently on either.
 *  - **A no is for good, and it is the saved desktop's** (`SavedHost.updateNo`), not
 *    the key's: a desktop that makes itself a new one is not asked about again. Only
 *    the button in App version asks after that. A dialog put off (Back, a cancelled
 *    fingerprint) is no answer: it comes back at the next app start, never twice in
 *    one, and only on a screen someone is looking at.
 *  - **A row's id is saved once, and its key only after a yes for that row.** A desktop
 *    that greets under another id teaches this phone nothing. One that states an id
 *    already allowed for another desktop gets no key and no question (`allowedHere`). An app
 *    from before that rule could leave one key on two rows: `dropSharedKeys`, at every start.
 *  - **Nothing here lowers `gen` without a person.** A key change does, through the
 *    dialog or a `Confirm`, and so does `restored`. A fallback or a revert never calls in.
 */
import { readHosts, setHostPins, setHostUpdateKey, setHostUpdateNo, type KV } from "./hosts.ts";
import { UPDATE_ASKED_KEY, ssGet, ssSet } from "./storage.ts";
import { ALLOWED_BEFORE, NATIVE_NO_SCREEN_LOCK, allowedHere, decide, goodUpdateKey, type Gate, type NativePin, type OfferedKey, type SignedBody } from "./updateTrust.ts";
import { isHostId, type SavedHost } from "@waterplane/shared";

/** The native pin calls (`ShellUpdatePlugin`). */
export interface PinShell {
  /** `address` is shown in the question. `said` is "no" only for the refusing button; a shell from
   *  before it says nothing, whichever it was. */
  pinUpdateKey(o: { hostId: string; name: string; key: string; address: string }): Promise<{ pinned?: boolean; said?: string }>;
  forgetUpdateKey(o: { hostId: string; name: string }): Promise<{ forgotten?: boolean }>;
}

export interface TrustDeps {
  kv(): KV | null;
  activeRow(): SavedHost | null;
  shell(): PinShell | null;
  /** `info().updateKeys`; null on an APK with no native verification. */
  shellKeys(): Promise<NativePin[] | null>;
  /** `info().requiresPin`: this shell takes no update before a key is pinned. Absent means false. */
  requirePin?(): Promise<boolean>;
  visible(): boolean;
  /** False on a passive device, which opens no socket for a welcome to arrive on. */
  hasSocket(): boolean;
  /** The old APK's stand-in for the native dialog. */
  confirm(o: { title: string; lines: string[]; confirmLabel: string; cancelLabel: string }): Promise<boolean>;
}

/** `declined`: the person's no, kept. `later`: not asked, or not answered yet; the next app start or
 *  the button gets another go. `no-lock`: the shell cannot tell the phone's owner from anybody else. */
export type PinAnswer = "pinned" | "declined" | "later" | "bad-key" | "no-lock";

export interface PinWant {
  hostId: string;
  key: string;
  change: boolean;
}

const KEY_CHANGED_ASK = {
  title: "This desktop's update key changed",
  lines: [
    "It now signs its updates with a different key. A reinstalled desktop does this, and so does one pretending to be it.",
    "If you allow it, this desktop updates the app with the new key and the old key stops working.",
  ],
  confirmLabel: "Allow new key",
  cancelLabel: "Keep old key",
};

const RESTORED_ASK = {
  title: "Take updates from the restored desktop?",
  lines: [
    "This desktop is offering a build older than one this device already took. A desktop restored from a backup or rolled back does this, and so does an old update played again.",
    "Allow it only if you restored or rolled back this desktop yourself.",
  ],
  confirmLabel: "Trust it",
  cancelLabel: "Not now",
};

function addressOf(base: string): string {
  try { return new URL(base).host; } catch { return ""; }
}

/** Rows asked about since the app was started, by row: by key, a desktop with a new one each time would
 *  ask each time. In sessionStorage, because every switch between desktops reloads the page. */
const askedRows = (): string[] => (ssGet(UPDATE_ASKED_KEY) ?? "").split(" ").filter(Boolean);

/** The row, its id and its key move together: a pin on a row with no `hostId` can never be checked. */
export function keepKey(kv: KV | null, row: SavedHost, hostId: string, key: string, gen: number): boolean {
  return !!kv && setHostPins(kv, row.id, { hostId }).ok && setHostUpdateKey(kv, row.id, { key, gen }).ok;
}

/**
 * An app from before 2026-12-26 put an allowed desktop's key on every row that stated its id and key, and asked
 * nobody about that row. Where two rows hold one key, nothing says which of them the yes was about, so neither
 * keeps it. What that desktop signed still passes, and App version ends that Allow or gives a new one.
 */
export function dropSharedKeys(kv: KV | null, pins: readonly NativePin[] | null): void {
  if (!kv) return;
  const held = readHosts(kv).filter((h) => allowedHere(h, pins));
  for (const h of held) if (held.some((o) => o.id !== h.id && o.hostId === h.hostId)) setHostUpdateKey(kv, h.id, null);
}

/** `gen` carries over only for the key it was counted under, as the native row's does. */
export const genOf = (row: SavedHost, key: string): number => (row.updateKey?.key === key ? row.updateKey.gen : 0);

/**
 * Put one key to the shell's own dialog, and keep the answer on the row. `pins` is what the shell holds
 * now. It keeps keys by desktop id, so for an id allowed for another desktop it would say yes to that
 * one's key without a question, and ask about any other as that one's new key: neither is put to it.
 */
export async function askShell(shell: Pick<PinShell, "pinUpdateKey">, pins: readonly NativePin[], kv: KV | null, row: SavedHost, hostId: string, key: string): Promise<PinAnswer> {
  if (pins.some((p) => p.hostId === hostId) && !allowedHere({ ...row, hostId }, pins)) return "later";
  ssSet(UPDATE_ASKED_KEY, [...new Set([...askedRows(), row.id])].join(" "));
  try {
    const r = await shell.pinUpdateKey({ hostId, name: row.name, key, address: addressOf(row.base) });
    const yes = r?.pinned === true, no = !yes && r?.said === "no";
    if (kv && (yes || no)) setHostUpdateNo(kv, row.id, no);
    if (yes) {
      // The yes was about this row. Another one with this id has its key from an app that asked nobody.
      if (kv) for (const h of readHosts(kv)) if (h.id !== row.id && h.hostId === hostId && h.updateKey) setHostUpdateKey(kv, h.id, null);
      return keepKey(kv, row, hostId, key, genOf(row, key)) ? "pinned" : "later";
    }
    return no ? "declined" : "later";
  } catch (e) {
    const code = (e as { code?: string } | null)?.code;
    return code === "BAD_KEY" ? "bad-key" : code === NATIVE_NO_SCREEN_LOCK ? "no-lock" : "later";
  }
}

export function createUpdateTrust(d: TrustDeps) {
  let offered: (OfferedKey & { rowId: string }) | null = null;
  let asking = false;

  function offerFor(row: SavedHost | null): OfferedKey | null {
    return row && offered?.rowId === row.id ? { hostId: offered.hostId, key: offered.key } : null;
  }

  async function ask(want: PinWant, byHand: boolean): Promise<PinAnswer> {
    const row = d.activeRow();
    if (!row || (row.hostId && row.hostId !== want.hostId)) return "later";
    const pins = await d.shellKeys();
    if (pins === null) {
      if (want.change) {
        // A `Confirm` answers any other one that is up, so it is never raised unasked.
        if (!byHand) return "later";
        if (!(await d.confirm(KEY_CHANGED_ASK))) return "declined";
      }
      return keepKey(d.kv(), row, want.hostId, want.key, genOf(row, want.key)) ? "pinned" : "later";
    }
    if (!byHand && row.updateNo) return "declined";
    const shell = d.shell();
    if (!shell || asking) return "later";
    if (!byHand && (askedRows().includes(row.id) || !d.visible())) return "later";
    asking = true;
    try {
      return await askShell(shell, pins, d.kv(), row, want.hostId, want.key);
    } finally {
      asking = false;
    }
  }

  return {
    /** A protected welcome stated this key for the active row. */
    offer(rowId: string, key: OfferedKey): void {
      offered = { rowId, hostId: key.hostId, key: key.key };
    },

    /**
     * The policy table over this manifest, as of now. Its own `hostId` and `updateKey` count as a
     * welcome's would, but only on a device that gets no welcome and a shell that takes nothing
     * without a key: the caller judges a manifest on a protected route alone, as it does a welcome.
     */
    async judge(m: { signed?: unknown; sig?: unknown; hostId?: unknown; updateKey?: unknown }): Promise<Gate> {
      const row = d.activeRow();
      const requirePin = (await d.requirePin?.()) === true;
      const offer = requirePin && !d.hasSocket() && isHostId(m.hostId) && goodUpdateKey(m.updateKey)
        ? { hostId: m.hostId, key: m.updateKey }
        : offerFor(row);
      return decide({
        signed: m.signed,
        sig: m.sig,
        rowHostId: row?.hostId ?? null,
        pin: row?.updateKey ?? null,
        shell: await d.shellKeys(),
        requirePin,
        offered: offer,
        canLearn: !!row && d.hasSocket(),
      });
    },

    ask,

    /**
     * The first pin, off a welcome alone: an up-to-date phone has no manifest to judge, and the
     * plan has every paired phone learn its key on its next protected connect. A key that differs
     * from the one held here waits for the gate, where a manifest signed by it can show the person's
     * answer is about the key that really signs this desktop's bundles.
     */
    async learn(): Promise<PinAnswer | "held"> {
      const row = d.activeRow();
      const offer = offerFor(row);
      if (!row || !offer || row.updateNo) return "held";
      if (row.updateKey && row.updateKey.key !== offer.key) return "held";
      if (row.hostId && row.hostId !== offer.hostId) return "held";
      const pins = await d.shellKeys();
      if (pins ? pins.some((p) => p.hostId === offer.hostId) : row.updateKey) return "held";
      return ask({ ...offer, change: false }, false);
    },

    /**
     * Take a desktop whose `gen` went backwards, same key: a restored backup or `--rollback`.
     * `pinUpdateKey` asks nothing for a key already pinned and keeps its `gen`, so the native reset
     * is forget then pin, each with its own dialog. A person who answers the first and not the
     * second is left with no native pin: the row still holds the key, so the JS check still stands,
     * and tapping the button again goes straight to the second question.
     */
    async restored(hostId: string, key: string): Promise<PinAnswer> {
      const row = d.activeRow();
      if (!row) return "later";
      if ((await d.shellKeys()) !== null) {
        const shell = d.shell();
        if (!shell || asking) return "later";
        asking = true;
        try {
          const f = await shell.forgetUpdateKey({ hostId, name: row.name });
          if (f?.forgotten !== true) return "later";
          const a = await askShell(shell, (await d.shellKeys()) ?? [], d.kv(), row, hostId, key);
          if (a !== "pinned") return a;
        } catch {
          return "later";
        } finally {
          asking = false;
        }
      } else if (!(await d.confirm(RESTORED_ASK))) {
        return "later";
      }
      return keepKey(d.kv(), row, hostId, key, 0) ? "pinned" : "later";
    },

    /** Take an Allow back, through the shell's dialog. The row that had it keeps a no, or the desktop's
     *  next greeting would ask at once. The row in use may only lean on that Allow: it was never asked, so
     *  no no is written for it, and the question does not name it. True when nothing of it is left. */
    async stop(): Promise<boolean> {
      const row = d.activeRow(), kv = d.kv(), shell = d.shell();
      if (!row?.hostId || !kv || !shell || asking) return false;
      asking = true;
      try {
        const pins = await d.shellKeys();
        const name = allowedHere(row, pins) ? row.name : ALLOWED_BEFORE;
        if ((await shell.forgetUpdateKey({ hostId: row.hostId, name }))?.forgotten !== true) return false;
        return readHosts(kv).filter((h) => h.hostId === row.hostId && h.updateKey)
          .map((h) => (!allowedHere(h, pins) || setHostUpdateNo(kv, h.id, true).ok) && setHostUpdateKey(kv, h.id, null).ok)
          .every(Boolean);
      } catch {
        return false;
      } finally {
        asking = false;
      }
    },

    /** A signed bundle landed: the high-water mark follows it, and only ever upward. A row that
     *  passed on another desktop's gets neither its key nor its mark. */
    taken(rowId: string, key: string, body: SignedBody): void {
      const row = d.activeRow();
      if (row?.id !== rowId || row.updateKey?.key !== key) return;
      keepKey(d.kv(), row, body.hostId, key, Math.max(row.updateKey.gen, body.gen));
    },
  };
}
