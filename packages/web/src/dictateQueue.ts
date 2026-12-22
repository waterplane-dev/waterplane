/**
 * The recordings waiting to be read, and the pump that reads them.
 *
 * `useVoice.ts` used to do this inline: stop the microphone, POST the WAV, show
 * the answer or a toast. That is fine while the tunnel is fine, and it loses a
 * minute of somebody's speech the moment it is not — which is exactly what was
 * reported (see `dictateHold.ts` for the screenshot and the arithmetic). A
 * typed prompt on this app survives a dead link because it is QUEUED: parked
 * before it is sent, retried with a backoff, delivered when the link comes
 * back. This is that same promise for a spoken one.
 *
 * ── The shape ───────────────────────────────────────────────────────────────
 *
 *  - the WAV goes to IndexedDB (`dictations`) BEFORE any attempt, so the bytes
 *    outlive the request, the screen, and the app being killed;
 *  - the index of what is waiting is in localStorage (`dictateHold.ts` owns its
 *    rules and its words), so a cold start knows what it is holding;
 *  - one attempt at a time, oldest first — the desktop transcribes on one GPU
 *    and the words should come back in the order they were said;
 *  - an attempt bounds SILENCE, not the transfer (`STALL_MS`), for the reason
 *    `App.tsx`'s upload pump does: a 9 MB clip on a slow uplink is not a stall.
 *
 * ── Where the words land ────────────────────────────────────────────────────
 *
 * Whoever recorded the clip CLAIMS it (`claimDictation`), and gets the words if
 * it is still on screen — appended to what its box holds AT THAT MOMENT, never
 * to a snapshot from when the microphone opened (`appendDictation`). If it has
 * gone — a closed sheet, a reload, a phone put in a pocket for ten minutes —
 * the words go to the PAD, which is this app's home for words with no target
 * yet, and a toast says so. They are never dropped on the floor, and they never
 * overwrite something typed since.
 *
 * Nothing here sends anything a person has not sent: a transcription is a READ
 * of the audio, and the words arrive in a box a person then decides about. The
 * one exception is a clip the person already SENT (*Send unread*, `armed`):
 * when its box has gone, the words go where that Send aimed them — a work item
 * pinned to that session, run when it is free (`ArmedSend` in `dictateHold.ts`).
 */
import { DICTATE_AUTO, appendDictation, dictateAutoLangs, serializeDictateTerms } from "@waterplane/shared";
import { dictateTerms, offeredLangs } from "./dictateLang";
import { api, type UploadError } from "./api";
import { idbDel, idbGet, idbKeys, idbSet } from "./idb";
import { subscribeLink } from "./link";
import { rescueAuto, rescueFiledToast } from "./outbox";
import { RESCUE_WHY } from "./rescueFile";
import { LS, lsJsonUser, lsSetJsonUser } from "./storage";
import { showToast } from "./toast";
import {
  afterArmedFiled,
  afterMiss,
  armedCwd,
  armedFiledWords,
  armedFiling,
  armedRow,
  armedStaleWords,
  holdNews,
  holdRefusal,
  landRefusedWords,
  landedAwayWords,
  nextDue,
  saidNothing,
  nextWakeAt,
  releaseHold,
  type ArmedFiling,
  type ArmedSend,
  type HeldClip,
} from "./dictateHold";
import { randId } from "./randId";

/**
 * No progress for this long ⇒ the transfer is wedged; abort it and put the clip
 * back on the ladder. Same rule and same reason as `UPLOAD_STALL_MS`: XHR's own
 * `timeout` bounds the WHOLE request, which would kill a legitimate five-minute
 * clip on a slow uplink. What is bounded here is silence.
 */
const STALL_MS = 45_000;

/**
 * How long a clip waits when the words came back and the PAD would not take
 * them. The ordinary ladder is wrong here: nothing about the link is broken, so
 * retrying in two seconds re-uploads megabytes of audio, re-runs whisper, and
 * gets the same refusal — the condition only clears when a person clears space
 * on the pad. The clip is kept, because the words are still recoverable; it
 * simply asks again at a human interval.
 */
const PAD_FULL_WAIT_MS = 5 * 60_000;

/** The store in `idb.ts` these bytes live in. */
const STORE = "dictations";

