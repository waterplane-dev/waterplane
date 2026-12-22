/**
 * Auto-compact settings for one repo and for every repo, each change proven by the CLI's own
 * `/context`: the `compactSettings` sheet. README.md says what it owns.
 */
import { createElement } from "react";
import type { FeatureManifest } from "../../sdk";
import { compactSubject } from "../../compactSettingsDoor";
import { CompactSettingsSheet } from "./CompactSettingsSheet";

export { openCompactSettings, closeCompactSettings } from "./actions";

export const manifest: FeatureManifest = {
  id: "compactSettings",
  sheets: [
    // Guarded like every scoped sheet: no subject returns null and the screen underneath paints.
    { id: "compactSettings", persisted: false, render: () => {
      const s = compactSubject.get();
      return s ? createElement(CompactSettingsSheet, { subject: s }) : null;
    } },
  ],
};
