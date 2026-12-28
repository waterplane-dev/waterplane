// A page of one extension (mountAlone.tsx): what its core answers, what it may write, and what stands in for the demo and the installer.
import "../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { STANDINS } from "./standins/table.mjs";
import { exportedNames } from "./standins/names.mjs";

const { coreAlone, ELSEWHERE, NO_LINK, mayWrite, sessionsAfter } = await import("./coreAlone.ts");
const SRC = join(import.meta.dirname, "..");
const SHEET = "feature:x/main";

function rig(over = {}) {
  const said = [], sent = [];
  const conn = { status: "open", send: (f) => { sent.push(f); }, trySend: (f) => { if (conn.status !== "open") return false; sent.push(f); return true; } };
  const world = { sessions: [], repos: [], reposAt: 0 };
  const core = coreAlone({ conn, sheet: SHEET, world: () => world, refreshRepos: () => said.push("refresh"), toast: (t) => said.push(t), confirm: async () => true, ...over });
  return { core, conn, world, said, sent };
}
const call = { t: "plugin.call", ackId: "a", plugin: "x", method: "m", args: {} };
const typed = { t: "session.input", id: "s1", data: "\x1b" };

test("every stand-in exports the same names as the module it stands in for", () => {
  for (const [real, standin] of Object.entries(STANDINS)) {
    assert.ok(existsSync(join(SRC, real)), `${real} moved: change standins/table.mjs with it, or the page carries it again`);
    assert.deepEqual(exportedNames(join(SRC, standin)), exportedNames(join(SRC, real)), standin);
  }
});

test("the stand-ins never say there is a demo or an installer", async () => {
  const mode = await import("./standins/demoMode.ts"), plugin = await import("./standins/demoPlugin.ts"), install = await import("./standins/nativeInstall.ts");
  plugin.registerDemoPlugin("x", { calls: { m: () => "made up" }, pushes: () => [["ask", {}]], always: true });
  assert.equal(mode.isDemo(), false);
  assert.equal(plugin.demoPluginCall("x", "m", {}), undefined);
  assert.deepEqual(plugin.demoPluginReplay(), []);
  assert.equal(install.nativeInstallSupported(), false);
  await assert.rejects(install.nativeInstall("1"), /cannot install/);
  const pins = await import("./standins/noUpdateKeys.ts");
  let put = 0; const shell = { pinUpdateKey: async () => { put++; return { pinned: true }; } };
  assert.equal(await pins.askShell(shell, [], null, { id: "r", name: "x", base: "http://100.64.0.5" }, "h", "k"), "later");
  assert.equal(pins.keepKey(null, { id: "r" }, "h", "k", 1), false);
  assert.equal(put, 0, "no desktop is asked about: none may update this app");
});

test("the page writes plugin frames and no others, by every way out", () => {
  assert.equal(mayWrite(call), true);
  const { core, said, sent } = rig();
  core.conn.send(typed);
  assert.equal(core.conn.trySend(typed), false);
  assert.equal(core.conn.liveSend(typed, "done"), false);
  assert.equal(core.conn.liveAsk(typed), false);
  assert.equal(core.conn.liveSendAll([call, typed], "done"), false);
  assert.deepEqual(sent, [], "not even the plugin frame of a batch that holds another");
  assert.deepEqual(said, [ELSEWHERE, ELSEWHERE, ELSEWHERE, ELSEWHERE]);
  assert.equal(core.conn.liveSend(call, "done"), true);
  assert.deepEqual(sent, [call]);
  assert.equal(said.at(-1), "done");
});

test("with no connection a live write is refused in the caller's words, and nothing waits to go later", () => {
  const { core, conn, said, sent } = rig();
  conn.status = "closed";
  assert.equal(core.conn.liveSend(call, "done", "not now"), false);
  assert.equal(core.conn.liveAsk(call), false);
  assert.deepEqual([said, sent], [["not now", NO_LINK], []]);
  assert.equal(core.conn.status, "closed", "read live, never a copy");
});

test("the one sheet is always up; another sheet, a prompt and a shell are in the main app, said once a tap", () => {
  const { core, said } = rig();
  assert.equal(core.nav.overlay, SHEET);
  core.nav.open(SHEET); core.nav.close(SHEET);
  assert.deepEqual(said, []);
  core.nav.open("devices");
  core.nav.openSend({ prompts: ["x"] });
  assert.equal(core.launch.focusShell("k"), null);
  core.queue.queueOp({ t: "build.run" }, "lane", "x");
  assert.deepEqual(said, [ELSEWHERE, ELSEWHERE, ELSEWHERE, ELSEWHERE]);
  assert.equal(core.launch.shellCant(), ELSEWHERE, "a reason for `Unavailable`, not a dead button");
});

