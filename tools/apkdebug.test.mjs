// A release APK is never debuggable, and the debug scripts say what they cost (applock-sealed-4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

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

// Android injects a Java interface into every frame, the sandboxed artifact iframe included.
test("the shell's own page interface is main-frame only", () => {
  const nav = read("packages/app/android/app/src/main/java/dev/waterplane/app/ShellNavPlugin.java");
  assert.match(nav, /if \(isMainFrame\) dispatch\(/);
  assert.match(nav, /window!==window\.top\)return;/);
  const dir = "packages/app/android/app/src/main/java/dev/waterplane/app";
  const adds = readdirSync(new URL(`../${dir}`, import.meta.url))
    .flatMap((f) => read(`${dir}/${f}`).match(/\.addJavascriptInterface\(/g)?.map(() => f) ?? []);
  assert.deepEqual(adds, ["ShellNavPlugin.java"], "one call: the fallback for a WebView without the two features");
  assert.match(nav, /} else {[^}]*\.addJavascriptInterface\(/);
});
