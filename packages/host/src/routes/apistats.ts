/**
 * HTTP reads of what this desktop has spent: the token ledger off the CLI's
 * logs, each backend's own ledger, the local runner's, the same ledger folded
 * into past rate-limit windows, and the `/usage` readings this daemon took.
 * Separate documents on purpose — never summed, never merged. Moved out of
 * `api.ts` (host-architecture.md, "api.ts — the HTTP routes as tables").
 */
import { priceListSource, zeroCost, zeroTotals, type BackendTokensDoc, type CostWindowDoc } from "@waterplane/shared";
import { BACKEND_LEDGER_MAX_AGE_MS, besideSpend } from "../besidespend.js";
import { costMeta } from "../costwindow.js";
import { hostStoreDir } from "../hoststore.js";
import { dismissStoreLoss } from "../jsonstore.js";
import { BACKENDS, DEFAULT_BACKEND, backendInfos, derive, storeReaderFor } from "../backends/index.js";
import { localUsageDoc } from "../localusage.js";
import { localCallersDoc } from "../localcallers.js";
import { cleanModel, readCompactSettings, writeCompactSettings } from "../compactsettings.js";
import { invalidateSetupCheck } from "../setupcheck/store.js";
import { localSliceLedger, modelOwner, readUserPrices, rememberCatalogues } from "../localledger.js";
import { ownSpendField } from "../ownspend.js";
import { json, readJson } from "./apiio.js";
import { route, type ApiEntry } from "./apitable.js";

/** The widest span `/api/costwindow` folds: a weekly window plus slack. */
const COST_WINDOW_MAX_MS = 35 * 24 * 3_600_000;

/** What a malformed `/api/costwindow` span answers: a document with nothing in it. */
const emptyCostWindow = (scannedAt: number): CostWindowDoc => ({
  from: 0, to: 0, fromHour: 0, hours: [], convos: [],
  totals: zeroTotals(), cost: zeroCost(), agentTotals: zeroTotals(), agentCost: zeroCost(), unpriced: zeroTotals(),
  ...priceListSource(), scannedAt,
});