test("an extension takes over a member of its own; the rest of that part still answers", () => {
  const seen = [];
  const { core, said } = rig({ takes: { nav: { openSend: (s) => seen.push(s.prompts[0]) } } });
  core.nav.openSend({ prompts: ["shared"] });
  assert.deepEqual([seen, said], [["shared"], []]);
  core.nav.openGit("r1");
  assert.deepEqual(said, [ELSEWHERE]);
});

test("the lists are the desktop's, read at the moment of asking", () => {
  const { core, world } = rig();
  assert.equal(core.world.reposAt, 0, "not read yet is not none");
  world.repos = [{ repoId: "r", repoName: "shop", worktreePath: "/dev/shop" }]; world.reposAt = 5;
  world.sessions = [{ id: "s1", cwd: "/dev/shop/api", title: "t" }];
  assert.equal(core.world.repoForCwd("/dev/shop/api")?.repoName, "shop");
  assert.equal(core.world.sessionRepo(world.sessions[0])?.repoName, "shop");
  assert.equal(core.world.repoForCwd("/dev/shopping"), null);
});

test("the page's own files reach neither the app, the registry, the updater nor the service worker", () => {
  for (const f of ["mountAlone.tsx", "WhichDesktop.tsx", "coreAlone.ts"]) {
    const src = readFileSync(join(import.meta.dirname, f), "utf8");
    const froms = [...src.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(froms.filter((x) => /\/(App|main|registry|webUpdate|UpdateBanner|HostSetup)(\.tsx?)?$/.test(x)), [], f);
  }
});

test("while the page is quiet a toast waits, the one already up goes, and what waited is said after it", async () => {
  const { hush } = await import("./quiet.ts"), { onToast, showToast } = await import("../toast.ts");
  let still = false, up = null; const fns = new Set(), set = (v) => { still = v; for (const f of fns) f(); };
  const off = [onToast((t) => { up = t; }), hush({ get: () => still, subscribe: (f) => { fns.add(f); return () => fns.delete(f); } })];
  showToast("before");
  assert.equal(up, "before");
  set(true); assert.equal(up, null, "nothing a desktop worded stays up");
  showToast("the code is 123 456"); assert.equal(up, null);
  set(false); assert.equal(up, "the code is 123 456", "said late, not lost");
  for (const f of off) f();
});

test("a socket that stays shut dials again and never reloads the packed page; a page the desktop serves does reload", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000_000 });
  const kept = Object.fromEntries(["window", "document", "WebSocket", "location", "fetch"].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const heard = {}, put = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  let dials = 0, reloads = 0;
  const on = (e, f) => { (heard[e] ??= []).push(f); };
  try {
    put("window", { addEventListener: on, setTimeout: (...a) => setTimeout(...a), clearTimeout: (x) => clearTimeout(x), setInterval: (...a) => setInterval(...a), clearInterval: (x) => clearInterval(x) });
    put("document", { addEventListener: on, visibilityState: "visible" });
    put("location", { reload: () => { reloads++; }, protocol: "http:", host: "localhost" });
    put("fetch", async () => ({ ok: true, json: async () => ({}) }));
    put("WebSocket", class { static OPEN = 1; static CONNECTING = 0; readyState = 3; constructor() { dials++; setTimeout(() => this.onclose?.({ code: 1006 }), 10); } close() {} send() {} });
    const { HostConnection, setReloadGuard } = await import("../ws.ts"), { neverReload } = await import("./quiet.ts");
    neverReload();
    new HostConnection("ws://100.64.0.5:8770/ws");
    const minute = async () => { for (const f of heard.focus) f(); for (let i = 0; i < 120; i++) { t.mock.timers.tick(500); for (let k = 0; k < 8; k++) await null; } };
    await minute();
    assert.equal(reloads, 0);
    assert.ok(dials > 5, `it kept dialling (${dials})`);
    setReloadGuard(null); await minute();
    assert.ok(reloads > 0, "else this test shows nothing");
  } finally { for (const [k, d] of Object.entries(kept)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
});

test("an address another app offers goes into an empty field, never over typed words, and nowhere once there is a desktop", async () => {
  const { offerCase } = await import("./offered.ts");
  const at = "http://100.64.0.5:8770";
  assert.equal(offerCase(at, "", false), "fill");
  assert.equal(offerCase(at, "  ", false), "fill");
  assert.equal(offerCase(at, "mac.tail", false), "beside");
  assert.equal(offerCase(at, at, false), "there");
  assert.equal(offerCase(at, "", true), null, "a desktop is set");
  assert.equal(offerCase(null, "", false), null);
});

test("a session that opens, is renamed or ends after the connection is in the list as it is now", () => {
  const a = { id: "a", title: "one" }, b = { id: "b", title: "two" };
  let l = sessionsAfter([], { t: "session.list", sessions: [a] });
  l = sessionsAfter(l, { t: "session.created", session: b }); assert.deepEqual(l, [a, b]);
  l = sessionsAfter(l, { t: "session.updated", session: { ...a, title: "new" } }); assert.deepEqual(l.map((s) => s.title), ["new", "two"]);
  assert.deepEqual(sessionsAfter(l, { t: "session.closed", id: "a" }), [b]);
  assert.equal(sessionsAfter(l, { t: "pong" }), null);
});

/** The page's own parts, bundled as the packed page has them. */
async function drawn() {
  const { createRequire } = await import("node:module"), { mkdirSync, rmSync } = await import("node:fs"), { pathToFileURL } = await import("node:url");
  const root = join(SRC, "../../.."), dir = join(root, "node_modules/.ssr"), out = join(dir, `alone-${process.pid}.mjs`);
  mkdirSync(dir, { recursive: true });
  await createRequire(join(root, "package.json"))("esbuild").build({
    stdin: { contents: 'export { Under } from "./Under.tsx"; export { OfferLine } from "./WhichDesktop.tsx";', resolveDir: import.meta.dirname, loader: "ts" }, bundle: true, platform: "node", format: "esm", outfile: out, jsx: "automatic", logLevel: "error",
    external: ["react", "react-dom", "lucide-react"], loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl" }, banner: { js: "const __noGlob = () => ({});" }, define: { "import.meta.env": "{}", "import.meta.glob": "__noGlob", __BUILD_ID__: '"T"' },
  });
  const had = "window" in globalThis; if (!had) globalThis.window = { addEventListener() {}, removeEventListener() {} }; // what the modules reach for as they load
  try { return await import(pathToFileURL(out).href); } finally { rmSync(out, { force: true }); if (!had) delete globalThis.window; }
}

test("the sheet stays under the sign-in, hidden, and while the sheet asks for silence no sign-in is drawn over it", async () => {
  const { createElement: h } = await import("react"), { renderToStaticMarkup: html } = await import("react-dom/server"), { Under } = await drawn();
  const sheet = h("input", { defaultValue: "half a word" });
  assert.match(html(h(Under, { over: h("i", null, "gate") }, sheet)), /^<i>gate<\/i><div style="display:none"><input value="half a word"/);
  assert.match(html(h(Under, { over: null }, sheet)), /^<div style="display:contents"><input/);
  const src = readFileSync(join(import.meta.dirname, "mountAlone.tsx"), "utf8");
  assert.match(src, /gate = !!gated && !still;/);
  assert.match(src, /<Under over=\{asking \? which : gate \? <AuthGate [^\n]*: null\}>\n[^\n]*\{sheet\(\)\}/);
  assert.equal(src.match(/sheet\(\)/g).length, 1, "drawn in one place, whatever stands over it");
  assert.match(src, /holdBack\(true\)/, "Back does not walk the sheet that is not seen");
});

test("what another app's address brings stands under the buttons, the name whole and breaking only itself", async () => {
  const { createElement: h } = await import("react"), { renderToStaticMarkup: html } = await import("react-dom/server"), { OfferLine } = await drawn();
  const { OFFERED_NOTE } = await import("./offered.ts"), line = (offer, plain = false) => html(h(OfferLine, { offer, plain, at: "http://mac.tailnet.ts.net", use() {} }));
  assert.match(line("beside"), /^<p class="set-note[^"]*"[^>]*>Another app on this phone offers <span style="overflow-wrap:anywhere">http:\/\/mac\.tailnet\.ts\.net<\/span>\.<\/p>.*Use that address/);
  assert.ok(line("there", true).includes(OFFERED_NOTE)); assert.notEqual(line("there", true), line("there")); assert.equal(line(null), ""); assert.equal(line("fill"), "");
  const src = readFileSync(join(import.meta.dirname, "WhichDesktop.tsx"), "utf8"), form = src.slice(src.indexOf("<form"), src.indexOf("</form>"));
  assert.ok(form.indexOf("<OfferLine") > form.indexOf("I have a pairing code"));
  assert.doesNotMatch(form.slice(0, form.indexOf("<OfferLine")), /offer ===|OFFERED_NOTE/);
  assert.match(form, /\{plain && !theirs && <SetWarn>/); assert.match(src, /style=\{\{ margin: "0 auto" \}\}/, "a card held in the middle would move up as it grows");
});
