/**
 * The demo desks through the same call: every item a visitor is shown has a group, a line and a page.
 *
 *     node --test packages/web/src/waiting/demo.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { intentsFrame } from "../demo/host/twins.ts";
import { DEMO_SCENARIOS } from "../demo/scenarios/index.ts";
import { openOf, pageVerbs, rowVerb, waitingItems } from "./index.ts";
import { deps } from "./waitingHarness.mjs";

test("every demo desk: each item in one group, with a line and verbs", () => {
  let total = 0;
  for (const [id, sc] of Object.entries(DEMO_SCENARIOS)) {
    const now = Date.now(), m = sc.state.model;
    const scripted = (sc.script ?? []).flatMap((s) => (s.event?.msg?.t === "intent.list" ? [s.event.msg.intents] : []));
    for (const own of [m.intents ?? [], ...scripted]) {
      const { intents } = intentsFrame(m, now, own);
      const backlog = new Map((m.backlog?.items ?? []).map((b) => [b.id, b]));
      const { items, unsent, hidden } = waitingItems({ now, online: true, deps, intents, backlog, sessions: m.sessions ?? [], auto: m.backlog?.auto ?? null });
      assert.deepEqual([unsent.length, hidden], [0, 0]);
      assert.equal(new Set(items.map((i) => i.key)).size, items.length, id);
      assert.equal(items.length, intents.filter((i) => !i.groupId || i.groupId === i.id).length, `${id}: an item is lost`);
      for (const it of items) {
        assert.ok(it.line && it.line.length <= 80, `${id} ${it.id}: ${it.line}`);
        assert.ok(pageVerbs(it).length || it.kind === "sweep", `${id} ${it.id} has no verb`);
        rowVerb(it);
      }
      total += openOf(items).length;
    }
  }
  assert.ok(total > 0, "the demo shows open work");
});
