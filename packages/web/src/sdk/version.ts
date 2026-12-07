/**
 * The web SDK's version, semver `MAJOR.MINOR.PATCH`: what an extension's `web/` half builds
 * against (`sdk/index.ts`). Same rule as `PLUGIN_API_VERSION`: MAJOR removes or changes the
 * meaning of an export, MINOR adds one, PATCH changes no shape. `tools/apisurface.test.mjs`
 * snapshots the exported surface and fails until this and `tools/apisurface.golden.json` move together.
 */
export const SDK_VERSION = "1.10.0";
