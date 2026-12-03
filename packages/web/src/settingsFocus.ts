/**
 * "Change this" from anywhere in the app: open Settings narrowed to the ONE
 * row a readout is reporting, instead of on the top of a 54-row screen with a
 * toast saying "see Settings". A root module because doors live in features,
 * core and top-level sheets alike, and a feature may not import another.
 *
 * The pin is transient: the sheet drops it when it closes and when anything is
 * typed in the search box, and the filter bar says what it is hiding with a
 * clear button — a door is a filter, and a filter says "n of N".
 */
import { core, createStore, useStore } from "./sdk";
import { PLUGIN_SCOPE, ROW_SETS, SET_SCOPE, settingRow } from "./settingsIndex";

export const settingsOnly = createStore<string | null>(null);

/** The plugin the `pluginSettings` overlay is narrowed to (`plugin:<id>`). Not the Settings pin: that overlay is its OWN
 *  route entry above the manager, so Back lands on the manager and the plain `settings` underneath is never filtered.
 *  Memory only; the overlay is not persisted, so a reload never shows a scope that is gone. */
export const pluginScope = createStore<string | null>(null);

export function useSettingsOnly(): string | null {
  return useStore(settingsOnly);
}

/** Open Settings showing only row `id` (a `settingsIndex.ts` id). An id the
 *  catalogue does not know opens the whole screen rather than an empty one. */
export function openSettingsAt(id: string): void {
  const c = core();
  settingsOnly.set(settingRow(id) ? id : null);
  c.say.track("action:settings.door");
  c.nav.open("settings");
}

/** Open Settings showing only the rows of a named set (`ROW_SETS`) — the gear on a screen
 *  whose look those rows decide. An unknown set opens the whole screen. */
export function openSettingsSet(name: string): void {
  const c = core();
  settingsOnly.set(Object.hasOwn(ROW_SETS, name) ? `${SET_SCOPE}${name}` : null);
  c.say.track(`action:settings.set.${name}`);
  c.nav.open("settings");
}

/** Open the plugin manager itself: where a plugin this desktop has not got is added. */
export function openPluginManager(): void {
  const c = core();
  c.say.track("action:settings.door");
  c.nav.open("pluginManager");
}

/**
 * Open the `pluginSettings` overlay (Settings narrowed to ONE plugin): its section in the plugins row plus every settings row its
 * extension contributes. The filter bar says what is hidden ("n of N") and its clear closes back to the manager.
 */
export function openPluginSettings(id: string): void {
  const c = core();
  pluginScope.set(`${PLUGIN_SCOPE}${id}`);
  c.say.track("action:settings.door");
  c.nav.open("pluginSettings");
}
