/**
 * Podcast's host half: an episode about what the agents built, made on this desktop for a tap or at the daily time a
 * person set (`shared/wire.mts`).
 *
 * At start it only clears what an earlier run left half-made. Between two episodes it looks at the clock once a
 * minute, and only when the daily episode is on.
 */
import { handleAll, type HostPluginApi, type PluginWorkApi } from "@waterplane/shared";
import type { PodcastMethods } from "../shared/wire.mjs";
import { createPodcast, type Podcast } from "./podcast.mjs";

export { createPodcast } from "./podcast.mjs";

let current: { readonly it: Podcast; readonly off: () => void } | null = null;

export function activate(api: HostPluginApi & PluginWorkApi): void {
  deactivate();
  const it = createPodcast(api);
  it.begin();
  // A mapped copy: an interface has no index signature, which `handleAll`'s constraint asks for.
  const off = handleAll<{ [K in keyof PodcastMethods]: PodcastMethods[K] }>(api, it.methods);
  current = { it, off };
}

export function deactivate(): void {
  current?.off();
  current?.it.stop();
  current = null;
}

export function shutdown(): void {
  current?.it.stop();
}
