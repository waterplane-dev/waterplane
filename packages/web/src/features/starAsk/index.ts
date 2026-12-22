/** The one-time star question. README.md says what it owns. */
import { createElement } from "react";
import type { FeatureManifest } from "../../sdk";
import { StarSettings } from "./StarSettings";
import { bootStarAsk, onSent } from "./actions";

export { StarAskRow } from "./StarAskRow";

export const manifest: FeatureManifest = {
  id: "starAsk",
  messages: { "sent.new": (msg) => onSent(msg.entry) },
  settings: [{ group: "tools", order: -6.5, render: () => createElement(StarSettings) }],
  boot: () => bootStarAsk(),
};
