/**
 * A prompt another app hands over with a repo (`handoverActions.ts`): the send sheet opens on it with that repo chosen, and nothing
 * else happens. The core is a stand-in that writes down every call, so a send, an attach or a key would be seen.
 */
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(spec, ctx, next) {
    if (spec === "../../sdk") return { url: `data:text/javascript,export const core=()=>globalThis.__core;export const otherDesktopAt=(at)=>at==="http://other:8770"%3F"Laptop":null`, shortCircuit: true };
    if (spec.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(spec)) for (const end of [".ts", "/index.ts"]) { const u = new URL(spec + end, ctx.parentURL); if (existsSync(fileURLToPath(u))) return next(u.href, ctx); }
    return next(spec, ctx);
  },
});
const { FROM_APP, FROM_APP_FOLDER, KEPT, NOT_IN_LIST, OTHER_DESKTOP, takeHandover } = await import("./handoverActions.ts");

const calls = [], asked = [];
let draft, yes, world;
const said = (name) => (...a) => { calls.push([name, ...a]); };
/** Every member that is not named here is written down when it is called: only `openSend` and words may be. */
const part = (own) => new Proxy(own, { get: (t, k) => t[k] ?? said(String(k)) });
beforeEach(() => {
  calls.length = asked.length = 0; draft = ""; yes = false;
  world = { reposAt: 1, repos: [{ id: "a", worktreePath: "/r/dev/shop", isPrimary: true }], refreshRepos: () => { world.reposAt++; world.onRead?.(); } };
  globalThis.__core = {
    world, compose: part({ loadSheetDraft: () => draft }), nav: part({}), queue: part({}), conn: part({}), launch: part({}),
    say: part({ track() {}, confirm: async (o) => { calls.push(["confirm", o.title]); return yes; } }),
  };
});
const take = (text, h) => takeHandover({ files: [], text }, h, (s) => asked.push(s));

test("R-apk-033: the send sheet opens with the words and the repo of this app's own list; nothing is sent", async () => {
  await take("look at it", { cwd: "/r/dev/shop", plan: true });
  assert.deepEqual(calls, [["openSend", { prompts: ["look at it"], target: { kind: "repo", cwd: "/r/dev/shop", launch: { permissionMode: "plan" } }, cwdHint: "/r/dev/shop", repoId: "a", origin: FROM_APP, settle: true }]]);
  assert.deepEqual(asked, []);
});

test("R-apk-033: one prompt stays one, and no other way to start than plan is taken over", async () => {
  await take("one\ftwo", { cwd: "/r/dev/shop", plan: undefined, launch: { permissionMode: "bypassPermissions" } });
  assert.deepEqual(calls[0][1].prompts, ["one\ntwo"]); assert.equal("launch" in calls[0][1].target, false);
});

test("R-apk-033: a new folder beside the repos is named in full; the list is read again first, for it may have come", async () => {
  await take("t", { cwd: "/r/dev/.new/x" });
  assert.equal(calls[0][1].origin, FROM_APP_FOLDER("/r/dev/.new/x")); assert.equal(world.reposAt, 2);
  calls.length = 0;
  world.onRead = () => { world.repos = [...world.repos, { id: "n", worktreePath: "/r/dev/fresh", isPrimary: true }]; };
  await take("t", { cwd: "/r/dev/fresh" });
  assert.equal(calls[0][1].repoId, "n");
});

test("R-apk-033: a folder this desktop does not have, or another desktop's, opens nothing by itself", async () => {
  await take("t", { cwd: "/elsewhere/shop" });
  assert.deepEqual(calls, [["toast", NOT_IN_LIST]]); assert.deepEqual(asked, [{ files: [], text: "t" }], "the ordinary question, without the wish");
  calls.length = 0;
  await take("t", { cwd: "/r/dev/shop", at: "http://other:8770" });
  assert.deepEqual(calls, [["toast", OTHER_DESKTOP("Laptop")]]);
});

test("R-apk-033: words that stand in the send sheet are put aside only after a yes", async () => {
  draft = "half a thought";
  await take("t", { cwd: "/r/dev/shop" });
  assert.deepEqual(calls.map((c) => c[0]), ["confirm", "toast"]); assert.equal(calls[1][1], KEPT);
  calls.length = 0; yes = true;
  await take("t", { cwd: "/r/dev/shop" });
  assert.deepEqual(calls.map((c) => c[0]), ["confirm", "openSend"]);
  calls.length = 0; draft = "t"; yes = false;
  await take("t", { cwd: "/r/dev/shop" });
  assert.deepEqual(calls.map((c) => c[0]), ["openSend"], "the same words are no loss");
});
