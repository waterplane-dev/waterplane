import type { RouteWordsAnswer } from "@waterplane/shared";
import { readJsonFused } from "./webapiBody";
import { bgFetch } from "./webapiFetch";

/** A little longer than the desktop takes at most (120 s), so its own sentence arrives when it gives up. */
const ROUTE_WORDS_MS = 125_000;

/** Words to add to the start page's list (`shared/routewords.ts`). Part of the repos slice of `api` (`webapiRepos.ts`). */
export const routeWordsApi = {
  /** Asked on a tap. Never throws: a desktop that cannot be asked is `ok: false` with a sentence, which the row shows. */
  routeWords: async (text: string): Promise<RouteWordsAnswer> => {
    try {
      const r = await bgFetch("/api/routewords", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }, ROUTE_WORDS_MS);
      if (r.status === 404) return { ok: false, why: "This desktop runs an older host, which cannot suggest words." };
      const a = r.ok ? await readJsonFused<Partial<RouteWordsAnswer>>(r, ROUTE_WORDS_MS) : null;
      if (a?.ok === true && Array.isArray(a.add)) return { ok: true, add: a.add };
      return { ok: false, why: a?.ok === false && typeof a.why === "string" && a.why ? a.why : "The desktop gave no words." };
    } catch {
      return { ok: false, why: "The desktop could not be asked." };
    }
  },
};
