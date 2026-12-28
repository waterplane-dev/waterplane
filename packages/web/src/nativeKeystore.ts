/**
 * A key on this phone that only the person at it can use — the page's half of
 * `ShellKeystorePlugin` (packages/app). Generic: it wraps and unwraps bytes and
 * knows nothing about what they are for.
 *
 * The key is AES-256-GCM inside the Android Keystore (StrongBox when there is
 * one), or on iOS derived inside the Secure Enclave from an Enclave P-256 key
 * (`ShellKeystorePlugin.swift` says why), in one of two kinds. The default (`auth: "biometric"`, and every key an
 * older shell made) is bound per use to a STRONG biometric and invalidated when
 * a new fingerprint is enrolled. `generate({auth: "any"})` is opened by a
 * fingerprint OR the phone's PIN, pattern or password: it needs a screen lock,
 * not a finger, a new fingerprint leaves it alone, and removing or changing the
 * screen lock destroys it (iOS: Face ID/Touch ID for the default kind, the
 * passcode too for `any`). Either way every `wrap` / `unwrap` shows the system's
 * sheet; nothing here can use the key without one.
 *
 * Reached off the global Capacitor injects (`nativePlugin("Keystore")` ⇒
 * `Capacitor.Plugins.ShellKeystore`), like `nativeSave.ts`, so no native
 * dependency enters the bundle a browser downloads. In a plain browser, and in
 * an APK older than the plugin, `available()` is false and every call rejects
 * with `code: "unavailable"`.
 *
 * A refusal is a `KeystoreError` whose `code` is one word from
 * `KEYSTORE_CODES` — never a guess: anything the shell did not label is
 * `failed`, with the shell's message kept.
 */
import { PLAIN_ROUTE_NO_FINGERPRINT } from "@waterplane/shared";
import { plainHostRoute } from "./hostUrl.ts";
import { nativePlugin } from "./shellBridge.ts";
import { createStore, useStore } from "./sdk/store.ts";
import { approvalLines } from "./sdk/approvalLines.ts";

/** The refusal words. All but `unavailable` come from the shell. */
export const KEYSTORE_CODES = [
  "unavailable", // no plugin: a browser, or an APK older than it
  "noHardware", // no usable strong biometric on this phone, or one down for a moment; an `any` key does not need one
  "noneEnrolled", // biometric key: hardware, but no fingerprint enrolled. `any` key: no screen lock
  "keyInvalidated", // biometric key: a fingerprint was enrolled since. `any` key: the screen lock changed. Gone for good; a dead key an OEM words its own way reads `failed`
  "noKey", // no key under that alias
  "exists", // generate() without replace over an existing alias
  "cancelled", // the person (or the system) dismissed the sheet
  "lockout", // too many failed attempts; biometrics locked for now
  "plainRoute", // refused HERE, not by the shell: the desktop is reached over plain HTTP
  "busy", // another fingerprint sheet is already up
  "badInput", // missing alias, bad base64, or ciphertext/nonce/aad that does not authenticate
  "failed", // anything else
] as const;
export type KeystoreCode = (typeof KEYSTORE_CODES)[number];

export interface KeystoreError {
  code: KeystoreCode;
  message: string;
}

export interface KeystoreStatus {
  /** A strong biometric sensor exists and is usable. */
  hardware: boolean;
  /** …and at least one strong biometric is enrolled. */
  enrolled: boolean;
  /** The phone advertises a StrongBox keystore (iOS: a Secure Enclave). */
  strongBox: boolean;
  /** What the phone calls its sensor; only a shell that knows says (iOS). Read by `lockNouns.ts`. */
  biometry?: "faceID" | "touchID" | "opticID" | "none";
  /** What the phone calls its lock secret; only a shell that knows says (iOS: `passcode`). */
  credential?: "passcode";
}

/** What a fingerprint sheet says. `title` defaults natively to "Confirm it's you". */
export interface PromptText {
  title?: string;
  subtitle?: string;
  /** Several lines under the subtitle; an app shell from before it was read ignores it. */
  description?: string;
  /**
   * The machine watcher's latest signed report (`wp-integrity-envelope/1`, verbatim), or null. Filled
   * in here from `bindMachineEnvelope`'s source when the caller leaves it out; a shell that checks it
   * (`machineCheckInShell`) verifies it natively and leads the sheet's text with its verdict.
   */
  machineEnvelope?: string | null;
}

