/**
 * The voice screen's state and its ONE writer: every answer of the desktop about the voice, and about who writes the
 * summaries, comes through here, and the player asks here whether there is a voice at all. Rules and words are
 * `voiceLogic.ts`'s and `writerLogic.ts`'s.
 *
 * The desktop decides what is true (`voiceStatus`), the phone only holds what the person is waiting for
 * (`voiceAsk`). Nothing is downloaded, chosen, removed or spoken without a tap, and a refusal is shown in the
 * desktop's own words.
 */
import { core, createStore, featureSheetId, pluginClient, type LeaveReason } from "@waterplane/sdk";
import type { EngineId, ReadAloudMethods, ServerVoice, VoiceStatus, WriterId } from "../../shared/wire.mts";
import type { Ask } from "../playerLogic.ts";
import { playOnce, sound } from "../sound.ts";
import { helpLeftVoice } from "../state.ts";
import { NOT_HEARD, NO_FORM, SAMPLE, SERVER, afterStatus, askFor, becameReady, isWaiting, onLeave, onCover, overWhy, type ServerForm, type VoiceAsk } from "./voiceLogic.ts";
import { NO_PICK, addressShown, afterChoice, leftPick, looked, lookedThere, looking, lookingThere, typeAddress, type WriterPick } from "./writerLogic.ts";

/** The one client of the desktop half; the player asks through it too. (Mapped, because an interface has no index signature.) */
export const readAloud = pluginClient<{ [K in keyof ReadAloudMethods]: ReadAloudMethods[K] }>("read-aloud");

/** Not persisted: a reload has nothing half-done to come back to. */
export const VOICE_SHEET = featureSheetId("read-aloud", "voice");
export function openVoice(): void { core().nav.open(VOICE_SHEET); }
/** The same screen, at the part that says who writes the summaries. */
export const toWriter = createStore(false);
export function openWriter(): void { toWriter.set(true); openVoice(); }
export function closeVoice(): void { core().nav.close(VOICE_SHEET); }

/** The desktop's last word on the voice; null until it has said something. */
export const voiceStatus = createStore<VoiceStatus | null>(null);
/** Why the last look failed, as a sentence; null after one that did not. */
export const voiceProblem = createStore<string | null>(null);
export const voiceAsk = createStore<VoiceAsk | null>(null);
/** A set-up ended well while this app was open, and the screen has not been left since. */
export const justSetUp = createStore(false);
/** What a tap on listen asked for while there was no voice. Offered here once there is one, forgotten when the screen is left. */
export const heldAsk = createStore<Ask | null>(null);
export const serverForm = createStore<ServerForm>(NO_FORM);
/** The models on offer, and what is picked or typed there and not saved. */
export const writerPick = createStore<WriterPick>(NO_PICK);

function take(s: VoiceStatus): void {
  const before = voiceStatus.get();
  if (becameReady(before, s)) justSetUp.set(true);
  writerPick.set((p) => afterChoice(p, before, s));
  voiceProblem.set(null);
  voiceStatus.set(s);
  void goOn(s);
}

/** Ask the desktop how the voice stands. Null when it did not say; `voiceProblem` then has the sentence. */
export async function refreshVoice(): Promise<VoiceStatus | null> {
  const r = await readAloud.read("status", {});
  if (!r.ok) { voiceProblem.set(r.error); return null; }
  take(r.result);
  return r.result;
}

/** The desktop's `status` push. Anything that is no status is dropped: the next look asks again. */
export function noteVoicePush(data: unknown): void {
  const s = data as Partial<VoiceStatus> | null;
  if (s && typeof s === "object" && typeof s.engine === "string" && s.setup && Array.isArray(s.voicesInstalled) && s.server) take(s as VoiceStatus);
}

async function configure(change: ReadAloudMethods["configure"]["args"]): Promise<string | null> {
  const r = await readAloud.call("configure", change);
  if (!r.ok) return r.error;
  take(r.result);
  return null;
}