let clips: HeldClip[] = [];
let loaded = false;
/** The clip currently on the wire, if any. One at a time, always. */
let sending: string | null = null;
/** The pump is walking the hold. Set synchronously — see `pumpDictations`. */
let pumping = false;
let wake = 0;
const landers = new Map<string, (text: string) => boolean>();
const listeners = new Set<() => void>();
/** Armed clips handed to the desktop on this page — how the box that armed them
 *  tells "sent from here" from "lost" (`useVoice`'s `settle`). */
const filedArmed = new Set<string>();
/**
 * What an armed landing needs from the compose bar, bound by it (`useArmedSeam`):
 *  - `file` — the bar's own `queueBacklog` (`false` online, `true` offline, `null` refused);
 *  - `clearDraft` — the typed part leaves the session's draft once it went in
 *    the work item: `cleared`, `kept` (the draft changed since Send — left
 *    exactly as it is), `none` (nothing was typed);
 *  - `repoName` — the repo as the receipt names it.
 * Unbound (boot, before the bar mounts) an armed clip waits rather than being
 * read and filed the ordinary way.
 */
export interface ArmedSeam {
  file(f: ArmedFiling): boolean | null;
  clearDraft(sid: string, base: string): "cleared" | "kept" | "none";
  repoName(cwd: string): string;
}
let armedSeam: ArmedSeam | null = null;
export function bindArmedSend(seam: ArmedSeam | null): void { armedSeam = seam; }

/**
 * A decided send, filed the way it aimed (`armedFiling`), with its typed part
 * taken out of that session's draft while the draft is still exactly it. `null`
 * = nothing filed: the seam is not bound, or the queue refused the row (and
 * said why). Shared by a landing whose box had gone and by the phone
 * recogniser's flush as the app goes to the background (`useUnreadSend`).
 */
export function fileArmed(armed: ArmedSend, text: string): { offline: boolean; draftKept: boolean; repo: string; fresh: boolean } | null {
  const seam = armedSeam;
  if (!seam) return null;
  const f = armedFiling(armed, text);
  const offline = seam.file(f);
  if (offline === null) return null;
  const draft = seam.clearDraft(armed.sid, armed.base);
  return { offline, draftKept: draft === "kept", repo: seam.repoName(f.repoDir), fresh: !f.targetSessionId };
}

// ── The index ───────────────────────────────────────────────────────────────

function load(): HeldClip[] {
  if (loaded) return clips;
  loaded = true;
  const raw = lsJsonUser<unknown>(LS.dictations, [], "held dictations");
  clips = Array.isArray(raw)
    ? raw.filter((c): c is HeldClip => !!c && typeof (c as { id?: unknown }).id === "string")
      .map((c) => ({ ...c, tries: Number(c.tries) || 0 }))
    : [];
  return clips;
}

function save(next: HeldClip[]): void {
  clips = next;
  lsSetJsonUser(LS.dictations, next, "held dictations");
  emit();
}

function emit(): void { for (const fn of listeners) fn(); }

/** What the microphone buttons draw from: how many are waiting, and whether one
 *  is on the wire right now. */
export interface DictateHoldState { held: number; sending: boolean }

export function dictationState(): DictateHoldState {
  return { held: load().length, sending: sending !== null };
}

/** The ids still waiting to be read — how a box tells its own clip landed,
 *  went elsewhere or was dropped (`useVoice`'s `finish`). */
export function heldDictationIds(): Set<string> {
  return new Set(load().map((c) => c.id));
}

/** Held clips that carry a Send unread: a box that refused one still waits for
 *  it — the queue files it, or rescues it, and either way drops it. */
export function armedDictationIds(): Set<string> {
  return new Set(load().filter((c) => c.armed).map((c) => c.id));
}

/** Was this clip handed to the desktop as the person's own send? */
export function wasFiledArmed(id: string): boolean { return filedArmed.has(id); }

/**
 * *Send unread*: persist the decision on the clips it waits for, so it outlives
 * this page (`ArmedSend`). A clip parked after this (the microphone was still
 * open) is armed at `holdDictation`.
 */
export function armDictations(ids: readonly string[], armed: ArmedSend): void {
  const want = new Set(ids);
  if (!load().some((c) => want.has(c.id))) return;
  // The typed part travels with the FIRST of them only — two clips must not send it twice.
  let first = true;
  save(load().map((c) => {
    if (!want.has(c.id)) return c;
    const a = { ...armed, base: first ? armed.base : "" };
    first = false;
    return { ...c, armed: a };
  }));
}