/** The shell's own reading of a machine report (`ShellMachineCheck`, Java and Swift). Android also draws it in every sheet. */
export interface MachineVerdict {
  word: "unpinned" | "noneGiven" | "malformed" | "badSignature" | "replay" | "stale" | "changed" | "unchanged" | "partial" | "otherMachine";
  /** The sentence the fingerprint sheet shows. */
  line: string;
  counter: number;
  ageSeconds: number;
  changes: number;
  checksFailed: number;
}

/** One machine's pinned watcher key (SHA-256 of its SPKI, lowercase hex and in groups of four). */
export interface MachinePin {
  /** The watcher's own id from its signed reports (not a waterplane host id). */
  hostId: string;
  hostName: string;
  fingerprint: string;
  fingerprintGrouped: string;
  highestCounter: number;
  /** Unix seconds when the key was last REPLACED, 0 for never. */
  replacedAt: number;
}

/** Which watcher keys the shell pinned: one per machine. */
export interface MachinePinStatus {
  pinned: boolean;
  pins?: MachinePin[];
  highestCounter: number;
}

/** Said once, quietly, beside the machine line on a shell without the native check. */
export const MACHINE_CHECK_UPDATE_APP = "Update the app to have it check the machine report.";

/** The first signed bytes an approval line rests on (`ApprovalLineDef.attestation`: the
 *  latest relayed envelope), so no approver can forget to hand it in. */
function firstAttestation(): string | null {
  for (const e of approvalLines()) {
    const a = e.attestation();
    if (typeof a === "string" && a) return a;
  }
  return null;
}

let machineSource: () => string | null = firstAttestation;

/** Replace where the machine report comes from (tests; default: the approval lines' attestation). */
export function bindMachineEnvelope(source: () => string | null): void {
  machineSource = source;
}

/**
 * `o` as the shell is handed it: on a shell that checks the machine report, ALWAYS with a
 * `machineEnvelope` key (the caller's string, else the bound source's, else null), so the
 * shell's line says "none given" rather than nothing; an older shell gets `o` unchanged. A phone whose
 * machine-report extension is absent or off (no approval line registered, no source bound) is not asked: the key stays
 * absent, so a phone without a watcher is not nagged (once a key is pinned the shell speaks anyway).
 */
export function withMachineEnvelope<T extends PromptText>(o: T, p: { machineStatus?: unknown } | null): T {
  if (!p || typeof p.machineStatus !== "function") return o;
  if (typeof o.machineEnvelope === "string" && o.machineEnvelope) return o;
  let env: string | null = null;
  try {
    // Inside the try: the registry behind `approvalLines()` throws until `App` has rendered, and the sealed
    // sign-ins' card is drawn INSTEAD of `App`. A throw here would refuse that unlock on every cold start.
    if (machineSource === firstAttestation && approvalLines().length === 0 && typeof o.machineEnvelope !== "string") return o;
    const e = machineSource();
    env = typeof e === "string" && e ? e : null;
  } catch { /* no source to ask, or a throwing one, is no report: the shell says so, and the prompt still opens */ }
  return { ...o, machineEnvelope: env };
}

/** A fresh reading for the lock, no sheet shown. Only a shell with `authenticate`
 *  answers. Unlike `status()`, `hardware` is false only for a sensor truly absent. */
export interface KeystoreLockStatus {
  hardware: boolean;
  /** False proves little alone: a down sensor or a lockout reads false too. */
  enrolled: boolean;
  /** The phone has a PIN, pattern or password. */
  screenLock: boolean;
  biometry?: KeystoreStatus["biometry"];
  credential?: KeystoreStatus["credential"];
}

/** How the sheet was passed. Said for the record; nothing may branch on it. */
export interface KeystoreAuthResult {
  method: "biometric" | "credential" | "unknown";
}

/** What opens a key: a strong biometric, or (`any`) the phone's PIN too. */
export type KeystoreKeyAuth = "biometric" | "any";
export interface KeystoreGenerate { alias: string; strongBox?: boolean; replace?: boolean; auth?: KeystoreKeyAuth }

type Plugin = {
  status(): Promise<KeystoreStatus>;
  has(o: { alias: string }): Promise<{ exists: boolean }>;
  generate(o: KeystoreGenerate): Promise<{ strongBox: boolean; auth?: KeystoreKeyAuth }>;
  wrap(o: { alias: string; dataB64: string; aadB64?: string } & PromptText): Promise<{ ctB64: string; nonceB64: string }>;
  unwrap(o: { alias: string; ctB64: string; nonceB64: string; aadB64?: string } & PromptText): Promise<{ dataB64: string }>;
  remove(o: { alias: string }): Promise<void>;
  /** Absent on a shell older than them: feature-detected, never assumed. */
  authenticate?(o: PromptText & { allowCredential?: boolean }): Promise<KeystoreAuthResult>;
  lockStatus?(): Promise<KeystoreLockStatus>;
  machineStatus?(): Promise<MachinePinStatus>;
  machineVerify?(o: { machineEnvelope: string | null }): Promise<MachineVerdict>;
  machinePin?(o: { spki: string; machineEnvelope: string }): Promise<{ pinned: boolean; fingerprint: string; unchanged: boolean }>;
  /** Absent on a shell from before pins could be removed. */
  machineUnpin?(o: { hostId: string }): Promise<{ removed: boolean; pinned: boolean }>;
};

