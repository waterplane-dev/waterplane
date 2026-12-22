/**
 * The door and its close, re-exported from `compactSettingsDoor.ts` (the context sheet opens this
 * sheet and may not import a feature). The writes are the sheet's own `api` calls: each answers with
 * the re-read document, so there is no state here to keep in step.
 */
export { openCompactSettings, closeCompactSettings } from "../../compactSettingsDoor";