export const STATS_ROUTES: readonly ApiEntry[] = [
  // Token usage across every conversation log on disk — the statistics screen.
  // Read-only, derived, and cached behind a per-file cursor (`tokenstats.ts`):
  // a warm call is a 35 ms stat sweep, a cold one a few seconds. HTTP rather
  // than the socket for the same reason as the transcript: it is a document
  // somebody asked for, not a fact that arrives.
  route("GET", "/api/tokenstats", async ({ res, url }, ctx) => {
    // `fresh=1` is the sheet's re-read button: skip the "scanned recently
    // enough" shortcut and actually walk the directories again.
    const maxAge = url.searchParams.get("fresh") === "1" ? 0 : undefined;
    // `own` is attached here only: the features' own calls stand beside the ledger, never in its sums.
    json(res, { ...await ctx.tokenStats.read(maxAge), ...ownSpendField() });
    return true;
  }),

  // A SECOND ledger: what another backend spent on this desktop (opencode's, out
  // of its store reader). Its own route and its own document because the two are different accounting
  // for the same word — different cache tiers, a fifth token kind, and an
  // account limit that exists for one and not the other — so they are never
  // summed and never merged into one response. Same read-only posture as the
  // route above: `fresh=1` is the same re-read button, and EVERY failure
  // (no store, a Node with no SQLite, schema drift, a busy database) comes back
  // as `available: false` with a sentence at 200. A 500 here would paint a red
  // error on the statistics screen of somebody who has simply never run
  // opencode, which is the normal case.
  //
  // `/api/tokenstats/<backendId>` is the same route for EVERY backend (design
  // §2): a backend whose descriptor hands over a `sources.tokens` ledger answers
  // from it (`BackendTokensDoc`, in its own unit); one without, whose
  // `caps.transcript` names a contributed store reader with a `ledger`, answers
  // that reader's document verbatim (opencode's `OcTokenStatsDoc`). Same
  // posture throughout — a ledger that cannot be read is `available: false` with
  // a sentence at 200, never a 500 and never a zero; an id this host does not
  // know is a 404 that names the ones it does.
  // The LOCAL runner's own ledger (`localusage.ts`): compute time, tokens and
  // memory per model per day, off ollama's server log and `/api/ps`. A third
  // document beside the two token ledgers, never merged with either — it counts
  // what the RUNNER did, whichever client asked. In memory, so no `fresh`;
  // switched off or not started is `available: false` with a sentence at 200.
  route("GET", "/api/localusage", ({ res }) => {
    json(res, localUsageDoc());
    return true;
  }),
  // Which sessions and programs used it (`localcallers.ts`), for *This desktop* on the phone.
  route("GET", "/api/localusage/callers", ({ res }) => {
    json(res, localCallersDoc());
    return true;
  }),

  // `:id/*`, not `*`: one segment at least, so the bare `/api/tokenstats` above
  // is never this route's — the old `startsWith("/api/tokenstats/")`.
  route("GET", "/api/tokenstats/:id/*", async ({ res, url, path }, ctx) => {
    const id = decodeURIComponent(path.slice("/api/tokenstats/".length));
    const fresh = url.searchParams.get("fresh") === "1";
    const backend = BACKENDS.find((b) => b.id === id);
    if (!backend) {
      json(res, { error: `no backend called "${id}"; this host has: ${BACKENDS.map((b) => b.id).join(", ")}` }, 404);
      return true;
    }
    const tokens = backend.sources?.tokens;
    if (tokens) {
      let doc: BackendTokensDoc;
      try { doc = await tokens.ledger(fresh ? 0 : BACKEND_LEDGER_MAX_AGE_MS); }
      catch (e) { doc = { available: false, reason: `the ${backend.label} ledger could not be read: ${(e as Error)?.message || String(e)}` }; }
      json(res, doc);
      return true;
    }
    const store = storeReaderFor(backend);
    if (store?.ledger) {
      let doc: unknown;
      try { doc = await store.ledger(fresh ? 0 : undefined); }
      catch (e) { doc = { available: false, reason: `the ${backend.label} ledger could not be read: ${(e as Error)?.message || String(e)}` } satisfies BackendTokensDoc; }
      json(res, doc);
      return true;
    }
    // A claude-jsonl backend that is not claude itself (claude-local, claude-endpoint) writes into
    // CLAUDE's logs, so its ledger is a CUT of that one by model id — the
    // non-Anthropic models — never a second tally (`localSliceLedger`). Priced
    // per model from its catalogue's `zeroCost` and the person's `prices.json`.
    if (derive(backend).keepsClaudeLog && backend !== DEFAULT_BACKEND) {
      let doc: BackendTokensDoc;
      try {
        const all = await ctx.tokenStats.read(fresh ? 0 : undefined);
        const prices = readUserPrices();
        const infos = backendInfos();
        const zero = new Set(infos.find((b) => b.id === backend.id)?.models.zeroCost ?? []);
        // Several backends write into Claude's logs: each tab keeps only the models it owns.
        // A catalogue that is down lists nothing; the remembered one keeps its models on its tab.
        const sharers = rememberCatalogues(hostStoreDir(ctx.root), BACKENDS
          .filter((b) => derive(b).keepsClaudeLog && b !== DEFAULT_BACKEND)
          .map((b) => ({ id: b.id, ids: infos.find((i) => i.id === b.id)?.models.ids ?? [] })));
        const keep = (m: string) => modelOwner(m, sharers) === backend.id;
        doc = localSliceLedger(all, { label: backend.label, prices: prices.table, pricesFile: prices.file, zeroCost: zero, keep });
      } catch (e) {
        doc = { available: false, reason: `Claude Code's logs could not be read for ${backend.label}: ${(e as Error)?.message || String(e)}` };
      }
      json(res, doc);
      return true;
    }
    json(res, {
      available: false,
      reason: derive(backend).keepsClaudeLog
        ? `${backend.label}'s tokens are the ones /api/tokenstats counts; it keeps no second ledger`
        : `${backend.label} hands this host no ledger of its own`,
    } satisfies BackendTokensDoc);
    return true;
  }),

  // The SAME ledger folded into PAST rate-limit windows — the history behind
  // the two percentages, which `/api/tokenstats` structurally cannot answer: it
  // ships a bounded fortnight of hour buckets, and a weekly window from July is
  // four months back in a record the wire does not carry. The store keeps every
  // hour it ever saw, so the fold happens on this side and what crosses is one
  // small row per window that had anything in it.
  //
  // The GRID is the caller's: `w=<id>:<anchor ms>:<length ms>`, repeated, and
  // echoed back by id. Neither the reset instant nor the length of a window is
  // a fact about a ledger of hours — one is scraped off the CLI's own `/usage`
  // screen and the other is a property of the plan — so this route folds
  // buckets into a grid somebody else defined and asserts nothing about what
  // the grid means.
  route("GET", "/api/tokenwindows", async ({ res, url }, ctx) => {
    const specs = url.searchParams.getAll("w").map((raw) => {
      const [id, anchor, len] = raw.split(":");
      return { id: id || "", anchor: Number(anchor), lenMs: Number(len) };
    }).filter((sp) => sp.id && Number.isFinite(sp.anchor) && sp.lenMs > 0);
    // A malformed or absent grid is an EMPTY answer, not a 400: the screen
    // draws nothing where it has no grid, and an error there would paint a red
    // failure over a chart nobody could have asked for yet.
    const maxAge = url.searchParams.get("fresh") === "1" ? 0 : undefined;
    json(res, await ctx.tokenStats.windowSeries(specs, maxAge));
    return true;
  }),

  // The history behind the two live limit windows. Separate from
  // `/api/tokenstats` on purpose: that document is derived from the CLI's
  // conversation logs and is the same on every phone, while this one is a log
  // of what THIS daemon happened to observe — different provenance, different
  // caveats, and a reader must not be able to confuse the two.
  route("GET", "/api/usagelog", ({ res, url }, ctx) => {
    const hours = Number(url.searchParams.get("hours") || 0);
    const since = Number.isFinite(hours) && hours > 0 ? hours * 3_600_000 : undefined;
    json(res, ctx.usageLog.read(since, ctx.usagePollMs));
    return true;
  }),

  // Another source's kept readings (`usagesourcelog.ts`: Copilot's quota, a plugin's probe) —
  // the same provenance as `/api/usagelog` (what THIS daemon observed), one file per source.
  // claude's history is `/api/usagelog` above, unchanged; a source with no log is a 404 in words.
  route("GET", "/api/usagelog/:source", ({ res, url, params }, ctx) => {
    let source = "";
    try { source = decodeURIComponent(params.source ?? ""); } catch { /* malformed ⇒ refused below */ }
    const hours = Number(url.searchParams.get("hours") || 0);
    const since = Number.isFinite(hours) && hours > 0 ? hours * 3_600_000 : undefined;
    const doc = ctx.usageSources.history(source, since);
    if (!doc) {
      json(res, { error: source === "claude" ? "claude's readings are /api/usagelog" : `no usage readings kept for "${source.slice(0, 48)}" on this desktop` }, 404);
      return true;
    }
    json(res, doc);
    return true;
  }),

  // The account facts the phone's socket pushes (`usage.status`, `billing.status`, `budget.state`,
  // `backends`), as ONE read for a client that has no socket: the VS Code panel drawing the phone's
  // token screen from the extension host on loopback. Read-only and copied verbatim from the same
  // getters those frames read — never a second derivation. Starts no scrape and no probe: the
  // reading is whatever this daemon last took, with its own `checkedAt`.
  route("GET", "/api/usagenow", ({ res }, ctx) => {
    if (!ctx.usageNow) return false;
    json(res, ctx.usageNow());
    return true;
  }),

  // The ledger folded over one SPAN — "where did this week go", by hour, repo
  // and conversation, with the titles and launches the host holds joined on.
  // A malformed span is an EMPTY answer, not a 400 (`/api/tokenwindows`' rule):
  // the screen draws nothing where it asked for nothing answerable.
  route("GET", "/api/costwindow", async ({ res, url }, ctx) => {
    const from = Number(url.searchParams.get("from") ?? NaN);
    const to = Number(url.searchParams.get("to") ?? NaN);
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > COST_WINDOW_MAX_MS) {
      json(res, emptyCostWindow(Date.now()));
      return true;
    }
    const maxAge = url.searchParams.get("fresh") === "1" ? 0 : undefined;
    const doc = await ctx.tokenStats.costWindow(from, to, costMeta(ctx.sessions, ctx.intents), maxAge);
    // `beside` is attached HERE only: `tokenStats.costWindow` stays claude's fold for the verdicts.
    // Other backends' own ledgers over the asked span; a failure leaves the field absent.
    let beside: CostWindowDoc["beside"];
    try { beside = await besideSpend(doc.from, doc.to); } catch { beside = undefined; }
    json(res, beside ? { ...doc, beside } : doc);
    return true;
  }),

  // Hide one loss record (`jsonstore.ts`) from the phone — beside the storage
  // reading (`apihost.ts`, `GET /api/storage/host`) that lists them. POST: it changes what
  // the next reading says. Takes the record's ID only — never a path — and
  // touches no bytes: the `.corrupt-` copy stays where the record said it was.
  // 200 with `ok:false` and a sentence when there is no such record.
  route("POST", "/api/storage/host/loss/dismiss", async ({ req, res }) => {
    const body = await readJson(req);
    const id = typeof body?.id === "string" ? body.id : "";
    if (!id) {
      json(res, { error: "id (a loss record's id from GET /api/storage/host) is required" }, 400);
      return true;
    }
    json(res, dismissStoreLoss(id));
    return true;
  }),
  // The auto-compact settings sheet (`compactsettings.ts`): one repo's and every repo's window and
  // idle switch, proven by the CLI's own free `/context`. The directory goes through the one gate.
  route("GET", "/api/compact-settings", async ({ res, url }, ctx) => {
    const cwd = await ctx.containRepoDir(url.searchParams.get("cwd"));
    if (!cwd) { json(res, { ok: false, error: "not a repo this desktop lists" }, 400); return true; }
    const doc = await readCompactSettings(cwd, cleanModel(url.searchParams.get("model")), { force: url.searchParams.get("force") === "1" });
    json(res, { ok: true, doc });
    return true;
  }),
  route("POST", "/api/compact-settings", async ({ req, res }, ctx) => {
    const b = await readJson(req);
    const cwd = await ctx.containRepoDir(typeof b?.cwd === "string" ? b.cwd : null);
    if (!cwd) { json(res, { ok: false, error: "not a repo this desktop lists" }, 400); return true; }
    const scope = b?.scope === "user" ? "user" : b?.scope === "repo" ? "repo" : null;
    if (!scope) { json(res, { ok: false, error: "scope must be repo or user" }, 400); return true; }
    const r = await writeCompactSettings({
      cwd, scope, model: cleanModel(b?.model),
      ...("window" in (b ?? {}) ? { window: typeof b.window === "string" ? b.window : null } : {}),
      ...("idle" in (b ?? {}) ? { idle: typeof b.idle === "boolean" ? b.idle : null } : {}),
    });
    if (r.ok) invalidateSetupCheck();
    json(res, r, r.ok ? 200 : 400);
    return true;
  }),
];
