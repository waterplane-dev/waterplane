/**
 * Read aloud's web half: a button on every answer, a verb for words picked in the reader, a line in a session's menu,
 * a player in the strip at the top, its screen, the screen of the voice, and the help. The desktop turns words into sound
 * (`../host`); which words and when is decided here. Contract: `../shared/wire.mts`.
 *
 * Imports only `@waterplane/sdk`, `@waterplane/kit`, `@waterplane/shared`, react, lucide-react and its own folder
 * (`local/extension-boundary`).
 */
import { createElement } from "react";
import { Headphones } from "lucide-react";
import { featureSheetId, isExtensionEnabled, registerDemoPlugin, type FeatureManifest } from "@waterplane/sdk";
import { READ_ALOUD_ID, STATUS_PUSH } from "../shared/wire.mts";
import { HelpSheet } from "./HelpSheet.tsx";
import { PlayerBar, useBarShown } from "./PlayerBar.tsx";
import { PlayerSheet } from "./PlayerSheet.tsx";
import { listen, listenToLast, watchWorld } from "./player.ts";
import { hasAnswer } from "./playerLogic.ts";
import { VoiceRow } from "./VoiceRow.tsx";
import { demoFixture } from "./voice/demofixture.ts";
import { VoiceSheet } from "./voice/VoiceSheet.tsx";
import { leaveVoice, noteVoicePush } from "./voice/state.ts";

registerDemoPlugin(READ_ALOUD_ID, demoFixture());

export const manifest: FeatureManifest = {
  // The literal forms (`tools/webshape.test.mjs` reads them); `state.ts` and `voice/state.ts` open the same ids.
  id: "read-aloud",
  sheets: [
    { id: featureSheetId("read-aloud", "player"), persisted: false, render: () => createElement(PlayerSheet) },
    { id: featureSheetId("read-aloud", "voice"), persisted: false, render: () => createElement(VoiceSheet), onLeave: leaveVoice },
    { id: featureSheetId("read-aloud", "help"), persisted: false, render: () => createElement(HelpSheet) },
  ],
  docks: [{ id: "player", useShown: useBarShown, render: () => createElement(PlayerBar) }],
  turnActions: [{
    id: "listen", icon: Headphones, title: "listen to this answer", available: hasAnswer,
    run: (_core, { sessionId, turn }) => listen({ sessionId, turn }),
  }],
  readerActions: [{
    id: "listen", icon: Headphones, menuLabel: "Listen from here", barLabel: "listen to these",
    run: (_core, { sessionId, picks, from }) => { const turn = picks[0]?.turn; if (turn) listen({ sessionId, turn, picks, from }); },
  }],
  menuItems: [{
    id: "last", label: "Listen to the last answer", icon: Headphones,
    open: (_core, { active }) => listenToLast(active),
  }],
  settings: [{
    group: "appearance", order: 50, render: () => createElement(VoiceRow),
    rows: [{ id: "read-aloud", label: "Read aloud", keywords: "read aloud listen voice speech speak tts text to speech audio pocket kokoro engine summary summaries model haiku claude ollama local headphones" }],
  }],
  pushes: { [STATUS_PUSH]: noteVoicePush },
  hideWhen: () => !isExtensionEnabled(READ_ALOUD_ID),
  boot: watchWorld,
};
