/**
 * The item's page and "More", rendered over a fake desktop: the page says what the item is doing now, in full, once.
 *
 *     node --test packages/web/src/features/waiting/itemPage.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

const none = () => {}, disk = new Map();
globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => { disk.set(k, String(v)); }, removeItem: (k) => { disk.delete(k); }, key: () => null, length: 0 };
globalThis.window ??= Object.assign(globalThis, { addEventListener: none, removeEventListener: none });
globalThis.document ??= { addEventListener: none, removeEventListener: none, visibilityState: "visible", body: {}, querySelector: () => null,
  documentElement: { setAttribute: none, removeAttribute: none, dataset: {}, style: { setProperty: none, removeProperty: none } } };
globalThis.location ??= { hash: "", pathname: "/", search: "" };
globalThis.history ??= { state: null, pushState: none, replaceState: none, back: none, go: none };

const { createElement } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { ItemPage } = await import("./ItemPage.tsx");
const { MoreBody, TopLine } = await import("./More.tsx");
const D = await import("./data.ts");
const { autoPlaces } = await import("../../autoSessions.ts");
const { bindCore } = await import("../../core/api.ts");
const H = await import("../../waiting/waitingHarness.mjs");

const NOW = Date.now(), HOUR = H.HOUR;
let world, status;
beforeEach(() => {
  world = { intents: [], sessions: [H.session()] }; status = "open";
  autoPlaces.set(null);
  bindCore({
    conn: { get status() { return status; } },
    queue: { entries: [], blocked: new Map(), goneLanes: () => [], laneLabel: (k) => k, repoIdOf: () => "r1" },
    world: {
      get intents() { return world.intents; }, get sessions() { return world.sessions; }, schedules: [], backlog: [], repos: [], budget: null, backlogAuto: true,
      cwdVisible: () => true, repoForCwd: () => null, sessionRowTitle: (s) => s.tabTitle,
    },
    say: { toast: none, track: none }, nav: {},
  });
});
/** The page as text: tags out, one space between what stands apart. */
const text = (html) => html.replace(/<svg.*?<\/svg>/gs, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const page = (key) => text(renderToStaticMarkup(createElement(ItemPage, { itemKey: key })));

test("the page follows its item from group to group: same address, another title, other verbs", () => {
  const words = "Sort the beds by sowing date.\n\nKeep the old order for the herbs.";
  const base = H.work({ id: "w", payload: { kind: "prompt", steps: [words] } });
  const show = (over) => { world.intents = [{ ...base, ...over }]; return page("w"); };
  const failed = show({ state: "failed", settledAt: NOW - HOUR, result: { at: NOW - HOUR, ok: false, detail: "the session exited before the task finished" } });
  assert.match(failed, /Did not run/);
  assert.match(failed, /Keep the old order for the herbs/, "the words in full");
  assert.match(failed, /try again/i);
  const running = show({ state: "running", startedAt: NOW - HOUR, sessionId: "deploy-1" });
  assert.match(running, /^(?:\S+ )?Running/);
  assert.match(running, /open/);
  assert.doesNotMatch(running, /Did not run|try again/i);
  const done = show({ state: "done", startedAt: NOW - HOUR, settledAt: NOW - 5 * H.MIN });
  assert.match(done, /Finished/);
  assert.match(done, /for 55 min/);
});

test("an item that is gone is one sentence and a way back", () => {
  assert.match(page("nobody"), /Reading the list from the desktop….*back$/, "before the first answer nothing is called gone");
  world.intents = [H.work()];
  assert.match(page("nobody"), /not in the list any more.*back$/);
  status = "closed";
  assert.match(page("nobody"), /not in the last list this phone has/);
});

test("several repos: each with its state, its error, and a tap into the session that is open", () => {
  const [head, a, b, c] = H.sweep(["done", "failed", "done"], { id: "s1", settledAt: NOW - HOUR }, { settledAt: NOW });
  world.intents = [head, { ...a, sessionId: "deploy-1" }, { ...b, result: { at: NOW, ok: false, detail: "no such folder" } }, { ...c, sessionId: "closed-1" }];
  const key = D.waitingNow().items.find((i) => i.kind === "sweep")?.key;
  assert.ok(key, "a run is an item");
  const t = page(key);
  assert.match(t, /r1 failed: no such folder/);
  assert.match(t, /r2 done, its session is closed/);
  const html = renderToStaticMarkup(createElement(ItemPage, { itemKey: key }));
  assert.equal(html.match(/<button[^>]*class="wi-row"/g)?.length, 1, "only an open session is a button");
});

test("a build: its command, why it broke in its own words, and the whole output one tap away", () => {
  world.intents = [H.build({ id: "b", state: "failed", startedAt: NOW - HOUR, settledAt: NOW, result: { at: NOW, ok: false, detail: "build failed (exit 1)\n> Task :app:lint FAILED" } })];
  const t = page("b");
  assert.match(t, /\.\/gradlew assembleDebug/);
  assert.match(t, /Task :app:lint FAILED/);
  assert.match(t, /see all it printed/);
});

test("without the desktop a verb that needs it is a sentence, never a button, and the kept ones stay", () => {
  status = "closed";
  world.intents = [H.failed("x", { id: "w", settledAt: NOW })];
  const it = D.findItem("w"), more = renderToStaticMarkup(createElement(MoreBody, { it, surface: "page", after: none }));
  assert.match(text(more), /remove.*: Connect to the desktop first|Connect/i);
  assert.doesNotMatch(more, /disabled/);
  assert.match(page("w"), /try again/i);
});

test("a full desktop: the line on top opens the sessions that take the places", () => {
  world.intents = [H.blocked("noSlot", { id: "w" })];
  const top = () => text(renderToStaticMarkup(createElement(TopLine, { it: D.findItem("w"), surface: "sheet" })));
  assert.equal(top(), "It starts when a place is free. close one to make room");
  status = "closed";
  assert.equal(top(), "It starts when a place is free.");
});

test("a running item shows what was chosen for its end, and changes it only with the desktop there", () => {
  world.intents = [H.work({ id: "w", state: "running", startedAt: NOW - HOUR, sessionId: "deploy-1", closeWhenDone: true })];
  assert.match(page("w"), /When done its session closes leave its session open flag for follow up when done/);
  status = "closed";
  assert.match(page("w"), /When done its session closes/);
  assert.doesNotMatch(page("w"), /leave its session open/);
});

test("with an unsaved change in the sheet More has no verb on the saved item, and says so", () => {
  const it = H.one(H.work({ manual: true })), more = (unsaved) => renderToStaticMarkup(createElement(MoreBody, { it, surface: "sheet", unsaved }));
  assert.match(more(false), /<button/);
  assert.match(text(more(true)), /Save or discard your change first\./);
  assert.doesNotMatch(more(true), /<button/);
});
