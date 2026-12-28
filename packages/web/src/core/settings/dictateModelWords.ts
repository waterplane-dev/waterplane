/**
 * What the "local dictation" row says: the model in use, one line per option, the download's question
 * and its progress. Pure, so node can test it; `DictateLocalRow.tsx` draws it and does the asking.
 */
import type { DictateModelChoice, DictateModelOption, DictateModels, DictateSetupState, DictateSetupStep } from "@waterplane/shared";

export type RunningSetup = Extract<DictateSetupState, { state: "running" }>;

/** The radio key of "automatic". The host never lists an empty id, so no model can have it. */
export const AUTOMATIC = "";

/** Decimal, as a download page counts: 874 MB, 1.6 GB. */
export function modelSize(bytes: number): string {
  const mb = Math.max(1, Math.round(bytes / 1e6));
  return mb < 1000 ? `${mb} MB` : `${(bytes / 1e9).toFixed(1)} GB`;
}

const STEP_WORDS: Record<DictateSetupStep, string> = {
  engine: "Installing whisper-cpp on the desktop",
  disk: "Checking the desktop has room",
  download: "Downloading the model",
  verify: "Checking the download",
};

/** The progress sentence for a running setup. */
export function setupProgressWords(s: RunningSetup): string {
  if (s.step === "download" && s.bytesTotal > 0) return `${STEP_WORDS.download}: ${modelSize(s.bytesDone)} of ${modelSize(s.bytesTotal)}`;
  return `${STEP_WORDS[s.step] ?? "Setting up"}…`;
}

/** What the first setup's confirm says it will do: the download size and the brew install, before anything starts. */
export function setupConfirmLines(m: DictateModelChoice): string[] {
  return [
    `Downloads the ${m.id} model (${modelSize(m.bytes)}) to the desktop.`,
    "If whisper-cpp is missing, it also runs brew install whisper-cpp there.",
    "Dictation then runs on the desktop instead of the phone's recogniser.",
  ];
}

/** The model a dictation uses now, or null when the list does not say. */
export function usedModel(m: DictateModels): DictateModelOption | null {
  if (m.pinned) return null;
  return m.options.find((o) => (m.chosen === null ? o.installed && o.autoPick : o.id === m.chosen)) ?? null;
}

export interface ModelRow { key: string; label: string; note: string | null }

/** One row per option, "automatic" first. `saving` is the key a tap is being saved for. */
export function modelRows(m: DictateModels, setup: DictateSetupState | null, saving: string | null): ModelRow[] {
  const pick = m.options.find((o) => o.installed && o.autoPick);
  const row = (key: string, label: string, note: string): ModelRow => ({ key, label, note: (saving === key ? "Saving…" : note) || null });
  return [
    row(AUTOMATIC, "automatic", pick ? `The desktop picks: ${pick.label}.` : "The desktop picks a model by itself."),
    ...m.options.map((o) => {
      const coming = !o.installed && setup?.state === "running" && setup.model === o.id;
      const there = o.installed ? "" : coming ? setupProgressWords(setup) : "Not on the desktop yet. Tap to download it.";
      return row(o.id, o.bytes === null ? o.label : `${o.label} · ${modelSize(o.bytes)}`, [o.note, there].filter(Boolean).join(" "));
    }),
  ];
}

/** What the confirm for one more model says. Dictation already runs on the desktop, so it promises no
 *  move, and it says whether the model in use can change. */
export function downloadConfirmLines(m: DictateModels, o: DictateModelOption): string[] {
  const used = usedModel(m);
  return [
    `Downloads the ${o.label} model${o.bytes === null ? "" : ` (${modelSize(o.bytes)})`} to the desktop.`,
    m.chosen !== null && used
      ? `Dictation keeps using ${used.label} until you choose another model here.`
      : "The choice is on automatic, so the desktop may start using it by itself.",
  ];
}

/** The receipt of a choice. A model that was not in use is loaded by the first dictation, which is slower. */
export function chosenWords(before: DictateModels, after: DictateModels): string {
  const used = usedModel(after), was = usedModel(before);
  const now = after.chosen === null
    ? `The desktop picks the dictation model by itself${used ? `: ${used.label}` : ""}.`
    : `Dictation uses ${used?.label ?? after.chosen}.`;
  return used && used.id === was?.id ? now : `${now} The first dictation can take a few seconds longer while the desktop loads it.`;
}

/** The receipt of a finished download, off the list read after it. */
export function downloadedWords(m: DictateModels, id: string): string {
  const label = m.options.find((o) => o.id === id)?.label ?? id;
  return usedModel(m)?.id === id ? `${label} is on the desktop, and dictation uses it.` : `${label} is on the desktop. Tap it to use it for dictation.`;
}

/** The sentence for a download that failed, or null: none did, or the model is there by now. */
export function failedWords(m: DictateModels, setup: DictateSetupState | null): string | null {
  if (setup?.state !== "failed") return null;
  const o = m.options.find((x) => x.id === setup.model);
  return o && !o.installed ? `${o.label} was not downloaded. ${setup.reason}` : null;
}
