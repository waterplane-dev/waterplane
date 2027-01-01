// The plugin API's version and its compatibility rule (`shared/src/plugin.ts`,
// `PLUGIN_API_VERSION` / `pluginApiProblem`). The rule is the contract a fork's
// plugin builds on: same major, minor no newer than the host's, patch ignored —
// and a bare number, which every manifest written before semver carries, is
// that major's `.0`. A refusal is a SENTENCE naming both versions, never a
// silent skip.
import test from "node:test";
import assert from "node:assert/strict";
import {
  manifestProblems, parsePluginApiVersion, pluginApiProblem, PLUGIN_ACTION_CONFIRM_MAX, PLUGIN_ACTION_ICONS, PLUGIN_API_VERSION,
} from "../dist/plugin.js";

test("PLUGIN_API_VERSION is semver", () => {
  assert.match(PLUGIN_API_VERSION, /^\d+\.\d+\.\d+$/);
});

test("parsePluginApiVersion: semver strings and a bare major; nothing else", () => {
  assert.deepEqual(parsePluginApiVersion(1), { major: 1, minor: 0, patch: 0 });
  assert.deepEqual(parsePluginApiVersion("1.2"), { major: 1, minor: 2, patch: 0 });
  assert.deepEqual(parsePluginApiVersion("1.2.3"), { major: 1, minor: 2, patch: 3 });
  for (const bad of [1.5, -1, "1", "v1.0", "1.0.0-beta", "", null, undefined, {}, [1, 0]]) {
    assert.equal(parsePluginApiVersion(bad), null, `${JSON.stringify(bad)} is not a version`);
  }
});

test("pluginApiProblem: same major and minor no newer loads; the patch is never compared", () => {
  for (const ok of [1, "1.0", "1.0.0", "1.0.9", "1.2", "1.3", "1.3.7"]) {
    assert.equal(pluginApiProblem(ok, "1.3.0"), null, `${ok} loads on 1.3.0`);
  }
});

test("pluginApiProblem: a newer minor, another major or no version is refused in words", () => {
  const newer = pluginApiProblem("1.4", "1.3.0");
  assert.match(newer, /^apiVersion is "1\.4"; this daemon speaks 1\.3\.0/);
  assert.match(newer, /1\.0 up to 1\.3/);
  assert.match(newer, /needs a newer daemon/);
  assert.match(pluginApiProblem(2, "1.3.0"), /apiVersion is 2;.*needs a newer daemon/);
  assert.match(pluginApiProblem("1.0", "2.0.0"), /written for an older API and must be updated/);
  assert.match(pluginApiProblem(undefined, "1.0.0"), /apiVersion is undefined;.*must be a version like "1\.0"/);
  assert.match(pluginApiProblem("one", "1.0.0"), /must be a version/);
});

test("2.0: a 1.x plugin is refused, and the sentence names where the 2.0 contract is written", () => {
  assert.equal(PLUGIN_API_VERSION, "2.29.0");
  const why = pluginApiProblem("1.8");
  assert.match(why, /^apiVersion is "1\.8"; this daemon speaks 2\.29\.0, and loads plugins written for 2\.0 up to 2\.29; this plugin was written for an older API and must be updated/);
  assert.ok(why.endsWith(" — the 2.0 contract is docs/plans/backend-contract-v2.md"), why);
  assert.match(pluginApiProblem(1), /docs\/plans\/backend-contract-v2\.md$/);
  assert.equal(pluginApiProblem("2.0"), null);
  assert.equal(pluginApiProblem("2.1"), null); // 2.1: `supports` (dialogKeysThenTyped) — still loads on 2.2
  assert.equal(pluginApiProblem("2.2"), null); // 2.2: mode / commands facts, Tab keys, window, compactions, session spend
  assert.equal(pluginApiProblem("2.3"), null); // 2.3: caps.spendUnit, ledger hourly (c2)
  assert.equal(pluginApiProblem("2.4"), null); // 2.4: api.sessionOf
  assert.equal(pluginApiProblem("2.5"), null); // 2.5: api.repoApps, manifest autoOn, PluginView.auto
  assert.equal(pluginApiProblem("2.6"), null); // 2.6: api.notifyDone
  assert.equal(pluginApiProblem("2.7"), null); // 2.7: api.notifyDoneExcept
  assert.equal(pluginApiProblem("2.8"), null); // 2.8: api.revokeDevice (in-repo extensions only)
  assert.equal(pluginApiProblem("2.9"), null); // 2.9: PluginCaller.scope ("passive")
  assert.equal(pluginApiProblem("2.10"), null); // 2.10: setupFix's newProject
  assert.equal(pluginApiProblem("2.11"), null); // 2.11: api.optIn
  assert.equal(pluginApiProblem("2.12"), null); // 2.12: api.screenCapture
  assert.equal(pluginApiProblem("2.13"), null); // 2.13: api.tile, PluginView.tile
  assert.equal(pluginApiProblem("2.14"), null); // 2.14: tile choices / chosen / choose
  assert.equal(pluginApiProblem("2.15"), null); // 2.15: tile users → usedBy, action confirm
  assert.equal(pluginApiProblem("2.16"), null); // 2.16: action icon
  assert.equal(pluginApiProblem("2.17"), null); // 2.17: api.devicePaired (in-repo extensions only)
  assert.equal(pluginApiProblem("2.18"), null); // 2.18: PluginTileDef.history, the tile history on disk
  assert.equal(pluginApiProblem("2.20"), null); // 2.20: TurnSource.stop, CommandSource.run, caps.modeWords
  assert.equal(pluginApiProblem("2.19"), null); // 2.19: PluginSessionMatch.lastPromptBy
  assert.equal(pluginApiProblem("2.20"), null); // 2.20: TurnSource.stop, CommandSource.run, caps.modeWords
  assert.equal(pluginApiProblem("2.21"), null); // 2.21: PluginTileAbout (a tile picture's app and device)
  assert.equal(pluginApiProblem("2.22"), null); // 2.22: api.askModel (a plugin's cheap one-shot completion)
  assert.equal(pluginApiProblem("2.23"), null); // 2.23: offerFile's `keep`
  assert.equal(pluginApiProblem("2.24"), null); // 2.24: askModel's `local`, modelInfo
  assert.equal(pluginApiProblem("2.25"), null); // 2.25: askModel's `sessionId`, modelInfo(sessionId)
  assert.equal(pluginApiProblem("2.26"), null); // 2.26: PluginWorkApi (in-repo extensions only)
  assert.equal(pluginApiProblem("2.27"), null); // 2.27: PluginRepoWork.conversations (in-repo extensions only)
  assert.equal(pluginApiProblem("2.28"), null); // 2.28: PluginWriteRequest.onText (in-repo extensions only)
  assert.equal(pluginApiProblem("2.29"), null); // 2.29: notify({attention})
  assert.match(pluginApiProblem("2.30"), /this daemon speaks 2\.29\.0, and loads plugins written for 2\.0 up to 2\.29; this plugin needs a newer daemon$/);
  assert.doesNotMatch(pluginApiProblem("3.0"), /backend-contract-v2/); // a newer plugin needs a newer daemon, not this doc
});

