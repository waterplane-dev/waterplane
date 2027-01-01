/**
 * The host's own calls from before they were counted, read back once from the CLI's logs: a headless
 * (`sdk*`) conversation whose first words are one of our prompts. Asynchronous, a few files at a time.
 * Runs in a temp folder are tests and are left out, except the probe's scratch checkout. Calls that
 * keep no log (`--no-session-persistence`) cannot be found here.
 */
import { open, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeConfigDir } from "../claudeconfig.js";
import { firstSightIn, usageRecordOf } from "../ctxlog/usagerecord.js";
import type { OwnCall } from "../ownspend.js";

/** First words → feature. Old prompts stay listed for as long as their logs may exist. */
const PROMPTS: readonly (readonly [string, string])[] = [
  ["Name what this coding session", "tabname"],
  ["Summarize what this Claude Code session", "summary"],
  ["Write the commit message for", "commit"],
  ["Explain the changes below", "explain"],
  ["Assess what is left to do in this repo", "assess"],
  ["Answer this question about the repository", "probe"],
  ["Do not make any changes. Determine whether this task is implemented", "review"],
  ["Do not make any changes. Deeply VALIDATE whether", "review"],
  ["You are an impartial reviewer. Judge ", "review"],
  ['{"repo":{"name"', "smartpick"],
];
const HEAD_BYTES = 65_536;
const AT_ONCE = 8;

export const featureOfPrompt = (text: string): string | null => PROMPTS.find(([p]) => text.trimStart().startsWith(p))?.[1] ?? null;

const isScratch = (cwd: string): boolean =>
  [tmpdir(), "/tmp", "/private/tmp", "/var/folders", "/private/var/folders"].some((d) => cwd === d || cwd.startsWith(`${d}/`)) && !/-probe-[^/]*$/.test(cwd);

function rowsOf(text: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const l of text.split("\n")) { if (l) try { out.push(JSON.parse(l) as Record<string, unknown>); } catch { /* a cut or broken line */ } }
  return out;
}

function firstWords(rows: Record<string, unknown>[]): string {
  const c = (rows.find((r) => r.type === "user")?.message as { content?: unknown } | undefined)?.content;
  return typeof c === "string" ? c : Array.isArray(c) ? c.map((x: { text?: unknown }) => (typeof x?.text === "string" ? x.text : "")).join(" ") : "";
}

/** The call one log holds, one entry per model, or none when it is not ours. Exported for the test. */
export function callsOfLog(text: string, before: number): OwnCall[] {
  const rows = rowsOf(text);
  const feature = featureOfPrompt(firstWords(rows));
  const cwd = rows.find((r) => typeof r.cwd === "string")?.cwd as string | undefined;
  const ts = Date.parse(String(rows.find((r) => typeof r.timestamp === "string")?.timestamp));
  if (!feature || !(ts < before) || (cwd && isScratch(cwd))) return [];
  const sight = firstSightIn(new Set()), by = new Map<string, OwnCall>();
  for (const r of rows) {
    const u = usageRecordOf(r, sight);
    if (!u?.model || u.carried + u.output === 0) continue;
    let c = by.get(u.model);
    if (!c) by.set(u.model, c = { feature, model: u.model, inTok: 0, outTok: 0, cacheRead: 0, cacheWrite: 0, cacheWrite1h: 0, ts });
    c.inTok += u.input; c.outTok += u.output; c.cacheRead += u.cacheRead; c.cacheWrite += u.cacheWrite; c.cacheWrite1h! += u.cacheWrite1h;
  }
  return [...by.values()];
}

async function readOne(file: string, before: number, buf: Buffer): Promise<OwnCall[]> {
  try {
    const fh = await open(file, "r");
    let head: string;
    try { head = buf.toString("utf8", 0, (await fh.read(buf, 0, HEAD_BYTES, 0)).bytesRead); } finally { await fh.close(); }
    if (!head.includes('"entrypoint":"sdk') || !PROMPTS.some(([p]) => head.includes(JSON.stringify(p).slice(1, -1)))) return [];
    return callsOfLog(await readFile(file, "utf8"), before);
  } catch { return []; } // gone or unreadable: not counted
}

export async function readPastCalls(before: number, root = join(claudeConfigDir(), "projects")): Promise<OwnCall[]> {
  const out: OwnCall[] = [], files: string[] = [];
  for (const d of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (!d.isDirectory()) continue;
    for (const f of await readdir(join(root, d.name)).catch(() => [])) if (f.endsWith(".jsonl")) files.push(join(root, d.name, f));
  }
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    const buf = Buffer.allocUnsafe(HEAD_BYTES);
    while (next < files.length) out.push(...await readOne(files[next++]!, before, buf));
  }));
  return out;
}
