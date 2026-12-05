// A release APK is never debuggable, and the debug scripts say what they cost (applock-sealed-4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("the release build type is explicitly not debuggable", () => {
  const gradle = read("packages/app/android/app/build.gradle");
  const release = gradle.match(/buildTypes\s*{\s*release\s*{([^}]*)}/)?.[1] ?? "";
  assert.match(release, /debuggable\s+false/);
  assert.doesNotMatch(gradle, /debuggable\s+true/);
});

test("every script that builds a debug APK prints the warning first", () => {
  const scripts = JSON.parse(read("packages/app/package.json")).scripts;
  for (const [name, cmd] of Object.entries(scripts)) {
    if (/assemble\w*Debug/.test(cmd)) assert.match(cmd, /^node \.\/scripts\/debug-apk-warning\.mjs && /, `${name} must warn`);
  }
});

test("the shell refuses service workers, and builds no bridge on a WebView without the message listener", () => {
  const cfg = read("packages/app/capacitor.config.ts");
  assert.match(cfg, /resolveServiceWorkerRequests:\s*false/);
  // minWebViewVersion alone blocks nothing (Capacitor only logs without server.errorPath), so it must not be relied on.
  assert.doesNotMatch(cfg, /^\s*minWebViewVersion:/m, "minWebViewVersion is not the gate; MainActivity.load is");
  const main = read("packages/app/android/app/src/main/java/dev/waterplane/app/MainActivity.java");
  const load = main.match(/protected void load\(\)\s*{([\s\S]*?)\n    }\n/)?.[1] ?? "";
  assert.match(load, /!WebViewFeature\.isFeatureSupported\(WebViewFeature\.WEB_MESSAGE_LISTENER\)/);
  assert.ok(load.indexOf("return;") > -1 && load.indexOf("return;") < load.indexOf("super.load()"), "an unsupported WebView must return before super.load()");
  assert.match(read("packages/app/android/app/build.gradle"), /implementation "androidx\.webkit:webkit:/);
});
