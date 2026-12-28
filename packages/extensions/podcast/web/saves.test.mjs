import assert from "node:assert/strict";
import test from "node:test";
import { createSaves } from "./saves.ts";

const turn = () => new Promise((r) => setTimeout(r));
function rig() {
  const sent = [], shown = [], answers = [];
  let kept = { on: false, at: "07:00" };
  const save = createSaves({ now: () => kept, show: (d) => shown.push(d), send: (d) => { sent.push(d); return new Promise((yes, no) => answers.push({ yes: () => { kept = d; yes(); }, no })); } });
  return { sent, shown, answers, save };
}

test("the time and then the switch: both arrive, one after the other, and the second keeps the first", async () => {
  const r = rig();
  void r.save({ at: "06:30" });
  void r.save({ on: true });
  assert.deepEqual(r.shown.at(-1), { on: true, at: "06:30" }, "the tick is seen at once");
  await turn();
  assert.deepEqual(r.sent, [{ on: false, at: "06:30" }], "the second waits for the first's answer");
  r.answers[0].yes();
  await turn();
  assert.deepEqual(r.sent[1], { on: true, at: "06:30" });
  assert.deepEqual(r.shown.at(-1), { on: true, at: "06:30" }, "not back to what stood before while the second is on its way");
  r.answers[1].yes();
  await turn();
  assert.equal(r.shown.at(-1), null);
});

test("a save that failed does not hold up the next one", async () => {
  const r = rig();
  void r.save({ at: "06:30" });
  void r.save({ on: true });
  await turn();
  r.answers[0].no(new Error("gone"));
  await turn();
  assert.deepEqual(r.sent[1], { on: true, at: "06:30" });
  r.answers[1].yes();
  await turn();
  assert.equal(r.shown.at(-1), null);
});
