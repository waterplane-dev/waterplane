/**
 * `POST /api/routewords` — words to add to the start page's list (`routewords/routewords.ts`; DTOs `shared/routewords.ts`).
 * Always 200 with a `RouteWordsAnswer`: a refusal is a sentence the phone shows. NOT on the passive allowlist
 * (`passive.ts` default-denies): it spends, and it reads what every repo here is about.
 */
import type { RouteWordsAnswer } from "@waterplane/shared";
import { suggestRouteWords } from "../routewords/routewords.js";
import { listTargets } from "../repos.js";
import { BadBody, json, readJson } from "./apiio.js";
import { route, type ApiEntry } from "./apitable.js";

const BODY_BYTES = 200_000;

export const ROUTE_WORDS_ROUTES: readonly ApiEntry[] = [
  route("POST", "/api/routewords", async ({ req, res }, ctx) => {
    let body: unknown;
    try { body = await readJson(req, BODY_BYTES); } catch (e) {
      if (!(e instanceof BadBody)) throw e;
      // An over-cap body was left unread: this connection cannot carry another request.
      if (e.status === 413) res.setHeader("connection", "close");
      json(res, { ok: false, why: e.status === 413 ? "The list of words is too long to add to." : "The list of words did not arrive; try again." } satisfies RouteWordsAnswer);
      return true;
    }
    json(res, await suggestRouteWords(body, {
      targets: () => listTargets(ctx.root),
      sessions: () => ctx.sessions.list(),
      closed: () => ctx.sessions.listClosed(),
      ...(ctx.meter ? { meter: (e) => ctx.meter?.(e) } : {}),
    }));
    return true;
  }),
];
