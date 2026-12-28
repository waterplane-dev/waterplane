/**
 * What a page of one extension must not carry, and the module that stands in for it at BUILD time: real path under
 * `packages/web/src` → stand-in, same exported names (`alone.test.mjs`). The main app's build never reads this. The demo is
 * left out because it can draw screens no desktop sent; the installer because such a page installs nothing; the banners because
 * `PairForm.tsx` needs two functions of that file, and it brings the app lock, the halt, the plugins and the restart with it;
 * the update keys because `pairNative.ts` asks after a pairing whether that desktop may update the app, and here none may.
 */
export const STANDINS = {
  "demo/mode.ts": "alone/standins/demoMode.ts",
  "demo/media.ts": "alone/standins/demoMedia.ts",
  "demo/world.ts": "alone/standins/demoWorld.ts",
  "demo/transport.ts": "alone/standins/demoTransport.ts",
  "sdk/demoPlugin.ts": "alone/standins/demoPlugin.ts",
  "nativeInstall.ts": "alone/standins/nativeInstall.ts",
  "core/Banners.tsx": "alone/standins/banners.ts",
  "updatePins.ts": "alone/standins/noUpdateKeys.ts",
};
