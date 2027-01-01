/** The notes that could not leave the retired pad, to read and to copy. The sheet keeps the pad's old id. README.md says what it owns. */
import { createElement } from "react";
import type { FeatureManifest } from "../../sdk";
import { PadLeftSheet } from "./PadLeftSheet";

export { bindPadLeft, setPadLeft } from "./actions";
export { PadLeftLine } from "./PadLeftLine";
export { padLeft } from "./store";

export const manifest: FeatureManifest = {
  id: "padleft",
  sheets: [{ id: "pad", persisted: false, render: () => createElement(PadLeftSheet) }],
};
