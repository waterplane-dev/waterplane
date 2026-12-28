/**
 * Who writes the summaries, pure: what each of the two choices says about itself, which models are offered, and what
 * becomes of a look at a model server. `state.ts` asks the desktop, `WriterSection.tsx` draws.
 */
import type { PluginModelInfo } from "@waterplane/shared";
import { DEFAULT_LOCAL_URL, WRITERS, type LocalModel, type VoiceStatus, type WriterId } from "../../shared/wire.mts";
import { awayAt, modelName, passedTo } from "../../shared/writerName.mts";
import { UNASKED } from "../helpWords.ts";
import { CLAUDE_GOES } from "../tellWords.ts";

/**
 * How often a summary said something wrong. Measured on 2026-12-25 (docs/analysis/read-aloud): each model summed up the
 * same 24 real answers, and Claude judged every summary against its answer without knowing who wrote it. The other
 * local models: mistral-nemo 12 of 24, but wordier and slower; gemma3:4b and llama3.1:8b 22 of 24.
 */
export const MEASURED = { answers: 24, claude: { name: "Claude Haiku", wrong: 5 }, local: { name: "gemma4:e4b", wrong: 13 } } as const;
export const measuredLine = (m: typeof MEASURED = MEASURED): string =>
  `${m.claude.name} got something wrong in ${m.claude.wrong} of ${m.answers} test summaries, the best local model (${m.local.name}) in ${m.local.wrong}.`;

/** A desktop of an older version leaves the writer out of its status, whatever the type says: then there is nothing to choose. */
type Told = Omit<VoiceStatus, "writer" | "local" | "desktopWriter"> & Partial<Pick<VoiceStatus, "writer" | "local" | "desktopWriter">>;
export const canChooseWriter = (s: Told): boolean => !!s.desktopWriter && (WRITERS as readonly unknown[]).includes(s.writer);

/** Who writes as things are saved, for a Claude session where the session decides. Null: nobody can. */
export const writerNow = (s: VoiceStatus): string | null => (s.writer === "local" ? s.local?.model ?? null : modelName(s.desktopWriter));

/** For the row in Settings; empty for an older desktop. */
export function writerLine(s: Told): string {
  if (!canChooseWriter(s)) return "";
  const who = writerNow(s as VoiceStatus);
  if (s.writer === "session") return "Summaries by the same service as the session.";
  return who ? `Summaries by ${who}.` : "No model writes summaries yet.";
}

// ── the choices ──

export interface Choice { readonly label: string; readonly note: string; readonly warn: boolean }

/** The assistant that wrote the answer: its words then go nowhere they have not been. */
export function sessionChoice(by: PluginModelInfo): Choice {
  const who = modelName(by);
  return { label: "Same service as the session", note: `Claude sessions: ${who ?? (by.by === "none" ? by.why : "")}${who ? "." : ""} Sessions on a local model or another server: that model.`, warn: false };
}

/** What the desktop asks by itself: Claude, unless its own settings name something else. */
export function desktopChoice(by: PluginModelInfo): Choice {
  if (by.by === "none") return { label: "The model from the desktop's own settings", note: by.why, warn: true };
  if (by.by === "claude") return { label: `Always ${modelName(by) ?? by.model}`, note: `For every session, also one on a local model. The answer's text goes ${CLAUDE_GOES[by.goes ?? "login"]}.`, warn: false };
  return { label: `Always ${by.model} on ${by.origin}`, note: leaves(by.model, passedTo(by)) ?? `The answer's text goes to ${by.origin}.`, warn: false };
}

/** Null for a model that runs where it is listed. */
const leaves = (model: string, away: string | null): string | null => away && `${model} runs on ${away}, so the answer's text leaves this desktop.`;
export function localChoice(s: VoiceStatus): Choice {
  const away = s.writer === "local" && s.local ? leaves(s.local.model, awayAt(s.local)) : null;
  if (!away && s.writer === "local" && s.local?.unasked) return { label: "Always a model on this desktop", note: `${s.local.model} is chosen. ${UNASKED}`, warn: false };
  return { label: "Always a model on this desktop", note: away ?? "Nothing leaves this desktop. It costs nothing.", warn: away !== null };
}

// ── the models of a server ──

export interface ModelList { readonly url: string; readonly models: readonly LocalModel[] }
/** Another address to look at. What is typed stays until a look at it worked. */
export interface AddressForm { readonly open: boolean; readonly typed: string | null; readonly asking: boolean; readonly why: string | null }
export interface WriterPick {
  /** "A model on this desktop" was tapped and no model is chosen yet: nothing is saved. */
  readonly open: boolean;
  /** The desktop's refusal of the last choice. */
  readonly refused: string | null;
  /** The address the person looked at. Null: the desktop's own answer, which is the chosen server or Ollama. */
  readonly at: string | null;
  /** Counts the looks, so that the answer to an older one is dropped. */
  readonly look: number;
  readonly asking: boolean;
  readonly list: ModelList | null;
  /** Why the last look failed. */
  readonly why: string | null;
  readonly address: AddressForm;
}
const NO_ADDRESS: AddressForm = { open: false, typed: null, asking: false, why: null };
export const NO_PICK: WriterPick = { open: false, refused: null, at: null, look: 0, asking: false, list: null, why: null, address: NO_ADDRESS };

