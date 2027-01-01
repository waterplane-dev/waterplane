/**
 * The annotator's way back into the start page's box: no repo is known there, so a marked picture is HELD, never
 * uploaded. Runs the real actions with a box that records.
 *
 *     node --test packages/web/src/features/images/startReturn.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

const none = () => {};
globalThis.window ??= Object.assign(globalThis, { addEventListener: none, removeEventListener: none });
globalThis.document ??= { addEventListener: none, removeEventListener: none, visibilityState: "visible",
  documentElement: { setAttribute: none, removeAttribute: none, dataset: {}, style: { setProperty: none, removeProperty: none } } };
globalThis.localStorage ??= { getItem: () => null, setItem: none, removeItem: none, key: () => null, length: 0 };

const a = await import("./actions.ts");
const { ann, bindStartSink, collage, flow } = await import("./store.ts");
const { bindCore } = await import("../../core/api.ts");

const held = [], words = [], opened = [], uploaded = [], went = [];
let readable = true;
bindStartSink({ hold: async (f, replaces) => { held.push({ name: f.name, note: f.note, replaces }); return readable; }, go: (mode) => () => went.push(mode), text: (b, replaces) => words.push({ b, replaces }) });
bindCore({
  nav: { open: (o) => opened.push(o), close: () => opened.push(null), setOverlay: (o) => opened.push(o), sendSeeded: () => false, overlay: "image" },
  say: { toast: none },
  queue: { uploads: new Proxy({}, { get: (_, k) => () => { if (k !== "current") uploaded.push(k); return null; } }) },
  compose: { appendSheetDraft: () => uploaded.push("sheet"), insert: () => uploaded.push("compose") },
  files: { queueRawUpload: async () => { uploaded.push("raw"); } },
  world: { activeId: null },
});
const png = (name) => new File(["x"], name, { type: "image/png" });

beforeEach(() => { for (const l of [held, words, opened, uploaded, went]) l.length = 0; readable = true; ann.set(null); collage.set(null); });

test("R-tabs-026 a picture for the start page is marked first and then held, not uploaded", () => {
  a.filesForStart([png("a.png")]);
  assert.equal(ann.get()?.source.name, "a.png");
  assert.equal(flow.ret, "start");
  a.dispatchImage({ blob: new Blob(["m"]), name: "a.png", note: "1. red box" }, "none");
  assert.deepEqual(held, [{ name: "a.png", note: "1. red box", replaces: undefined }]);
  assert.equal(ann.get(), null, "the annotator closed");
  assert.equal(flow.ret, "session", "the next picture of a session goes to that session again");
  assert.deepEqual(uploaded, []);
});

test("a file that is no picture is held as it is, beside the picture that is marked", () => {
  a.filesForStart([new File(["%PDF"], "plan.pdf", { type: "application/pdf" }), png("a.png")]);
  assert.deepEqual(held.map((h) => h.name), ["plan.pdf"]);
  assert.equal(ann.get()?.source.name, "a.png");
});

test("several pictures: the collage question first, then one after the other", () => {
  const files = [png("a.png"), png("b.png")];
  a.filesForStart(files);
  assert.equal(ann.get(), null);
  assert.equal(collage.get()?.files.length, 2);
  collage.get().separate(files);
  a.dispatchImage({ blob: new Blob(["m"]), name: "a.png" }, "none");
  assert.equal(ann.get()?.source.name, "b.png");
  a.dispatchImage({ blob: new Blob(["m"]), name: "b.png" }, "none");
  assert.deepEqual(held.map((h) => h.name), ["a.png", "b.png"]);
  assert.deepEqual(uploaded, []);
});

test("Add all: this one marked, the rest as they are, all of them held in order", () => {
  const files = [png("a.png"), png("b.png"), png("c.png")];
  a.filesForStart(files);
  collage.get().separate(files);
  a.sendAllBatch({ blob: new Blob(["m"]), name: "a.png", note: "n" }, "none");
  assert.deepEqual(held.map((h) => h.name), ["a.png", "b.png", "c.png"]);
  assert.equal(ann.get(), null);
  assert.deepEqual(uploaded, []);
});

test("a held picture marked again takes its own place, and its words can come instead of it", async () => {
  a.markHeld("start:7", png("a.png"), "1. red box");
  assert.equal(ann.get()?.facts, "1. red box");
  a.dispatchImage({ blob: new Blob(["m"]), name: "a.png", note: "2" }, "none");
  assert.equal(held[0]?.replaces, "start:7");
  a.markHeld("start:7", png("a.png"));
  a.afterText("read off the picture");
  assert.equal(words[0]?.replaces, "start:7");
  assert.match(words[0]?.b ?? "", /read off the picture/);
  a.filesForStart([png("z.png")]);
  a.dispatchImage({ blob: new Blob(["m"]), name: "z.png" }, "none");
  assert.equal(held.at(-1)?.replaces, undefined, "the next picture is a new one");
});

const settled = () => new Promise((r) => setTimeout(r, 0));
test("R-tabs-028 Add & start: the box goes on once the picture is in it, and only when that was tapped", async () => {
  for (const [mode, says] of [["none", []], ["run", ["run"]], ["queue", ["free"]]]) {
    went.length = 0;
    a.filesForStart([png("a.png")]);
    a.dispatchImage({ blob: new Blob(["m"]), name: "a.png" }, mode);
    assert.deepEqual(went, [], "went before the picture was in the box");
    await settled();
    assert.deepEqual(went, says);
  }
});
test("R-tabs-028 a picture that could not be read keeps the start from going", async () => {
  readable = false;
  const files = [png("a.png"), png("b.png")];
  a.filesForStart(files);
  collage.get().separate(files);
  a.sendAllBatch({ blob: new Blob(["m"]), name: "a.png" }, "run");
  await settled();
  assert.equal(held.length, 2);
  assert.deepEqual(went, []);
});
test("R-tabs-028 an earlier picture of the batch that could not be read keeps the last one's start back too", async () => {
  const files = [png("a.png"), png("b.png")];
  a.filesForStart(files);
  collage.get().separate(files);
  readable = false;
  a.dispatchImage({ blob: new Blob(["m"]), name: "a.png" }, "none");
  readable = true;
  a.sendAllBatch({ blob: new Blob(["m"]), name: "b.png" }, "run");
  await settled();
  assert.deepEqual(went, []);
});
