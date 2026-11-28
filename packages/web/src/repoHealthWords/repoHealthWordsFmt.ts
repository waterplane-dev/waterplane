// A slice of the repo-health words (../repoHealthWords.ts is the facade; docs/notes/webclient-architecture.md).

/** A cap, as a person waiting reads it: minutes past a minute and a half,
 *  because "180 s" has to be divided before it says whether to put the phone
 *  down. Not `msWords`, which prints an elapsed run where the tenth of a
 *  second IS the reading. */
export function spanWords(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 90) return `${s} s`;
  const m = Math.round(s / 60);
  return `${m} minute${m === 1 ? "" : "s"}`;
}

/** A commit as it is named on screen: short sha, and the day when there is one. */
export function commitWords(sha: string | null | undefined, day: string | null | undefined): string | null {
  if (!sha) return null;
  const short = sha.slice(0, 7);
  return day ? `${short} (${day})` : short;
}

/**
 * A rank fraction as the percentile a sentence prints — the ONE conversion on
 * this side of the wire.
 *
 * `tools/repohealth/events.mjs` keeps its own `pct` to a single call site and
 * says in its header what two of them cost: every percentile in production
 * printed `0th` for months because a second conversion existed and the tests
 * exercised the copy production did not use. The wire therefore carries the
 * rank as a FRACTION and this is the only place the phone turns one into a
 * number a person reads. It converts; it never derives — the rank, the slope,
 * the window size and the day the window opens are all the tool's, read
 * straight off the point.
 */
export function pctOf(rank: number): number {
  return Math.round(rank * 100);
}

/** `1st`, `2nd`, `3rd`, `11th`, `89th`. */
export function ordinal(n: number): string {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  const rem10 = n % 10;
  return `${n}${rem10 === 1 ? "st" : rem10 === 2 ? "nd" : rem10 === 3 ? "rd" : "th"}`;
}

/** Grouped digits, the way every figure on these charts is written. */
export function nf(n: number): string {
  return Math.round(n).toLocaleString();
}

/**
 * A path shortened in the MIDDLE to at most `max` characters, keeping the
 * filename whole when it fits: `packages/…/wp-secret.mjs`. The first directory
 * is kept next (where in the tree), then the directories nearest the file,
 * then more from the front. A filename too long by itself is cut in its own
 * middle; a string with no `/` is cut in the middle. The caller puts the full
 * string in a `title`, since this drops words.
 */
export function middleEllipsis(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = (t: string): string => {
    if (t.length <= max) return t;
    if (max < 2) return "…".slice(0, Math.max(0, max));
    const keep = max - 1;
    const front = Math.ceil(keep / 2);
    return `${t.slice(0, front)}…${t.slice(t.length - (keep - front))}`;
  };
  const segs = s.split("/");
  if (segs.length < 2) return cut(s);
  const file = segs[segs.length - 1] ?? s;
  if (`…/${file}`.length > max) return cut(file);
  const dirs = segs.slice(0, -1);
  const head: string[] = [];
  const tail: string[] = [];
  const fits = (h: readonly string[], t: readonly string[]) =>
    h.map((x) => `${x}/`).join("").length + 2 + [...t, file].join("/").length <= max;
  let hi = 0;
  let ti = dirs.length - 1;
  const d0 = dirs[0];
  if (d0 !== undefined && fits([d0], [])) { head.push(d0); hi = 1; }
  for (let d = dirs[ti]; ti >= hi && d !== undefined && fits(head, [d, ...tail]); d = dirs[ti]) { tail.unshift(d); ti--; }
  for (let d = dirs[hi]; hi <= ti && d !== undefined && fits([...head, d], tail); d = dirs[hi]) { head.push(d); hi++; }
  return `${head.map((x) => `${x}/`).join("")}…/${[...tail, file].join("/")}`;
}