let nounsAsked = false;

function plugin(): Plugin | null {
  const p = nativePlugin<Plugin>("Keystore");
  if (!p || typeof p.wrap !== "function") return null;
  if (!nounsAsked) {
    // Once, no sheet: what this phone calls its sensor, before a sentence needs it.
    nounsAsked = true;
    try {
      const read = typeof p.lockStatus === "function" ? p.lockStatus() : typeof p.status === "function" ? p.status() : null;
      if (read) void Promise.resolve(read).then(learnLockNouns, () => {});
    } catch { /* no reading: the default words stay */ }
  }
  return p;
}

/**
 * Any thrown value as a `KeystoreError`. Capacitor rejects with an Error
 * carrying the native `code`; a code this file does not know is `failed`
 * (never passed through), and the message survives either way.
 */
export function toKeystoreError(e: unknown): KeystoreError {
  const o = (e && typeof e === "object" ? e : {}) as { code?: unknown; message?: unknown; errorMessage?: unknown };
  const raw = typeof o.code === "string" ? o.code : "";
  const code = (KEYSTORE_CODES as readonly string[]).includes(raw) ? (raw as KeystoreCode) : "failed";
  const msg = typeof o.message === "string" && o.message ? o.message
    : typeof o.errorMessage === "string" && o.errorMessage ? o.errorMessage
    : typeof e === "string" ? e : code;
  return { code, message: msg };
}

/** True when `e` is a `KeystoreError` (what every method below rejects with). */
export function isKeystoreError(e: unknown): e is KeystoreError {
  return !!e && typeof e === "object" && (KEYSTORE_CODES as readonly string[]).includes((e as { code?: unknown }).code as string)
    && typeof (e as { message?: unknown }).message === "string";
}

const UNAVAILABLE = { code: "unavailable", message: "no biometric keystore in this app" } satisfies KeystoreError;

async function call<T>(fn: (p: Plugin) => Promise<T>): Promise<T> {
  const p = plugin();
  if (!p) throw UNAVAILABLE;
  try {
    return await fn(p);
  } catch (e) {
    throw toKeystoreError(e);
  }
}

/**
 * A fingerprint is the one thing a forged page must not be able to ask for, and
 * on plain HTTP a person on the network can forge what the page shows. So every
 * use of the key stops here, whichever screen asked: ONE gate, not one per card.
 */
function sealedCall<T>(fn: (p: Plugin) => Promise<T>): Promise<T> {
  if (plugin() && plainHostRoute()) {
    return Promise.reject({ code: "plainRoute", message: PLAIN_ROUTE_NO_FINGERPRINT } satisfies KeystoreError);
  }
  return call(fn);
}

