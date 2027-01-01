/** The demo desktop's `POST /api/routewords`: no model there, so each of the demo's repos gets one made-up word, the same every time. */
import { parseRouteWords, repoShown, type RepoTarget, type RouteWordsAnswer } from "@waterplane/shared";

const WORDS: Record<string, string[]> = { "todo-garden": ["overdue", "task list"], "pocket-notes": ["notebook*", "markdown"], "trail-log": ["elevation", "hike*"] };

export function demoRouteWords(repos: readonly RepoTarget[], body: unknown): RouteWordsAnswer {
  const text = (body as { text?: unknown } | null)?.text;
  if (typeof text !== "string") return { ok: false, why: "The list of words did not arrive; try again." };
  const have = new Set(parseRouteWords(text).rules.flatMap((r) => r.words.map((w) => `${r.target}|${w.text}`)));
  return { ok: true, add: repos.filter((r) => r.isPrimary).flatMap((r) => {
    const target = repoShown(r), words = (WORDS[target] ?? []).filter((w) => !have.has(`${target}|${w}`));
    return words.length ? [{ target, words }] : [];
  }) };
}