/** The person called the send off (or it went from the box): the clips are plain recordings again. */
export function disarmDictations(token: string): void {
  if (!load().some((c) => c.armed?.token === token)) return;
  save(load().map((c) => (c.armed?.token === token ? { ...c, armed: undefined } : c)));
}

export function subscribeDictations(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// ── Parking a recording ─────────────────────────────────────────────────────

/**
 * Park a recording and start trying to read it. The id is what a caller claims
 * the words with; a REASON instead means nothing was kept, and the caller says
 * so rather than pretending the audio is safe.
 *
 * The bytes are written BEFORE the index, and the index is what the pump reads:
 * an id that has no blob behind it is a promise this module cannot keep, which
 * is the same rule `queueImageUpload` follows for an attachment.
 */
export async function holdDictation(wav: Blob, o: { seconds: number; lang?: string; armed?: ArmedSend; home?: string }): Promise<{ id: string } | { error: string }> {
  const held = load();
  const refusal = holdRefusal(held, wav.size);
  if (refusal) return { error: refusal };
  const id = `d_${Date.now().toString(36)}_${randId(6)}`;
  await idbSet(STORE, id, wav);
  // Written, and CHECKED — by key, never by reading the blob back: `idbSet`
  // swallows a quota refusal, and an index entry with no bytes behind it is a
  // promise this module cannot keep (`queueImageUpload`'s rule for a picture).
  if (!(await idbKeys(STORE)).includes(id)) {
    return { error: "this device would not store the recording, so it was not kept" };
  }
  const armed = o.armed;
  save([...load(), { id, ts: Date.now(), seconds: o.seconds, bytes: wav.size, lang: o.lang, tries: 0, ...(armed ? { armed } : {}), ...(o.home ? { home: o.home } : {}) }]);
  void pumpDictations();
  return { id };
}

/**
 * "These words are mine" — the box that recorded the clip, for as long as it is
 * on screen. The callback answers whether it actually took them; anything else
 * (it returned false, or it was never registered because the app has since
 * reloaded) sends them to the pad.
 */
export function claimDictation(id: string, land: (text: string) => boolean): () => void {
  landers.set(id, land);
  return () => { if (landers.get(id) === land) landers.delete(id); };
}

/**
 * "Words for this home are mine" — a box that stays the same box across a
 * remount or a reload (`VoiceBox.home`). Asked only when the clip's own claim
 * is gone, and only for a clip parked with that home: the newest box of a home
 * on screen takes them, appended to what it holds AT LANDING.
 */
const homes = new Map<string, (text: string) => boolean>();
export function adoptDictations(home: string, land: (text: string) => boolean): () => void {
  homes.set(home, land);
  return () => { if (homes.get(home) === land) homes.delete(home); };
}

/** Forget one clip completely — index, bytes and any claim on it. */
function drop(id: string): void {
  landers.delete(id);
  save(load().filter((c) => c.id !== id));
  void idbDel(STORE, id);
}

// ── The pump ────────────────────────────────────────────────────────────────

/**
 * Work through whatever is due, oldest first, one at a time.
 *
 * The busy flag is set SYNCHRONOUSLY and the walk is a loop rather than a tail
 * call, and both are the same rule: `holdDictation`, a reconnect and the wake
 * timer all call this, and two of them landing in the same tick either side of
 * an `await` would put one recording on the wire twice. Every branch below
 * either drops the clip or gives it a future `retryAt`, so the loop always
 * makes progress and always ends at `schedule()`.
 */
export async function pumpDictations(): Promise<void> {
  if (pumping) return;
  pumping = true;
  try {
    for (;;) {
      // An armed clip needs the queue and the compose bar mounted to go where
      // its Send aimed it; at boot they are a render away, so it waits for them
      // rather than being read early and filed the wrong way.
      const ready = !!armedSeam;
      const clip = nextDue(load().filter((c) => ready || !c.armed), Date.now());
      if (!clip) { schedule(ready); return; }
      await attempt(clip);
    }
  } finally { pumping = false; }
}

/** One recording, one attempt. Leaves the clip dropped or backed off. */
async function attempt(clip: HeldClip): Promise<void> {
  const blob = await idbGet<Blob>(STORE, clip.id);
  if (!blob) {
    // The one unrecoverable case, and it is said plainly rather than silently:
    // storage pressure (or a browser clearing site data) took the audio. There
    // is nothing to retry — a retry would upload nothing.
    drop(clip.id);
    showToast("a recording waiting to be read is no longer on this device");
    return;
  }

  sending = clip.id;
  emit();
  const ctrl = new AbortController();
  let stall = 0;
  const armStall = () => {
    window.clearTimeout(stall);
    stall = window.setTimeout(() => ctrl.abort(), STALL_MS);
  };
  armStall();
  try {
    const terms = serializeDictateTerms(dictateTerms());
    // An `auto` clip carries the pill's languages: whisper mis-guesses short
    // clips (as Icelandic) and the desktop re-reads those pinned to these.
    const langs = !clip.lang || clip.lang === DICTATE_AUTO ? dictateAutoLangs(offeredLangs().map((c) => c.code)) : undefined;
    const answer = await api.dictate(blob, { lang: clip.lang, langs, terms, signal: ctrl.signal, onProgress: armStall });
    // A reason IS the desktop's answer about this audio — no model installed,
    // nothing said, not a shape it can read. None of those change on a retry,
    // so the clip goes and the sentence is shown.
    if ("error" in answer) { drop(clip.id); showToast(answer.error); }
    else await landWords(clip, answer.text);
  } catch (err) {
    if ((err as UploadError)?.permanent) { drop(clip.id); showToast((err as Error).message); }
    else miss(clip);
  } finally {
    window.clearTimeout(stall);
    sending = null;
    emit();
  }
}

/** An attempt nobody answered: back on the ladder, and said ONCE. */
function miss(clip: HeldClip): void {
  const next = afterMiss(clip, Date.now());
  const first = !clip.told;
  save(load().map((c) => (c.id === clip.id ? { ...next, told: true } : c)));
  // Said once. A sentence per retry would be a toast every few seconds about a
  // condition that has not changed, and the button already says it is holding.
  if (first) showToast(holdNews(clip));
}

/** Hand the words over: to the box that asked, or to the pad. */
async function landWords(clip: HeldClip, text: string): Promise<void> {
  const said = text.trim();
  if (!said || saidNothing(said)) { drop(clip.id); showToast("nothing was said"); return; }
  const take = landers.get(clip.id);
  if (typeof take === "function" && take(said)) { drop(clip.id); return; }
  // Its own mic has gone, but the box it was said into is back on screen (`homes`).
  const adopt = clip.home ? homes.get(clip.home) : undefined;
  if (typeof adopt === "function" && adopt(said)) { drop(clip.id); return; }
  // Re-read: `clip` is from before the transcription's await, and the Send may have been called off since.
  const armed = load().find((c) => c.id === clip.id)?.armed;
  if (armed && landArmed(clip, armed, said)) return;
  // Automatic rescue: a marked, held row in the repo's backlog (the active / last-visited
  // session's — a clip does not carry its own), the pad only where no repo is known or the
  // filing was refused (`rescueFile.ts`). A crash between the queue write and `drop` can
  // file the same words twice; that is the cheaper side of "never lost".
  const out = rescueAuto({ text: said, why: RESCUE_WHY.dictation });
  const refusal = out.where === "pad" ? out.refusal : null;
  if (refusal) {
    // The pad refuses rather than sheds when it is full, and so does this: the
    // clip STAYS, on the ladder, so the words can still be recovered once
    // there is room. Nothing is destroyed for being late.
    // An armed clip down here was not sent as the person's Send: unarmed, so the box that waits on it settles.
    save(load().map((c) => (c.id === clip.id
      ? { ...c, tries: c.tries + 1, retryAt: Date.now() + PAD_FULL_WAIT_MS, told: true, armed: undefined }
      : c)));
    if (!clip.told) showToast(landRefusedWords(refusal));
    return;
  }
  drop(clip.id);
  showToast(out.where === "backlog" ? `${rescueFiledToast(out.cwd, out.offline)} (dictation, ${clip.seconds}s)` : landedAwayWords(clip.seconds));
}

/**
 * An armed clip whose box has gone: the words go where the person's Send aimed
 * them. True when they were taken (filed, or kept on the ladder because the
 * queue is not there yet); false sends them down the ordinary rescue — the
 * decision was too old, or the queue refused the row.
 */
function landArmed(clip: HeldClip, armed: ArmedSend, said: string): boolean {
  const row = armedRow(armed, said, Date.now());
  if (row.stale) {
    const out = rescueAuto({ text: row.text, cwd: armedCwd(armed), why: RESCUE_WHY.dictation });
    if (out.where === "pad" && out.refusal) return false; // the ordinary path keeps the clip and says why
    filedArmed.add(clip.id); // said here; the box that armed it says nothing more
    drop(clip.id);
    showToast(armedStaleWords(clip.seconds));
    return true;
  }
  // The bar went away between the pump's check and now: keep the clip, ask again shortly.
  if (!armedSeam) {
    save(load().map((c) => (c.id === clip.id ? { ...c, retryAt: Date.now() + ARMED_WAIT_MS } : c)));
    return true;
  }
  const out = fileArmed(armed, row.text);
  if (!out) return false; // refused (it names an upload that will never land): rescued, held, said
  filedArmed.add(clip.id);
  save(afterArmedFiled(load(), armed.token));
  drop(clip.id);
  showToast(armedFiledWords({ seconds: clip.seconds, ...out }));
  return true;
}

/** How soon an armed clip asks again while the compose bar is not mounted. */
const ARMED_WAIT_MS = 1_000;

/** Look again when the nearest backoff is up. One timer for the whole hold. */
function schedule(ready = true): void {
  window.clearTimeout(wake);
  const now = Date.now();
  const at = nextWakeAt(load(), now);
  // Armed clips waiting for the queue to mount: look again in a second.
  const armedWait = !ready && load().some((c) => c.armed) ? now + ARMED_WAIT_MS : null;
  const next = at === null ? armedWait : armedWait === null ? at : Math.min(at, armedWait);
  if (next === null) return;
  wake = window.setTimeout(() => { void pumpDictations(); }, Math.max(250, next - now));
}

/** A link that just came back is new information: every backoff computed while
 *  it was down is stale, so the whole hold is released and tried at once. */
export function releaseDictations(): void {
  if (!load().some((c) => c.retryAt)) { void pumpDictations(); return; }
  save(releaseHold(load()));
  void pumpDictations();
}

// ── Boot ────────────────────────────────────────────────────────────────────

/**
 * Pick up whatever this phone was holding and keep trying — installed in
 * `main.tsx` above `App`, for the case the feature exists for: the app was
 * killed with words in it, and nobody has to open the right screen for them to
 * come back.
 *
 * It also sweeps blobs the index no longer names. That is not tidiness: those
 * are megabytes of audio that would otherwise sit in IndexedDB for ever, on the
 * one device whose storage the send queue's images are also competing for.
 */
export function installDictations(): void {
  load();
  window.addEventListener("online", releaseDictations);
  // The TRANSITION, not the state: this store emits for every ping and byte
  // counted, and releasing on each of them would rewrite the index continuously
  // while the link is perfectly fine.
  let wasOpen = false;
  subscribeLink((s) => {
    const open = s.status === "open";
    if (open && !wasOpen) releaseDictations();
    wasOpen = open;
  });
  void sweepOrphans();
  void pumpDictations();
}

async function sweepOrphans(): Promise<void> {
  const keys = await idbKeys(STORE);
  const known = new Set(load().map((c) => c.id));
  for (const k of keys) if (!known.has(k)) void idbDel(STORE, k);
}

/** Append transcribed words to what a box holds NOW — re-exported so the two
 *  microphone chromes reach for one rule rather than writing `base + text`. */
export { appendDictation };

/**
 * Throw away every recording still waiting to be read — the storage screen's
 * button (`storageAudit.ts`).
 *
 * Nobody can re-say a sentence, so this is a `keep` row that asks twice. Two
 * things make it more than an `idbClear`:
 *
 *  - **the index and the bytes go together.** They live in two different
 *    stores (localStorage and IndexedDB) and this module's whole contract is
 *    that an index entry always has bytes behind it — clearing one side leaves
 *    the pump chasing ids whose audio is gone, which is the failure
 *    `holdDictation` writes the bytes first to avoid.
 *  - **the clip on the wire right now is left alone.** It is mid-send; its
 *    words may be about to land, and deleting its audio under the request
 *    turns a transcription that was working into a loss. It stays held and is
 *    reported back, so the screen can say the number it did not take.
 */
export async function forgetDictations(): Promise<{ dropped: number; bytes: number; kept: number }> {
  const held = load();
  const busy = sending;
  const doomed = held.filter((c) => c.id !== busy);
  for (const c of doomed) await idbDel(STORE, c.id);
  save(held.filter((c) => c.id === busy));
  return {
    dropped: doomed.length,
    bytes: doomed.reduce((n, c) => n + (c.bytes || 0), 0),
    kept: held.length - doomed.length,
  };
}