// ── a voice's row ──

/** Is this still what the person is waiting for? */
const mine = (n: number): boolean => voiceAsk.get()?.n === n;
const move = (n: number, to: Partial<VoiceAsk>): void => voiceAsk.set((a) => (a?.n === n ? { ...a, ...to } : a));
const isHere = (who: string): boolean => who === SERVER || !!voiceStatus.get()?.voicesInstalled.includes(who);

/** The voice is not on the desktop yet: fetch it, and hold what was asked until a status says that it is there. */
async function fetchFirst(who: string, wish: "choose" | "hear"): Promise<void> {
  const before = voiceAsk.get(), ask = askFor(before, Date.now(), who, wish);
  voiceAsk.set(ask);
  if (ask.n === before?.n) return;
  const r = await readAloud.call("setup", { voice: who });
  move(ask.n, r.ok ? { at: "fetch" } : { at: "failed", why: r.error });
  if (r.ok) take(r.result);
}

/** A status came in while a request waits. */
async function goOn(s: VoiceStatus): Promise<void> {
  const ask = voiceAsk.get(), next = afterStatus(ask, s);
  if (!ask || next === "none" || next === "wait") return;
  if (next === "over") {
    // A status that was written before the download began says the same, so look once more before giving up.
    move(ask.n, { at: "ask" });
    const r = await readAloud.read("status", {});
    if (r.ok && afterStatus({ ...ask, at: "fetch" }, r.result) !== "over") { move(ask.n, { at: "fetch" }); take(r.result); return; }
    move(ask.n, { at: "failed", why: r.ok ? overWhy(r.result) : r.error });
    return;
  }
  move(ask.n, { at: ask.hear ? "make" : "ask" });
  const why = ask.choose ? await configure({ voice: ask.who }) : null;
  if (why) move(ask.n, { at: "failed", why });
  else if (!ask.hear) voiceAsk.set((a) => (a?.n === ask.n ? null : a));
  else if (mine(ask.n)) await speak(ask);
}

async function speak(ask: VoiceAsk): Promise<void> {
  const r = await readAloud.read("say", { text: SAMPLE, reading: `voice-${ask.n}`, ...(ask.who === SERVER ? {} : { voice: ask.who }) });
  if (!mine(ask.n)) return;
  if (!r.ok) { move(ask.n, { at: "failed", why: r.error }); return; }
  move(ask.n, { at: "speak" });
  const trouble = await playOnce(r.result).catch(() => "broken" as const);
  if (trouble) { move(ask.n, { at: "failed", why: NOT_HEARD[trouble] }); return; }
  voiceAsk.set((a) => (a?.n === ask.n ? null : a));
}

/** "hear it", on a voice or on the speech server; "stop" while that one speaks. */
export function hear(who: string): void {
  const on = voiceAsk.get();
  if (on?.who === who && on.at === "speak") { sound.stopOnce(); return; }
  if (on?.who === who && on.at === "make") return;
  sound.unlock(); // In the tap itself: the clip comes seconds later, and a browser then lets only an element a tap started play.
  if (!isHere(who)) { void fetchFirst(who, "hear"); return; }
  const ask: VoiceAsk = { n: Date.now(), who, choose: false, hear: true, at: "make", why: null };
  voiceAsk.set(ask);
  sound.stopOnce(); // Another row's sample ends here, not when this one is made.
  void speak(ask);
}

export async function choose(who: string): Promise<void> {
  if (!isHere(who)) { await fetchFirst(who, "choose"); return; }
  // An earlier choice that still waits for its download would otherwise undo this one.
  voiceAsk.set((a) => (isWaiting(a) ? null : a));
  const why = await configure({ voice: who });
  if (why) voiceAsk.set({ n: Date.now(), who, choose: true, hear: false, at: "failed", why });
}

// ── the rest of the screen ──

const orSay = (why: string | null): void => { if (why) core().say.toast(why); };

