/**
 * "Keep my things first": before this app's storage is cleared, what is only on this phone goes to the desktop. Unsent words become rescued rows in the
 * backlog of their repo (`rescueFile.ts`), or of the workspace where they name no repo; choices of this phone go into one synced document that its next
 * pairing takes back (`keptDoc.ts`). Never a sign-in and never a key (`clearing.ts`). It says "kept" only of what the desktop has answered for, and names the rest.
 */
import { RESCUE_WHY, parkedKeyFor, type Rescued } from "@waterplane/shared";
import { core } from "../core/api.ts";
import { draftMoved } from "../core/compose/draftStore.ts";
import { outboxRef } from "../core/queue/store.ts";
import { endStartBrowse, held, resetChoices, setStartWords, startBrowse, startWords } from "../core/start/startStore.ts";
import { activeHostId, browserKV, readHosts } from "../hosts.ts";
import { clearSheetDraft, isSheetCopy, rescueAuto, saveDraft } from "../outbox.ts";
import { rescueQueue } from "../rescueFile.ts";
import { LS, lsDel, lsGet, lsJson, lsSet, lsSetChecked } from "../storage.ts";
import { syncStateOf } from "../syncState.ts";
import { desktopHolds, onAdopt, onSettingsChange } from "../settings.ts";
import { CLEARED } from "./clearing.ts";
import { keptEntry, keptFor, keptWith, mergeKept, phonesOf } from "./keptDoc.ts";

export interface KeepResult { words: number; choices: number; still: string[] }
export const keepWait = { ms: 25_000 };
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Every unsent text and how to let go of it here, once something else has it. */
function drafts(): { text: string; cwd?: string; clear: () => void }[] {
  const texts = (key: string): [string, string][] => Object.entries(lsJson<Record<string, unknown>>(key, {})).filter((x): x is [string, string] => typeof x[1] === "string" && !!x[1].trim());
  const single = (key: string) => { const t = lsGet(key)?.trim(); return t ? [{ text: t, clear: () => lsDel(key) }] : []; };
  return [
    ...texts(LS.composeDrafts).map(([id, text]) => ({ text, cwd: core().world.sessions.find((s) => s.id === id)?.cwd, clear: () => { saveDraft(id, ""); draftMoved.set({ id, text }); } })),
    // A sheet's copy of a box's words: the box itself is below.
    ...texts(LS.composeSheets).filter(([key]) => !isSheetCopy(key)).map(([key, text]) => ({ text, clear: () => clearSheetDraft(key) })),
    ...single(LS.compose), ...single(LS.backlogDraft), ...single(LS.fanoutText),
    // The box and what "earlier" wrote over are cleared apart: one of them kept here must not go with the other.
    ...(startBrowse.get().stash.trim() ? [{ text: startBrowse.get().stash.trim(), clear: endStartBrowse }] : []),
    ...(startWords.get().trim() ? [{ text: startWords.get().trim(), clear: () => { setStartWords(""); resetChoices(); } }] : []),
  ];
}

/** Every key that holds typed or spoken words, and the remarks on files: from `CLEARED`, so a new one is not forgotten here. */
const PARKED = (Object.keys(CLEARED) as (keyof typeof LS)[]).filter((k) => CLEARED[k] === "words" || k === "fileRemarks").map((k) => LS[k]);
const any = (v: unknown): boolean => (typeof v === "string" ? !!v.trim() : !!v && typeof v === "object" && Object.values(v).some(any));
function holdsWords(raw: string | null): boolean {
  if (!raw?.trim()) return false;
  try { const v: unknown = JSON.parse(raw); return typeof v === "number" || typeof v === "boolean" || any(v); } catch { return true; } // a plain text
}

/** Words written for another desktop: they can only go there, and only once that one is open. */
function elsewhere(): string[] {
  const kv = browserKV(), active = kv && activeHostId(kv);
  return !kv ? [] : readHosts(kv).filter((h) => h.id !== active && PARKED.some((k) => holdsWords(lsGet(parkedKeyFor(k, h.id)))))
    .map((h) => `Unsent words for ${h.name} are only here. Switch to ${h.name} and tap this there too.`);
}

/** This phone's mark, which outlives a cleared storage (`ShellSavePlugin.keepId`). "" = this app has none: an older one, an iPhone, a browser. */
async function keepId(): Promise<string> {
  const shell = (globalThis as { Capacitor?: { Plugins?: { ShellSave?: { keepId?: () => Promise<{ id?: string }> } } } }).Capacitor?.Plugins?.ShellSave;
  try { const id = (await shell?.keepId?.())?.id ?? ""; return /^[0-9a-f]{32}$/.test(id) ? id : ""; } catch { return ""; }
}

