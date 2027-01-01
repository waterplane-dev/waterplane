/**
 * A health series' long path lists, kept as differences.
 *
 * Every row of a series names every unreached module and every dead export of
 * its commit, so the lists are re-written in full for each commit although
 * almost none of them move: nine tenths of a grown file. A PACKED row says
 * which earlier row it starts from and what left and joined since.
 *
 * Nothing is dropped. The score counts the lists and the narrative names their
 * entries, so unpacking gives back every list, in its order.
 *
 * A row starts from a WHOLE row (a base), never from another packed one, so a
 * torn line costs at most the rows of one base. The mark of the base's lists is
 * checked: a base that is gone or was measured again makes the lists ABSENT,
 * with a reason, never a wrong length. Pure.
 */

type Rec = Record<string, unknown>;
/** Base indices that left; `[index in this row's list, entry]` that joined. */
type Delta = [gone: number[], joined: [number, string][]];
interface Packed { base: string; mark: string; lists: Record<string, Delta> }

const LISTS = [["deadExports", "value"], ["untested", "value"], ["untested", "unnamed"]] as const;
/** Rows per base. */
const BASE_EVERY = 50;
const LOST = "this row's list was kept as a difference from a row that is no longer in the file";

const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null);

function listsOf(row: Rec): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [metric, field] of LISTS) {
    const v = rec(row[metric])?.[field];
    if (Array.isArray(v) && v.every((x) => typeof x === "string")) out.set(`${metric}.${field}`, v as string[]);
  }
  return out;
}

/** FNV-1a over the lists: has this base changed since a row was packed against it? */
function markOf(lists: Map<string, string[]>): string {
  let h = 0x811c9dc5;
  const s = JSON.stringify([...lists]);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16);
}

function applyDelta(base: readonly string[], [gone, joined]: Delta): string[] {
  const left = new Set(gone);
  const kept = base.filter((_, i) => !left.has(i));
  const out: string[] = [];
  let k = 0;
  for (const [at, entry] of joined) {
    while (out.length < at && k < kept.length) out.push(kept[k++]!);
    out.push(entry);
  }
  while (k < kept.length) out.push(kept[k++]!);
  return out;
}

/** Null when the difference cannot give the list back exactly (an entry twice, another order). */
function deltaOf(base: readonly string[], list: readonly string[]): Delta | null {
  const had = new Set(base), has = new Set(list);
  const gone: number[] = [], joined: [number, string][] = [];
  base.forEach((e, i) => { if (!has.has(e)) gone.push(i); });
  list.forEach((e, i) => { if (!had.has(e)) joined.push([i, e]); });
  const back = applyDelta(base, [gone, joined]);
  return back.length === list.length && back.every((e, i) => e === list[i]) ? [gone, joined] : null;
}

/** Packs whole rows in file order: call the returned function once per row. A row it cannot pack comes back as it was. */
export function healthRowPacker(): (row: Rec) => Rec {
  let base: { sha: string; mark: string; lists: Map<string, string[]> } | null = null, since = 0;
  return (row) => {
    const lists = listsOf(row);
    if (!lists.size || typeof row.sha !== "string") return row;
    const deltas: Record<string, Delta> = {};
    let ok = base !== null && since < BASE_EVERY;
    for (const [key, list] of ok ? lists : []) {
      const from = base!.lists.get(key), d = from ? deltaOf(from, list) : null;
      if (!d) { ok = false; break; }
      deltas[key] = d;
    }
    if (!ok) {
      base = { sha: row.sha, mark: markOf(lists), lists };
      since = 0;
      return row;
    }
    since++;
    const out: Rec = { ...row, packed: { base: base!.sha, mark: base!.mark, lists: deltas } satisfies Packed };
    for (const [metric, field] of LISTS) if (deltas[`${metric}.${field}`]) out[metric] = { ...rec(out[metric]), [field]: null };
    return out;
  };
}

/** Whole rows again, in file order: call the returned function once per row, packed or not. */
export function healthRowUnpacker(): (row: Rec) => Rec {
  const bases = new Map<string, { mark?: string; lists: Map<string, string[]> }>();
  return (row) => {
    const packed = rec(row.packed) as unknown as Packed | null;
    if (!packed) {
      const lists = listsOf(row);
      if (lists.size && typeof row.sha === "string") bases.set(row.sha, { lists });
      return row;
    }
    const { packed: _, ...out } = row as Rec;
    const found = bases.get(packed.base);
    if (found) found.mark ??= markOf(found.lists);
    const base = found?.mark === packed.mark ? found : null;
    for (const [metric, field] of LISTS) {
      const d = packed.lists?.[`${metric}.${field}`];
      if (!d) continue;
      const from = base?.lists.get(`${metric}.${field}`);
      out[metric] = from ? { ...rec(out[metric]), [field]: applyDelta(from, d) } : { ...rec(out[metric]), [field]: null, reason: LOST };
    }
    return out;
  };
}