export async function setUp(): Promise<void> {
  const r = await readAloud.call("setup", {});
  if (r.ok) take(r.result); else orSay(r.error);
}

export async function removeVoice(): Promise<void> {
  const r = await readAloud.call("remove", {});
  if (r.ok) take(r.result); else orSay(r.error);
}

/** Pocket is used at once. The server is only picked: it needs an address, so its form opens and saving uses it. */
export async function pickEngine(engine: EngineId): Promise<void> {
  serverForm.set((f) => ({ ...f, open: engine === "server", why: null }));
  if (engine === "pocket" && voiceStatus.get()?.engine === "server") orSay(await configure({ engine }));
}

export function editServer(change: Partial<ServerVoice>): void {
  const saved = voiceStatus.get()?.server;
  if (saved) serverForm.set((f) => ({ ...f, why: null, draft: { ...(f.draft ?? saved), ...change } }));
}

export async function saveServer(): Promise<void> {
  const saved = voiceStatus.get()?.server;
  if (!saved) return;
  const server = serverForm.get().draft ?? saved;
  const why = await configure({ engine: "server", server });
  // Typed on while the desktop looked at it: that is newer than what was saved, so it stays.
  serverForm.set((f) => (why ? { ...f, why } : f.draft && f.draft !== server ? f : NO_FORM));
}

// ── who writes the summaries ──

async function saveWriter(change: ReadAloudMethods["configure"]["args"]): Promise<void> {
  writerPick.set((p) => ({ ...p, refused: null }));
  const refused = await configure(change);
  if (refused) writerPick.set((p) => ({ ...p, refused }));
}

/** A local model that was chosen before writes again at once. With none chosen the list only opens: nothing is saved until one is tapped. */
export async function pickWriter(writer: WriterId): Promise<void> {
  const s = voiceStatus.get();
  if (!s) return;
  // Away from the local models, the address looked at is forgotten: the way back starts at the desktop's own answer.
  writerPick.set((p) => ({ ...(writer !== "local" ? { ...NO_PICK, look: p.look + 1 } : p), open: writer === "local" && !s.local, refused: null }));
  if (s.writer !== writer && (writer !== "local" || s.local)) await saveWriter({ writer });
}

export async function chooseModel(model: string): Promise<void> {
  const url = writerPick.get().list?.url ?? voiceStatus.get()?.local?.url;
  if (url) await saveWriter({ writer: "local", local: { url, model } });
}

export async function lookForModels(): Promise<void> {
  writerPick.set(looking);
  const { look, at } = writerPick.get();
  const r = await readAloud.read("models", at === null ? {} : { url: at });
  writerPick.set((p) => looked(p, look, r));
}

export function toggleAddress(): void { writerPick.set((p) => ({ ...p, address: { ...p.address, open: !p.address.open, why: null } })); }
export function editAddress(typed: string): void { writerPick.set((p) => typeAddress(p, typed)); }

/** The typed address is kept by finding models there: they are what is listed from then on. */
export async function lookThere(): Promise<void> {
  const s = voiceStatus.get(), p = writerPick.get();
  if (!s || p.address.asking) return;
  const url = addressShown(s, p).trim();
  writerPick.set(lookingThere);
  const r = await readAloud.read("models", { url });
  writerPick.set((now) => lookedThere(now, url, r));
}

/** The screen's `onLeave`. Covered (the help is over it), it holds all it shows and only the sample stops. Closed,
 *  what was typed for a server stays for the next time. */
export function leaveVoice(reason: LeaveReason): void {
  sound.stopOnce();
  if (reason === "cover") { voiceAsk.set(onCover); return; }
  helpLeftVoice();
  justSetUp.set(false);
  heldAsk.set(null);
  voiceAsk.set(onLeave);
  serverForm.set((f) => (f.draft ? { ...f, why: null } : NO_FORM));
  writerPick.set(leftPick);
}