/** `clips`: tries once more to turn waiting recordings into text, and answers how many are left (`dictateQueue.ts`, which only a page can load). */
export async function keepThings(clips: () => Promise<number>, now = Date.now()): Promise<KeepResult | string> {
  if (core().conn.status !== "open") return "The desktop is not connected, so nothing was moved. Try again when it is back.";
  const still: string[] = [], rescued: Rescued = { why: RESCUE_WHY.cleared, at: now };
  let words = 0;
  for (const d of drafts()) {
    const r = rescueAuto({ text: d.text, cwd: d.cwd, why: RESCUE_WHY.cleared });
    if (r.where === "kept") { still.push(`A draft stays here: ${r.refusal}`); continue; }
    d.clear(); words++;
  }
  // First what can still go out by itself; then the rest is moved, marked, and waits there for a tap.
  const spoken = await clips();
  for (let i = 0; i < 10 && outboxRef.current.some((e) => e.status === "pending"); i++) await wait(300);
  for (const e of outboxRef.current.filter((x) => x.mode === undefined || x.mode === "input")) if (e.cwd && rescueQueue.reaim?.(e.ackId, { sessionId: e.cwd, cwd: e.cwd, mode: "backlog", rescued })) words++;

  const id = await keepId(), mine = id ? keptEntry(lsGet, now) : null;
  const wrote = !!mine && lsSetChecked(LS.phoneKept, keptWith(lsGet(LS.phoneKept), id, mine.doc, now));
  if (!id) still.push("This app cannot give a phone its settings back. They are lost with its storage.");
  else if (!mine) still.push("The settings of this phone are too large to be kept together. They are lost with its storage.");
  else if (!wrote) still.push("This phone's storage is full, so its settings were not sent. Free some space and tap again.");
  // Kept = the desktop was heard to hold this very entry, and this phone still does. A time stamp alone proves neither.
  const holds = (raw: string | null | undefined): boolean => JSON.stringify(phonesOf(raw)[id]) === JSON.stringify(mine?.doc);
  const settingsThere = (): boolean => wrote && holds(lsGet(LS.phoneKept)) && holds(desktopHolds(LS.phoneKept));
  const padThere = (): boolean => !["pending", "offline"].includes(syncStateOf(LS.pad).phase) && (lsGet(LS.pad) === null || desktopHolds(LS.pad) === lsGet(LS.pad));
  const done = (): boolean => !outboxRef.current.length && (!wrote || settingsThere()) && padThere();
  for (const end = Date.now() + keepWait.ms; !done() && Date.now() < end;) await wait(250);

  const left = outboxRef.current.length;
  if (left) still.push(`${count(left, "message")} could not be handed over yet and ${left === 1 ? "is" : "are"} only here. Open the Backlog, Not sent yet, and send, move or delete ${left === 1 ? "it" : "them"} first.`);
  if (spoken) still.push(`${count(spoken, "recording")} of your voice ${spoken === 1 ? "is" : "are"} not turned into text yet and only here.`);
  await held.load();
  const files = held.files.get().length;
  if (files) still.push(`${count(files, "picture or file")} in the start page's box ${files === 1 ? "is" : "are"} only here. Start it, or take ${files === 1 ? "it" : "them"} out there.`);
  if (wrote && !settingsThere()) still.push("The desktop has not confirmed this phone's settings. Tap again.");
  if (!padThere()) still.push("The desktop has not confirmed the old pad notes. Tap again.");
  still.push(...elsewhere());
  return { words, choices: settingsThere() ? mine!.n : 0, still };
}

/** Back on a freshly begun app of the same phone: its own entry, once, and said. */
export function installKeptBack(): () => void {
  onAdopt(LS.phoneKept, (incoming, current) => mergeKept(incoming, current, Date.now()));
  let id = "";
  const look = (): void => {
    if (!id || lsGet(LS.phoneTaken) !== null) return;
    const back = keptFor(lsGet(LS.phoneKept), { id, since: Number(lsGet(LS.phoneSince)) || 0, now: Date.now() });
    if (!back) return;
    lsSet(LS.phoneTaken, String(back.at));
    for (const [k, v] of back.keys) if (k !== LS.fileRemarks || lsGet(k) === null) lsSet(k, v); // remarks are typed words: never over newer ones
    core().say.toast("The settings this phone kept before its app was cleared are back. Close the app and open it again to see all of them.");
  };
  const off = onSettingsChange(look, [LS.phoneKept]);
  void keepId().then((x) => { id = x; look(); });
  return off;
}
