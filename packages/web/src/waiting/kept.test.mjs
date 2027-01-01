/**
 * Promises the one list keeps from the screens it replaced.
 *
 *     node --test packages/web/src/waiting/kept.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clockText, localSlotWaitText } from "../../../shared/dist/index.js";
import { inOneRepo } from "./pace.ts";
import { rowVerb } from "./verbs.ts";
import { endNotSeen, localWhy, saidNothing } from "./whyNot.ts";
import { GARDEN, HOUR, NOW, TRAIL, at, blocked, entry, list, one, said, session, work } from "./waitingHarness.mjs";

const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("R-queue-028 words the app rescued say when, in place of added", () => {
  const i = work({ manual: true, value: "high", rescued: { why: "the session never opened", at: NOW - 2 * HOUR } });
  assert.equal(one(i).line, "rescued 2 h ago");
});

test("R-queue-029 a refused message that tries again gives the desktop's reason and the time", () => {
  const retryAt = NOW + 5 * 60_000;
  const e = (over) => said(entry({ retryAt, ...over })).line;
  assert.equal(e({ waitReason: "the shell is running" }), `the desktop said: the shell is running, trying again at ${clockText(retryAt)}`);
  assert.equal(e({}), `trying again at ${clockText(retryAt)}`);
  const nobody = /const NO_ANSWER = "([^"]+)"/.exec(src("../core/queue/sendPlan.ts"))[1];
  assert.ok(saidNothing(nobody));
  assert.equal(e({ waitReason: nobody }), `trying again at ${clockText(retryAt)}`);
});

test("R-automation-035 R-automation-036 what an agent posted says so once, whatever else its line says", () => {
  const line = (over, world) => one(work({ origin: "agent", ...over }), world).line;
  assert.equal(line({ manual: true, value: "high" }), "high value, by an agent");
  assert.equal(line({ manual: true }), "added by an agent 3 days ago");
  assert.equal(line({ trigger: { kind: "at", rule: { kind: "once", at: at(10, 17) } }, nextAt: at(10, 17) }), "today 17:00, by an agent");
  assert.equal(line({ state: "blocked", blockReason: "sessionGone" }), "its session was closed, by an agent");
});

test("R-intent-local-001 a held item names why the local model is not free", () => {
  const line = (blockDetail) => one(blocked("localModel", { blockDetail })).line;
  const host = src("../../../host/src/localslot.ts");
  for (const [part, sent, words] of [
    ["Ollama is not reachable at ", "waiting for the local model — Ollama is not reachable at http://x; trying again shortly", "Ollama cannot be reached"],
    [" is not on this desktop's Ollama", "waiting for the local model — q is not on this desktop's Ollama (run `ollama pull q`); trying again shortly", "the local model is missing"],
    ["waiting for the local model — loading ", "waiting for the local model — loading q on Ollama", "the local model is loading"],
  ]) {
    assert.ok(host.includes(part), `the desktop no longer says "${part}"`);
    assert.equal(line(sent), words);
  }
  assert.equal(line(localSlotWaitText({ max: 1, working: [{ name: "a" }] })), "another local session works");
  assert.equal(line("something new"), "when the local model is free");
  assert.equal(localWhy(undefined), null);
});

test("R-automation-079 a finished item whose end nobody saw says so", () => {
  const said79 = "settled without seeing that work finish";
  assert.ok(src("../../../host/src/intents/watch.ts").includes(said79), "the desktop's sentence changed");
  assert.ok(endNotSeen(said79));
  const done = (detail) => one(work({ state: "done", settledAt: NOW - 2 * HOUR, result: { at: NOW, ok: true, detail } })).line;
  assert.equal(done(`its turn finished; 2 h later … — ${said79}, so check`), "done 2 h ago, its end was not seen");
  assert.equal(done("its turn finished"), "done 2 h ago");
});

test("R-sessions-034 behind a session that waits for a person: said, with the button that opens it", () => {
  const held = () => blocked("serial", { blockSessionId: "deploy-1" });
  for (const [over, line, label] of [
    [{ awaitingInput: true }, "‘deploy’ waits for your answer first", "answer"],
    [{ signedOut: true }, "‘deploy’ waits for your sign-in first", "sign in"],
  ]) {
    const it = one(held(), { sessions: [session(over)] });
    assert.deepEqual([it.group, it.line, rowVerb(it)?.id, rowVerb(it)?.label], ["self", line, "holder", label]);
    assert.equal(it.facts.holder.sessionId, "deploy-1");
  }
  assert.equal(rowVerb(one(held(), { sessions: [session()] })), null);
});

test("R-connection-024 R-connection-025 a lost connection: all tries used has a button, a running retry has none", () => {
  const running = (netRetry) => one(work({ state: "running", sessionId: "deploy-1", startedAt: NOW - HOUR }), { sessions: [session({ netRetry })] });
  const out = running({ state: "gaveup", attempt: 8, max: 8 });
  assert.equal(out.line, "connection lost, all tries used");
  assert.deepEqual([rowVerb(out).id, rowVerb(out).label], ["retryNet", "try again now"]);
  const trying = running({ state: "waiting", attempt: 2, max: 8, nextAt: NOW + 40_000 });
  assert.equal(trying.line, "connection lost, trying again");
  assert.equal(rowVerb(trying), null);
  assert.ok(list({}).items.length === 0);
});

test("R-automation-076 in the list of one repo the usage pace item says what it does there", () => {
  const pace = { available: true, pickedThisWeek: true, prefs: { repos: [GARDEN, TRAIL], recurring: true }, running: [{ repoDir: GARDEN, posted: 2, live: "s1" }] };
  const { items } = list({ pace });
  assert.deepEqual(items[0].repos, [GARDEN, TRAIL]);
  assert.equal(inOneRepo(items, GARDEN, NOW)[0].line, "at work here, 2 items added here");
  assert.equal(inOneRepo(items, TRAIL, NOW)[0].line, "picked here, every week");
  assert.equal(inOneRepo(items, null, NOW)[0].line, "at work in 1 repo");
});