export const nativeKeystore = {
  /** Is the plugin here at all? False in every browser and in older APKs. */
  available(): boolean {
    return plugin() !== null;
  },
  /** Sensor, enrolment and StrongBox — no fingerprint asked. */
  status(): Promise<KeystoreStatus> {
    return call(async (p) => {
      const r = await p.status();
      learnLockNouns(r);
      return r;
    });
  },
  has(o: { alias: string }): Promise<{ exists: boolean }> {
    return call(async (p) => ({ exists: !!(await p.has({ alias: o.alias }))?.exists }));
  },
  /** Make the key (`strongBox` defaults to true, falling back to the TEE).
   *  Rejects `exists` over an existing alias unless `replace`.
   *  Resolves with whether it landed in StrongBox (else the TEE). `auth` asks for that kind of key,
   *  and comes back only from a shell that made one: absent means an older shell ignored the ask
   *  and the key is biometric. */
  generate(o: KeystoreGenerate): Promise<{ strongBox: boolean; auth?: KeystoreKeyAuth }> {
    return call(async (p) => {
      const r = await p.generate(o);
      return { strongBox: !!r?.strongBox, ...(r?.auth === "biometric" || r?.auth === "any" ? { auth: r.auth } : {}) };
    });
  },
  /** One fingerprint: AES-GCM-encrypt `dataB64` (aad optional). The nonce is
   *  chosen by the Keystore; `ctB64` includes the 128-bit tag. */
  wrap(o: { alias: string; dataB64: string; aadB64?: string } & PromptText): Promise<{ ctB64: string; nonceB64: string }> {
    return sealedCall((p) => p.wrap(withMachineEnvelope(o, p)));
  },
  /** One fingerprint: decrypt what `wrap` produced, with the same aad. */
  unwrap(o: { alias: string; ctB64: string; nonceB64: string; aadB64?: string } & PromptText): Promise<{ dataB64: string }> {
    return sealedCall((p) => p.unwrap(withMachineEnvelope(o, p)));
  },
  remove(o: { alias: string }): Promise<void> {
    return call(async (p) => { await p.remove({ alias: o.alias }); });
  },
  /** Does this shell have the keyless prompt below? False on every APK before it. */
  canAuthenticate(): boolean {
    return typeof plugin()?.authenticate === "function";
  },
  /** One system sheet, no key behind it: a presence check. `allowCredential`
   *  (default true) lets it offer the phone's PIN. Rejects `unavailable` on an older shell.
   *  Not sealed: it uses no key and approves nothing a forged page could have worded. */
  authenticate(o: PromptText & { allowCredential?: boolean }): Promise<KeystoreAuthResult> {
    return call(async (p) => {
      if (!p.authenticate) throw UNAVAILABLE;
      return p.authenticate(withMachineEnvelope(o, p));
    });
  },
  /** A fresh reading, nothing asked of the person; safe while a sheet is up.
   *  Rejects `failed` when no reading can be made, `unavailable` on an older shell. */
  lockStatus(): Promise<KeystoreLockStatus> {
    return call(async (p) => {
      if (!p.lockStatus) throw UNAVAILABLE;
      const r = await p.lockStatus();
      learnLockNouns(r);
      return r;
    });
  },
  /** Does this shell verify the machine report natively and draw its line in every sheet? False on
   *  every APK before it, in a browser, and in the iPhone app (no native check there yet). */
  machineCheckInShell(): boolean {
    return typeof plugin()?.machineStatus === "function";
  },
  /** Which watcher key is pinned. No sheet. Rejects `unavailable` on an older shell. */
  machineStatus(): Promise<MachinePinStatus> {
    return call(async (p) => {
      if (!p.machineStatus) throw UNAVAILABLE;
      return p.machineStatus();
    });
  },
  /** The shell's verdict on `envelope` (null: none given). No sheet; a newer counter is remembered. */
  machineVerify(envelope: string | null): Promise<MachineVerdict> {
    return call(async (p) => {
      if (!p.machineVerify) throw UNAVAILABLE;
      return p.machineVerify({ machineEnvelope: typeof envelope === "string" && envelope ? envelope : null });
    });
  },
  /** ASK the shell to pin the watcher's key (`spki`: the report's `key.spki`; `machineEnvelope`: a
   *  report signed by it, which names the machine the key is pinned FOR). The shell shows its own
   *  sheet with the machine and the key's fingerprint to compare with the copy kept off the machine, and
   *  stores the key only after a fingerprint (the phone's PIN when it replaces one); the page cannot word or skip it. Sealed like wrap. */
  machinePin(o: { spki: string; machineEnvelope: string }): Promise<{ pinned: boolean; fingerprint: string; unchanged: boolean }> {
    return sealedCall(async (p) => {
      if (!p.machinePin) throw UNAVAILABLE;
      return p.machinePin({ spki: o.spki, machineEnvelope: o.machineEnvelope });
    });
  },
  /** ASK the shell to remove ONE machine's pinned key: its own sheet, behind the phone's PIN. `removed`:
   *  that machine had a key and it is gone; `pinned`: another machine still has one. */
  machineUnpin(hostId: string): Promise<{ removed: boolean; pinned: boolean }> {
    return sealedCall(async (p) => {
      if (!p.machineUnpin) throw UNAVAILABLE;
      return p.machineUnpin({ hostId });
    });
  },
};
export type NativeKeystore = typeof nativeKeystore;

/**
 * What this phone calls its sensor and its lock secret, for the app lock's and
 * the sealed sign-ins' sentences. A capability the shell reports, never a
 * platform name: `status()` / `lockStatus()` from a shell that knows answer
 * `biometry` (`faceID` | `touchID` | `opticID` | `none`) and `credential`
 * (`passcode`); a shell that sends neither (every Android one) keeps the
 * fingerprint-and-PIN words the sentences have always had.
 *
 * A plain latch, not a store: the words are read when a sentence is built, and
 * the first keystore reading (asked once, no sheet, when `plugin()` first finds the shell) sets them.
 */

