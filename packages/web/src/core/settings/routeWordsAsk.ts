/** The one "suggest words" ask and its answer. It takes about a minute, so it outlives the Settings screen: a person who
 *  leaves and comes back finds the words that were written. Only a tap asks, and only a tap adds. */
import type { RouteWordsAnswer } from "@waterplane/shared";
import { createStore } from "../../sdk/store.ts";

export interface RouteWordsAsked { asking: boolean; answer: RouteWordsAnswer | null }
export const routeWordsAsked = createStore<RouteWordsAsked>({ asking: false, answer: null });

/** `ask` is `api.routeWords`. A second tap while one is out changes nothing. */
export async function askRouteWords(text: string, ask: (text: string) => Promise<RouteWordsAnswer>): Promise<void> {
  if (routeWordsAsked.get().asking) return;
  routeWordsAsked.set({ asking: true, answer: null });
  let answer: RouteWordsAnswer | null = null;
  try { answer = await ask(text); } finally { routeWordsAsked.set({ asking: false, answer }); }
}
/** Added, turned down, or the list was replaced. One still being written is left to arrive. */
export function dropRouteWordsAnswer(): void {
  routeWordsAsked.set({ ...routeWordsAsked.get(), answer: null });
}
