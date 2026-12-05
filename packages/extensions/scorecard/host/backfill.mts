/**
 * The past-runs backfill: the repo's scorecard workflow runs name commits, the Scorecard API keeps
 * one result per commit. Split from the engine so that file stays the cache and the handlers.
 */
import { parseReply, pointOf } from "../shared/logic.mjs";
import { BACKFILL_MAX, type ScorePoint } from "../shared/wire.mjs";
import { historyFile, loadHistory } from "./history.mjs";
import { GITHUB_HEADERS, SCORECARD_HEADERS } from "./headers.mjs";

export interface BackfillDeps {
  stateDir: string;
  fetch: typeof fetch;
  now: () => number;
  timeout: number;
  key: (slug: string) => string;
  /** The last backfill's sentence per slug. */
  notes: Map<string, string>;
  record: (slug: string, add: ScorePoint[], patch?: { runsAt?: number; missing?: string[] }) => void;
}

export function createBackfill(d: BackfillDeps): (slug: string) => Promise<void> {
  const { key, notes, record } = d;
  const roots = { stateDir: d.stateDir, fetch: d.fetch, now: d.now };
  const timeout = d.timeout;
  /** GitHub JSON, or a sentence. */
  async function gh(url: string): Promise<{ ok: true; body: unknown } | { ok: false; why: string }> {
    try {
      const r = await roots.fetch(url, { headers: GITHUB_HEADERS, signal: AbortSignal.timeout(timeout) });
      if (r.status !== 200) return { ok: false, why: r.status === 403 || r.status === 429 ? `GitHub refused (${r.status}) — its unauthenticated limit is 60 requests an hour; past runs are asked again later` : `GitHub answered ${r.status}` };
      return { ok: true, body: await r.json() };
    } catch (e) { return { ok: false, why: (e as Error).message || "no answer" }; }
  }

  /**
   * Read past public runs back: the repo's scorecard workflow runs name the commits, and the Scorecard
   * API keeps one result per commit. Commits already in the history or known to have no result are
   * not asked again; at most BACKFILL_MAX per pass. Writes the history file, then pushes `changed`.
   */
  async function backfill(slug: string): Promise<void> {
    const base = `https://api.github.com/repos/${slug}/actions`;
    const wf = await gh(`${base}/workflows?per_page=100`);
    if (!wf.ok) { notes.set(key(slug), `past runs could not be listed: ${wf.why}`); return; }
    const flows = ((wf.body as { workflows?: unknown } | null)?.workflows ?? []) as Array<{ id?: unknown; path?: unknown }>;
    const ids = (Array.isArray(flows) ? flows : []).filter((w) => typeof w?.id === "number" && typeof w.path === "string" && /scorecard/i.test(w.path)).map((w) => w.id as number);
    if (!ids.length) { record(slug, [], { runsAt: roots.now() }); notes.set(key(slug), `github.com/${slug} has no scorecard workflow to name its past runs — the history starts with the readings kept from now on`); return; }
    const shas: string[] = [];
    for (const id of ids) {
      const runs = await gh(`${base}/workflows/${id}/runs?per_page=100&status=success`);
      if (!runs.ok) { notes.set(key(slug), `past runs could not be listed: ${runs.why}`); return; }
      const list = (runs.body as { workflow_runs?: unknown } | null)?.workflow_runs;
      for (const r of Array.isArray(list) ? list : []) { const h = (r as { head_sha?: unknown })?.head_sha; if (typeof h === "string" && /^[0-9a-f]{40}$/.test(h) && !shas.includes(h)) shas.push(h); }
    }
    const h = loadHistory(historyFile(roots.stateDir, slug));
    if (h.problem) { notes.set(key(slug), h.problem); return; }
    const known = new Set([...h.points.map((p) => p.commit), ...h.missing]);
    const todo = shas.filter((x) => !known.has(x));
    const ask = todo.slice(0, BACKFILL_MAX);
    const got: ScorePoint[] = [], missing: string[] = [];
    let failed: string | null = null;
    for (let i = 0; i < ask.length; i += 4) {
      await Promise.all(ask.slice(i, i + 4).map(async (sha) => {
        try {
          const r = await roots.fetch(`https://api.securityscorecards.dev/projects/github.com/${slug}?commit=${sha}`, { headers: SCORECARD_HEADERS, signal: AbortSignal.timeout(timeout) });
          if (r.status === 404) { missing.push(sha); return; }
          if (r.status !== 200) { failed ??= `the Scorecard API answered ${r.status}`; return; }
          const p = parseReply(await r.json());
          const pt = p.ok ? pointOf(p.value) : null;
          if (pt) got.push(pt);
          // A result filed under another commit is kept, and this sha is marked asked so it is not asked daily.
          if (!pt || pt.commit !== sha) missing.push(sha);
        } catch (e) { failed ??= (e as Error).message || "no answer"; }
      }));
    }
    const left = todo.length - ask.length;
    // runsAt only moves on a clean pass, so a failure or a long backlog is picked up on the next read.
    record(slug, got, { ...(failed || left ? {} : { runsAt: roots.now() }), missing: [...h.missing, ...missing].slice(-500) });
    if (failed) notes.set(key(slug), `some past runs could not be read back (${failed}); they are asked again on the next read`);
    else if (left) notes.set(key(slug), `${left} more past runs are read back on the next read`);
    else notes.delete(key(slug));
  }
  return backfill;
}
