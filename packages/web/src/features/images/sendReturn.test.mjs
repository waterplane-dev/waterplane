/**
 * A picture in the Send sheet's words, tapped: marked, it goes back to that sheet and stands where the old one stood.
 *
 *     node --test packages/web/src/features/images/sendReturn.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

const none = () => {}, on = new Map();
globalThis.window ??= Object.assign(globalThis, { addEventListener: (k, f) => on.set(k, f), removeEventListener: none });
globalThis.document ??= { addEventListener: none, removeEventListener: none, visibilityState: "visible", body: {},
  documentElement: { setAttribute: none, removeAttribute: none, dataset: {}, style: { setProperty: none, removeProperty: none } } };
globalThis.localStorage ??= { getItem: () => null, setItem: none, removeItem: none, key: () => null, length: 0 };

const a = await import("./actions.ts");
const { ann, flow } = await import("./store.ts");
const { swapInDraft } = await import("./logic.ts");
const { bindCore } = await import("../../core/api.ts");

let draft = "", shown = null;
const said = [];
bindCore({
  nav: { open: (o) => { shown = o; }, close: () => { shown = null; }, setOverlay: (o) => { shown = o; }, sendSeeded: () => true, overlay: "image" },
  say: { toast: (t) => said.push(t), track: none },
  queue: { uploads: { current: () => null } },
  compose: {
    appendSheetDraft: (_, ref) => { draft = `${draft} ${ref}`; },
    rewriteSheetDraft: (_, edit) => { const n = edit(draft); if (n !== null) draft = n; return n !== null; },
  },
  world: { repos: [{ id: "r1", worktreePath: "/r/app" }] },
});
const OLD = ".claude/inbox/a.png", NEW = ".claude/inbox/a-marked.png";
const tap = () => a.markAttachment({ relPath: OLD, repoId: "r1", state: "host", mark: "send" });
beforeEach(() => { said.length = 0; shown = "image"; ann.set(null); flow.ret = "session"; flow.sendSwap = null; });

test("R-queue-038 the marked picture takes the old one's place, in whichever step names it, and the sheet is back", async () => {
  draft = `do this\fthen ${OLD} (marked: 1. red box (x 2%)) and stop`;
  await tap();
  assert.equal(ann.get().source.name, "a.png");
  await a.afterUpload(NEW, "1. say $& here");
  assert.equal(draft, `do this\fthen ${NEW} (marked: 1. say $& here) and stop`);
  assert.deepEqual([shown, ann.get(), flow.sendSwap], ["send", null, null]);
  assert.match(said[0], /took the old one's place/);
});

test("R-queue-038 words that no longer name it get the marked picture at the end", async () => {
  draft = `look at ${OLD}`;
  await tap();
  draft = "somebody rewrote this";
  await a.afterUpload(NEW);
  assert.equal(draft, `somebody rewrote this ${NEW}`);
});

test("closed without marking, the words are as they were and the next picture is a new one", async () => {
  draft = `look at ${OLD}`;
  await tap();
  a.closeAnnotator();
  assert.deepEqual([draft, shown, flow.sendSwap, flow.ret], [`look at ${OLD}`, "send", null, "session"]);
});

test("swapInDraft: null when the picture is not named", () => {
  assert.equal(swapInDraft("a\fb", OLD, NEW), null);
  assert.equal(swapInDraft(`${OLD}\f${OLD}`, OLD, NEW), `${NEW}\f${NEW}`);
});
