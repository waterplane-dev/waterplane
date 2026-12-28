/**
 * Which whisper model a person chose for dictation on this desktop, and what there is to choose from.
 *
 *  - **Kept per engine**, `<STATE_DIR>/dictate-models.json`, `{ whisperd?, whisperCli? }`: whisperd
 *    names its models itself and whisper-cli reads files, so one id does not fit both.
 *  - **The host's own settings beat it** (`WATERPLANE_WHISPERD_MODEL`, `WATERPLANE_WHISPER_MODEL`), and it
 *    beats the automatic rule. That order is applied where each engine's model is picked (`dictate.ts`).
 *  - **A chosen model that is gone is no choice**: the automatic rule picks, dictation goes on, and
 *    the choice is good again when the model is back.
 *  - **An id is never a path.** It is compared with the list that was just read; what the engine is
 *    handed is that list's own entry.
 *
 * Reads and lists only; `dictatesetup.ts` answers the phone.
 */
import { mkdirSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { DICTATE_MODELS, type DictateModelOption, type DictateModels } from "@waterplane/shared";
import { hostStateDir } from "./branddirs.js";
import { isPlainObject, readJsonGuarded, writeJsonAtomic } from "./jsonstore.js";
import { slot } from "./slot.js";

export type DictateEngine = DictateModels["engine"];

const KEYS = { whisperd: "whisperd", "whisper-cli": "whisperCli" } as const;
type Choice = { whisperd?: string; whisperCli?: string };

export class DictateChoiceStore {
  private path: string;
  private choice: Choice = {};

  constructor(root: string) {
    this.path = join(hostStateDir(root), "dictate-models.json");
    const raw = readJsonGuarded<Record<string, unknown>>(this.path, {}, isPlainObject);
    for (const k of Object.values(KEYS)) {
      const v = raw[k];
      if (typeof v === "string" && v) this.choice[k] = v;
    }
  }

  get(engine: DictateEngine): string | null {
    return this.choice[KEYS[engine]] ?? null;
  }

  /** Null forgets the choice. Throws when it cannot be written, and then nothing changed. */
  set(engine: DictateEngine, id: string | null): void {
    const next: Choice = { ...this.choice };
    if (id) next[KEYS[engine]] = id; else delete next[KEYS[engine]];
    mkdirSync(dirname(this.path), { recursive: true });
    writeJsonAtomic(this.path, next, { space: 2 });
    this.choice = next;
  }
}

const s = slot<DictateChoiceStore>("dictatechoice", { boot: true });

export function installDictateChoice(root: string): void {
  s.set(new DictateChoiceStore(root));
}

export function dictateChoiceStore(): DictateChoiceStore | null {
  return s.peek();
}

/** The id a person chose for `engine`, or null: nobody did, or no store is installed. */
export function dictateChoice(engine: DictateEngine): string | null {
  return s.peek()?.get(engine) ?? null;
}

// ── whisper-cli: the files in the model folder ──────────────────────────────

interface CliFile { file: string; bytes: number }

/** Every model file that is really there: a link to a file that is gone is not one. */
export function cliModelFiles(dir: string): CliFile[] {
  let names: string[];
  try { names = readdirSync(dir); } catch { return []; }
  const out: CliFile[] = [];
  for (const file of names.filter((n) => n.startsWith("ggml-") && n.endsWith(".bin")).sort()) {
    try {
      const st = statSync(join(dir, file));
      if (st.isFile()) out.push({ file, bytes: st.size });
    } catch { /* gone, or a link that leads nowhere */ }
  }
  return out;
}

const knownFile = (file: string) => DICTATE_MODELS.find((m) => m.file === file);
/** A downloadable model goes by its own id, so the same id downloads it and chooses it. */
const cliId = (file: string): string => knownFile(file)?.id ?? file;

/** The file the automatic rule uses: turbo, and the unquantised one of those. On a desktop the
 *  quality is free (both run in about a second), and it is heard in mixed German and English. */
export function automaticCliFile(files: readonly CliFile[]): string | null {
  const turbo = files.filter((f) => f.file.includes("turbo"));
  return (turbo.find((f) => !/q\d/.test(f.file)) ?? turbo[0] ?? files[0])?.file ?? null;
}

/** The file a person chose, while it is there. */
export function chosenCliFile(files: readonly CliFile[]): string | null {
  const id = dictateChoice("whisper-cli");
  return id === null ? null : files.find((f) => cliId(f.file) === id)?.file ?? null;
}

const noteOf = (file: string): string => knownFile(file)?.note ?? "";

/** What whisper-cli can use: every model file in the folder, then the ones that can be downloaded into it. */
export function cliOptions(dir: string): DictateModelOption[] {
  const files = cliModelFiles(dir);
  const auto = automaticCliFile(files);
  return [
    ...files.map(({ file, bytes }) => ({
      id: cliId(file), label: knownFile(file)?.id ?? file.slice("ggml-".length, -".bin".length),
      bytes, installed: true, autoPick: file === auto, note: noteOf(file),
    })),
    ...DICTATE_MODELS.filter((m) => !files.some((f) => f.file === m.file))
      .map((m) => ({ id: m.id, label: m.id, bytes: m.bytes, installed: false, autoPick: false, note: m.note })),
  ];
}

// ── whisperd: what it says it has ───────────────────────────────────────────

/** What whisperd is asked for when nobody chose: its short name for large-v3-turbo. */
export const WHISPERD_AUTOMATIC = "turbo";

/** What whisperd lists, or null when it does not answer or its answer is not a list. */
export async function whisperdOptions(base: string): Promise<DictateModelOption[] | null> {
  let models: unknown;
  try {
    const r = await fetch(`${base}/v1/models`, { signal: AbortSignal.timeout(1_500) });
    if (!r.ok) return null;
    models = ((await r.json()) as { models?: unknown } | null)?.models;
  } catch { return null; }
  if (!Array.isArray(models)) return null;
  const out: DictateModelOption[] = [];
  for (const m of models as Record<string, unknown>[]) {
    const id = m?.model;
    if (typeof id !== "string" || !id) continue;
    const aliases = Array.isArray(m.aliases) ? m.aliases.filter((a): a is string => typeof a === "string" && a !== "") : [];
    out.push({
      id, label: aliases[0] ?? id,
      bytes: typeof m.bytes === "number" && Number.isFinite(m.bytes) && m.bytes >= 0 ? m.bytes : null,
      installed: true,
      autoPick: [id, ...aliases].includes(WHISPERD_AUTOMATIC),
      note: noteOf(typeof m.file === "string" ? basename(m.file) : ""),
    });
  }
  return out;
}
