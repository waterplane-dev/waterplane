/**
 * Podcast's web half: one screen from the home ☰ menu, a line for words picked in the reader (`fromHere.ts`), and a strip on every other screen while an episode plays. The desktop writes and
 * speaks the episodes (`../host`); what is picked, what plays and where it was left is decided here. Contract: `../shared/wire.mts`.
 *
 * Imports only `@waterplane/sdk`, `@waterplane/kit`, `@waterplane/shared`, react, lucide-react and its own folder
 * (`local/extension-boundary`).
 */
import { createElement } from "react";
import { Podcast } from "lucide-react";
import { featureSheetId, isExtensionEnabled, keepStores, registerDemoPlugin, type FeatureManifest } from "@waterplane/sdk";
import { PODCAST_ID, STATUS_PUSH } from "../shared/wire.mts";
import { demoFixture } from "./demofixture.ts";
import { PlayerBar, useBarShown } from "./PlayerBar.tsx";
import { PodcastSheet } from "./PodcastSheet.tsx";
import { podcastFrom, watchHere } from "./fromHere.ts";
import { watchWorld } from "./player.ts";
import { formOpen, leaveScreen, notePush, opened, openPodcast, unfolded } from "./state.ts";

registerDemoPlugin(PODCAST_ID, demoFixture());

export const manifest: FeatureManifest = {
  // The literal forms (`tools/webshape.test.mjs` reads them); `state.ts` opens the same id.
  id: "podcast",
  // `keep`: a session opened from a chapter leads back here by its own arrow too, to the chapter it was opened from (R-navigation-006).
  sheets: [{ id: featureSheetId("podcast", "home"), persisted: false, render: () => createElement(PodcastSheet), onLeave: (why) => { if (why === "close") leaveScreen(); }, keep: keepStores(opened, formOpen, unfolded) }],
  docks: [{ id: "player", useShown: useBarShown, render: () => createElement(PlayerBar) }],
  launcherItems: [{ id: "podcast", label: "Podcast", icon: Podcast, order: 2, open: () => openPodcast(), title: "Podcast: hear what your agents built, why, and what was hard" }],
  readerActions: [{
    id: "from-here", icon: Podcast, menuLabel: "Podcast from here", barLabel: "podcast of these",
    run: (_core, { sessionId, picks, from }) => void podcastFrom(sessionId, picks, from),
  }],
  pushes: { [STATUS_PUSH]: notePush },
  hideWhen: () => !isExtensionEnabled(PODCAST_ID),
  boot: () => { const offs = [watchWorld(), watchHere()]; return () => { for (const off of offs) off(); }; },
};
