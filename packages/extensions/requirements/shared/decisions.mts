/**
 * One decision record (`docs/decisions/<yyyy-mm-dd>-<slug>.md`) as data: the ONE parser, used by the
 * host half, and by `tools/decisions.mjs` (the shape check and the printed overview), which loads this
 * source through node's type stripping. Pure, no imports. A malformed record is still returned, with
 * what it has: the shape check names the problem, a reader only shows less.
 */
export const DECISIONS_DIR = "docs/decisions";
export const DECISION_STATUSES = ["accepted", "superseded", "dropped"] as const;
export const DECIDERS = ["owner", "agent"] as const;
export const DECISION_KINDS = ["technical", "product", "business"] as const;
const FIELDS = ["status", "decided-by", "kind", "affects", "superseded-by"];
const PROSE = ["Why", "Rejected", "Revisit when"];

export interface Decision {
  /** The file name without `.md`. */
  id: string;
  title: string | null;
  /** By field name as written; a missing one is absent. */
  fields: Record<string, string>;
  /** By section name: `Why`, `Rejected`, `Revisit when`. */
  prose: Record<string, string>;
  /** Field names this format does not know. */
  unknown: string[];
}

export function parseDecision(id: string, text: string): Decision {
  const d: Decision = { id, title: null, fields: {}, prose: {}, unknown: [] };
  let cur: string | null = null;
  for (const line of text.split(/\r?\n/)) {
    const title = /^# (.+)$/.exec(line);
    if (title && d.title === null) { d.title = title[1]!.trim(); continue; }
    const field = /^- ([a-z-]+):(.*)$/.exec(line);
    if (field && cur === null) {
      if (FIELDS.includes(field[1]!)) d.fields[field[1]!] = field[2]!.trim();
      else d.unknown.push(field[1]!);
      continue;
    }
    const prose = PROSE.find((p) => line.startsWith(`${p}:`));
    if (prose) { cur = prose; d.prose[cur] = line.slice(prose.length + 1).trim(); continue; }
    if (cur && line.trim()) d.prose[cur] = `${d.prose[cur]} ${line.trim()}`.trim();
  }
  return d;
}