export const pickedWriter = (s: VoiceStatus, p: WriterPick): WriterId => (p.open ? "local" : s.writer);

/** A status came in. Whoever changed the choice, here or on another phone, what was only picked here is over. */
export function afterChoice(p: WriterPick, prev: VoiceStatus | null, next: VoiceStatus): WriterPick {
  const same = !prev || (prev.writer === next.writer && prev.local?.url === next.local?.url && prev.local?.model === next.local?.model);
  return same ? p : { ...p, open: false, refused: null, at: null };
}

export type Listed = { readonly ok: true; readonly result: ModelList } | { readonly ok: false; readonly error: string };

export const looking = (p: WriterPick): WriterPick => ({ ...p, look: p.look + 1, asking: true });
export function looked(p: WriterPick, look: number, r: Listed): WriterPick {
  if (p.look !== look) return p;
  return r.ok ? { ...p, asking: false, why: null, list: r.result } : { ...p, asking: false, why: r.error, list: null };
}

export const addressShown = (s: VoiceStatus, p: WriterPick): string => p.address.typed ?? p.list?.url ?? s.local?.url ?? DEFAULT_LOCAL_URL;
export const typeAddress = (p: WriterPick, typed: string): WriterPick => ({ ...p, address: { ...p.address, typed, why: null } });
export const lookingThere = (p: WriterPick): WriterPick => ({ ...p, address: { ...p.address, asking: true, why: null } });
/** The list before it stays until the new address has one: a mistyped address costs nothing. */
export function lookedThere(p: WriterPick, url: string, r: Listed): WriterPick {
  if (!p.address.asking) return p; // the screen was left meanwhile
  if (!r.ok) return { ...p, address: { ...p.address, asking: false, why: r.error } };
  const typedOn = p.address.typed !== null && p.address.typed.trim() !== url;
  return { ...p, look: p.look + 1, asking: false, why: null, at: r.result.url, list: r.result, address: typedOn ? { ...p.address, asking: false } : NO_ADDRESS };
}

/** The screen was left. A typed address stays for the next time; the look that still runs is dropped. */
export const leftPick = (p: WriterPick): WriterPick => ({ ...NO_PICK, look: p.look + 1, address: { ...NO_ADDRESS, typed: p.address.typed } });

/** `empty`: the server answered and has no model. `offline`: there is no list to show, and no way to ask for one. */
export type ListView = "asking" | "failed" | "empty" | "offline" | "list";
export function listView(p: WriterPick, online: boolean): ListView {
  if (online && p.why) return p.asking ? "asking" : "failed";
  if (!p.list) return online ? "asking" : "offline";
  if (p.list.models.length) return "list";
  return p.asking && online ? "asking" : "empty"; // a tap on "look again" shows (R-ui-149)
}

export const emptyLine = (url: string): string =>
  url === DEFAULT_LOCAL_URL ? "Ollama has no model yet. Download one on the desktop, for example: ollama pull gemma4:e4b" : `The server at ${url} has no model that can write.`;

/** The model that writes, where the server on show is its own. */
function chosenHere(s: VoiceStatus, p: WriterPick): string | null {
  return s.writer === "local" && s.local && (!p.list || p.list.url === s.local.url) ? s.local.model : null;
}

/** While no row is marked: who writes until one is tapped. */
export function untilLine(s: VoiceStatus, p: WriterPick): { text: string; warn: boolean } | null {
  if (chosenHere(s, p)) return null;
  const who = writerNow(s), where = s.writer === "local" && s.local ? ` at ${s.local.url}` : "";
  return who ? { text: `${who}${where} writes until you choose a model here.`, warn: false } : { text: "No summary is written until you choose a model here.", warn: true };
}

export interface ModelRow { readonly id: string; readonly note: string | null }
/** Decimal, as Ollama counts them. Something is never "0.0 GB". */
const size = (bytes: number): string => `${Math.max(0.1, bytes / 1e9).toFixed(1)} GB`;
function noteOf(m: LocalModel): string | null {
  const away = awayAt({ ...m, model: m.id });
  const parts = [m.bytes === null ? "" : size(m.bytes), away ? `runs on ${away}, not on this desktop` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** Drawn before "show N more", so that the rest of the screen is not under sixty rows. */
export const FIRST_MODELS = 6;
/** In the server's order, so no row moves on a tap. The chosen model is never hidden, not even when its server no longer has it. */
export function modelRows(s: VoiceStatus, p: WriterPick, all: boolean): { rows: readonly ModelRow[]; more: number; chosen: string | null } {
  const chosen = chosenHere(s, p), models = p.list?.models ?? [];
  const gone = chosen && !models.some((m) => m.id === chosen) ? [{ id: chosen, note: p.list ? "not on this server any more" : null }] : [];
  const shown = models.filter((m, i) => all || i < FIRST_MODELS || m.id === chosen);
  return { rows: [...gone, ...shown.map((m) => ({ id: m.id, note: noteOf(m) }))], more: models.length - shown.length, chosen };
}