test("a 2.x manifest (a bare 2 too) loads on this daemon; a 1.x one and 99 are refused", () => {
  const base = { id: "echo", name: "Echo", version: "1.0.0" };
  assert.deepEqual(manifestProblems({ ...base, apiVersion: 2 }), []);
  assert.match(manifestProblems({ ...base, apiVersion: 1, backends: ["x"] }).join(";"), /older API and must be updated — the 2\.0 contract is/);
  // 2.0 broke only the backend descriptor: a 1.x manifest that registers no backend still loads
  assert.deepEqual(manifestProblems({ ...base, apiVersion: 1 }), []);
  assert.deepEqual(manifestProblems({ ...base, apiVersion: "1.8", backends: [] }), []);
  assert.match(manifestProblems({ ...base, apiVersion: "1.9" }).join(";"), /older API and must be updated/);
  assert.deepEqual(manifestProblems({ ...base, apiVersion: PLUGIN_API_VERSION }), []);
  assert.match(manifestProblems({ ...base, apiVersion: 99 }).join(";"), /apiVersion is 99; this daemon speaks/);
});

test("2.15: an action's confirm is one non-empty line of at most PLUGIN_ACTION_CONFIRM_MAX characters (R-plugins-055)", () => {
  const base = { id: "sims", name: "Sims", version: "1.0.0", apiVersion: PLUGIN_API_VERSION };
  const act = (confirm) => manifestProblems({ ...base, actions: [{ id: "off", label: "Shut down", scope: "global", confirm }] });
  assert.deepEqual(act(undefined), [], "absent: one tap, as before");
  assert.deepEqual(act("Shut down this emulator?"), []);
  assert.deepEqual(act("x".repeat(PLUGIN_ACTION_CONFIRM_MAX)), []);
  for (const bad of ["", "   ", 5, true, "x".repeat(PLUGIN_ACTION_CONFIRM_MAX + 1), "two\nlines"]) {
    assert.match(act(bad).join(";"), /action "off" confirm must be one non-empty line of at most 120 characters/, JSON.stringify(bad));
  }
});

test("2.16: an action's icon is a name; an unknown one still loads (R-plugins-062)", () => {
  const base = { id: "sims", name: "Sims", version: "1.0.0", apiVersion: PLUGIN_API_VERSION };
  const act = (icon) => manifestProblems({ ...base, actions: [{ id: "off", label: "Shut down", scope: "global", icon }] });
  for (const ok of [undefined, "power", "close", "a-name-from-a-newer-host"]) assert.deepEqual(act(ok), [], String(ok));
  for (const bad of ["", 5, true]) assert.match(act(bad).join(";"), /action "off" icon must be a name/, JSON.stringify(bad));
  assert.ok(PLUGIN_ACTION_ICONS.includes("power") && PLUGIN_ACTION_ICONS.includes("run"));
});