export interface LockNouns {
  /** "Unlock with ___": `your fingerprint` | `Face ID`. */
  your: string;
  /** Before sheet/prompt/key/sensor: `fingerprint` | `Face ID`. */
  bio: string;
  /** "the phone has paused ___": `fingerprints` | `Face ID`. */
  paused: string;
  /** The lock secret: `PIN` | `passcode`. */
  pin: string;
  /** Where enrolment happens: `Android settings` | `Settings`. */
  settings: string;
  /** "___ on this phone, so …": `A fingerprint was added or removed` | `Face ID was changed`. */
  changedWas: string;
  /** "___ on this phone resets/loses …": `A fingerprint added or removed` | `A change to Face ID`. */
  change: string;
  /** "___ on this phone right now": `No fingerprint is enrolled` | `Face ID is not set up`. */
  noneSet: string;
  /** "___ first": `add a fingerprint in Android settings` | `set up Face ID in Settings`. */
  addOne: string;
  /** "update the ___": `Android app` | `app`. */
  shellApp: string;
}

export const FINGERPRINT_NOUNS: LockNouns = {
  your: "your fingerprint",
  bio: "fingerprint",
  paused: "fingerprints",
  pin: "PIN",
  settings: "Android settings",
  changedWas: "A fingerprint was added or removed",
  change: "A fingerprint added or removed",
  noneSet: "No fingerprint is enrolled",
  addOne: "add a fingerprint in Android settings",
  shellApp: "Android app",
};

const SENSOR_NAMES: Record<string, string> = { faceID: "Face ID", touchID: "Touch ID", opticID: "Optic ID", none: "Face ID or Touch ID" };

/** The nouns for one reading's `biometry`/`credential`; anything unrecognised keeps the defaults. */
export function nounsFor(r: { biometry?: unknown; credential?: unknown } | null | undefined): LockNouns {
  const name = typeof r?.biometry === "string" ? SENSOR_NAMES[r.biometry] : undefined;
  const pin = r?.credential === "passcode" ? "passcode" : FINGERPRINT_NOUNS.pin;
  if (!name) return pin === FINGERPRINT_NOUNS.pin ? FINGERPRINT_NOUNS : { ...FINGERPRINT_NOUNS, pin };
  return {
    your: name,
    bio: name,
    paused: name,
    pin,
    settings: "Settings",
    changedWas: `${name} was changed`,
    change: `A change to ${name}`,
    noneSet: `${name} is not set up`,
    addOne: `set up ${name} in Settings`,
    shellApp: "app",
  };
}

/** The words sentences use. ONE writer: `learnLockNouns`. A store, so a row that painted the
 *  default (Android) words before the shell's reading landed re-renders with the right ones. */
const nouns = createStore<LockNouns>(FINGERPRINT_NOUNS);

/**
 * Does this shell word its own lock, so it always honours `generate({auth: "any"})` and sends
 * its alerts from the desktop (APNs), not through a sign-in kept in the app? Read off the same
 * reading as the nouns; false in a browser, on a shell too old to say, and on every Android one.
 */
export async function shellMakesAnyKeys(): Promise<boolean> {
  try {
    if (nouns.get() === FINGERPRINT_NOUNS && nativeKeystore.available()) {
      await nativeKeystore.lockStatus().catch(() => nativeKeystore.status());
    }
  } catch { /* no reading: not known */ }
  return nouns.get() !== FINGERPRINT_NOUNS; // a reading carried `biometry`/`credential`: the shell words its own lock
}

/** The words sentences use now. */
export function lockNouns(): LockNouns {
  return nouns.get();
}

/** `lockNouns()` for a component: re-renders when the shell's reading changes the words. A row
 *  whose sentences call `lockNouns()` (directly or through `tokenSealWords.ts`) calls this once. */
export function useLockNouns(): LockNouns {
  return useStore(nouns);
}

/**
 * Ask the shell for its lock words at boot (no sheet), so the first sentence a lock or seal row
 * builds already has them. Nothing in a browser or a shell without the keystore.
 */
export function primeLockNouns(): void {
  plugin();
}

/** Take the words from a keystore reading. Only `nativeKeystore` calls this. A reading without the fields changes nothing. */
export function learnLockNouns(r: { biometry?: unknown; credential?: unknown } | null | undefined): void {
  if (!r || (r.biometry === undefined && r.credential === undefined)) return;
  nouns.set(nounsFor(r));
}
