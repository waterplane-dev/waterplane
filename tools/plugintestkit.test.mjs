// Guard: the plugin testkit's fake implements EVERY member of `HostPluginApi`, and adds none the
// host lacks. A new API member fails this until `packages/plugin-testkit/fakeapi.mjs` has it (and
// the plugins' tests are then run against the new contract). Reads plugin/api.ts and work.ts; imports the kit,
// which needs shared/dist (`npm run build:shared`), so this runs in the push tier.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file) => readFileSync(new URL(`../packages/shared/src/plugin/${file}`, import.meta.url), "utf8");

/** The member names of `export interface <name> { … }`: statements at brace depth 0. */
export function apiMembers(text, name) {
  const at = text.search(new RegExp(`export interface ${name}(?: extends [\\w, ]+)? \\{`));
  assert.ok(at >= 0, `${name} not found`);
  let i = text.indexOf("{", at) + 1, depth = 1;
  const start = i;
  for (; i < text.length && depth > 0; i++) { if (text[i] === "{") depth++; else if (text[i] === "}") depth--; }
  const body = text.slice(start, i - 1).replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, "");
  const names = new Set();
  let d = 0, stmt = "";
  const flush = () => { const m = /^\s*(?:readonly\s+)?([A-Za-z_]\w*)/.exec(stmt); if (m) names.add(m[1]); stmt = ""; };
  for (const ch of body) {
    if ("{([".includes(ch)) d++;
    else if ("})]".includes(ch)) d--;
    if (ch === ";" && d === 0) flush(); else stmt += ch;
  }
  flush();
  return [...names];
}

/** `HostPluginApi` with every interface it extends; one that is not read here fails rather than going unseen. */
function members() {
  const src = read("api.ts"), extended = /export interface HostPluginApi extends ([\w, ]+?) \{/.exec(src)?.[1]?.split(/,\s*/) ?? [];
  assert.deepEqual(extended, ["PluginWorkApi"], "HostPluginApi extends another interface: read its members here too");
  return [...apiMembers(src, "HostPluginApi"), ...apiMembers(read("work.ts"), "PluginWorkApi")];
}

test("the extractor finds the API (guards the guard)", () => {
  const m = members();
  for (const k of ["id", "dataDir", "backend", "notify", "bindConversation", "tail", "supports", "offerFile", "onHook", "on", "recentWork", "callPlugin"]) assert.ok(m.includes(k), `${k} missing from ${m.join(",")}`);
  assert.ok(m.length >= 40, `only ${m.length} members found`);
});

test("fakeApi() implements every HostPluginApi member and invents none", async () => {
  const { fakeApi } = await import("../packages/plugin-testkit/index.mjs");
  const all = members();
  const api = fakeApi({ supports: { dialogKeysThenTyped: true } });
  const missing = all.filter((k) => !(k in api));
  assert.deepEqual(missing, [], `HostPluginApi gained ${missing.join(", ")} — add it to packages/plugin-testkit/fakeapi.mjs`);
  const extra = Object.keys(api).filter((k) => !k.startsWith("_") && !all.includes(k));
  assert.deepEqual(extra, [], `the fake has ${extra.join(", ")}, which HostPluginApi does not (rename with a leading _ if it is a test helper)`);
  // a fake without `supports` is an older host: the member is absent, not false
  assert.equal("supports" in fakeApi(), false);
});
