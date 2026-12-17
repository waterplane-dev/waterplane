/**
 * **The agent's loopback route, without a daemon** (`agentintents.ts`).
 *
 * The e2e (`scripts/e2e-agentintent.mjs`) boots a host on 127.0.0.1 and so can
 * never arrive from anywhere else; the caller gate's non-loopback half is only
 * reachable here. The draft builder is pure, so every refusal is pinned as a
 * sentence, and the one shared post path (`postClientDraft`) is driven with a
 * fake store to pin what it strips.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { addClientBacklogItem, agentBacklogFrom, agentCallerRefusal, agentDraftFrom, agentOrderIds, agentQueue, agentWhenOf, handleAgentIntents, postClientDraft, proposalNotice } from "../dist/agentintents.js";
import { isPendingProposal, pendingProposals, proposerName, proposedWords } from "@waterplane/shared";

test("only a non-browser, unproxied process on loopback is an agent", () => {
  assert.equal(agentCallerRefusal("127.0.0.1", {}), null);
  assert.equal(agentCallerRefusal("::1", {}), null);
  assert.equal(agentCallerRefusal("::ffff:127.0.0.1", {}), null);
  assert.match(agentCallerRefusal("100.101.102.103", {}), /local only/, "a Tailscale peer");
  assert.match(agentCallerRefusal("192.168.1.20", {}), /local only/, "a LAN peer");
  assert.match(agentCallerRefusal(undefined, {}), /local only/);
  assert.match(agentCallerRefusal("127.0.0.1", { "x-forwarded-for": "100.1.2.3" }), /proxied/);
  assert.match(agentCallerRefusal("127.0.0.1", { "tailscale-user-login": "me@x" }), /proxied/);
  assert.match(agentCallerRefusal("127.0.0.1", { origin: "http://127.0.0.1:8770" }), /browser/);
  assert.match(agentCallerRefusal("127.0.0.1", { "sec-fetch-site": "same-origin" }), /browser/);
});

const NOW = Date.UTC(2026, 8, 30, 12);
const facts = (over = {}) => ({
  now: NOW, cwd: "/root/proj",
  sessionCwd: (id) => (id === "s1" ? "/root/proj" : id === "s2" ? "/root/other" : null),
  intent: (id) => (id === "prev" ? { id, label: "the migration", payload: { kind: "prompt", steps: ["migrate the db"] } } : undefined),
  ...over,
});

test("a body becomes the phone's own draft shape, keyed by the caller", () => {
  const r = agentDraftFrom({ key: "k1", prompt: "do it", when: { kind: "at", at: NOW + 3600e3 } }, facts());
  assert.ok("draft" in r);
  const d = r.draft;
  assert.equal(d.id, "agent-k1");
  assert.deepEqual(d.payload, { kind: "prompt", steps: ["do it"] });
  assert.deepEqual(d.target, { kind: "repo" });
  assert.equal(d.serial, true);
  assert.equal(d.auto, true);
  assert.equal(d.pinned, undefined, "a repo row is held by the person's auto-fire switch");
  assert.equal(d.trigger.kind, "at");
  assert.equal(d.trigger.rule.kind, "once");
  assert.equal(d.origin, undefined, "the MARK is postClientDraft's to write, not the builder's");

  const s = agentDraftFrom({ key: "k2", prompt: "x", session: "s1" }, facts({ cwd: null }));
  assert.deepEqual(s.draft.target, { kind: "session", sessionId: "s1" });
  assert.equal(s.draft.pinned, true);
  assert.equal(s.draft.cwd, "/root/proj");

  const w = agentDraftFrom({ key: "k3", prompt: "x", when: { kind: "window", window: "weekly", leadMin: 180 } }, facts());
  assert.equal(w.draft.trigger.rule.kind, "window");
  assert.equal(w.draft.trigger.rule.offsetMin, -180);
  assert.equal(w.draft.trigger.rule.oneShot, true);

  const cp = { id: "month", kind: "calendar", unit: "usd", cycle: "month", anchorDay: 1, tz: "UTC" };
  const m = agentDraftFrom({ key: "k3b", prompt: "x", when: { kind: "window", window: "month", leadMin: 60 } }, facts({ periods: () => [cp] }));
  assert.equal(m.draft.trigger.rule.periodId, "month", "a configured period id is accepted");
  assert.match(agentDraftFrom({ key: "k3c", prompt: "x", when: { kind: "window", window: "month" } }, facts()).refused, /no budget period/);
  assert.match(agentDraftFrom({ key: "k3d", prompt: "x", when: { kind: "window", window: "rolling30d" } }, facts({ periods: () => [{ id: "rolling30d", kind: "rolling", unit: "usd", lenMs: 1, scraped: false }] })).refused, /no reset time/);

  const a = agentDraftFrom({ key: "k4", steps: ["one", "two"], when: { kind: "after", id: "prev", onlyIfOk: true } }, facts());
  assert.deepEqual(a.draft.trigger, { kind: "after", id: "prev", onlyIfOk: true, title: "the migration" });
  assert.equal(a.draft.payload.steps.length, 2);
});

test("every refusal is a sentence", () => {
  const refused = (body, f = facts()) => { const r = agentDraftFrom(body, f); assert.ok("refused" in r, JSON.stringify(r)); return r.refused; };
  assert.match(refused({ prompt: "x" }), /key/);
  assert.match(refused({ key: "bad key!", prompt: "x" }), /key/);
  assert.match(refused({ key: "k" }), /prompt/);
  assert.match(refused({ key: "k", prompt: "x" }, facts({ cwd: null })), /repo/);
  assert.match(refused({ key: "k", prompt: "x", session: "gone" }), /no live session/);
  assert.match(refused({ key: "k", prompt: "x", session: "s2" }), /different repo/);
  assert.match(refused({ key: "k", prompt: "x", when: { kind: "at", at: NOW - 1 } }), /passed/);
  assert.match(refused({ key: "k", prompt: "x", when: { kind: "window", window: "daily" } }), /window/);
  assert.match(refused({ key: "k", prompt: "x", when: { kind: "window", window: "session", oneShot: false } }), /one-offs only/);
  assert.match(refused({ key: "k", prompt: "x", when: { kind: "after", id: "nope" } }), /when\.id/);
  assert.match(refused({ key: "k", prompt: "x", when: { kind: "weekly" } }), /when\.kind/);
});

test("the one client path: contains, strips what only the host may write, and owns the agent mark", async () => {
  const posted = [];
  const deps = {
    containRepoDir: async (d) => (d === "/root/proj" ? "/root/proj" : null),
    intents: { post: (draft) => { posted.push(draft); return { ok: true, intent: { ...draft, state: "queued" } }; } },
  };
  const base = { id: "i1", cwd: "/root/proj", payload: { kind: "prompt", steps: ["x"] }, trigger: { kind: "now" } };

  const out = await postClientDraft(deps, { ...base, cwd: "/etc" });
  assert.deepEqual(out, { ok: false, reason: "cwd outside root", refusedCwd: true });
  assert.equal(posted.length, 0, "a refused cwd writes nothing");

  const build = (cwd) => ({ ...base, payload: { kind: "build", buildId: "b", name: "n", cmd: "true", cwd } });
  assert.deepEqual(await postClientDraft(deps, build("/etc")), { ok: false, reason: "cwd outside root", refusedCwd: true }, "a build payload cwd is contained too");
  assert.equal(posted.length, 0);
  const okBuild = await postClientDraft(deps, build("/root/proj"));
  assert.equal(okBuild.ok, true, "a build in a repo is accepted from a device");
  assert.equal(posted.length, 1);
  posted.length = 0;
  const viaAgent = await postClientDraft(deps, build("/root/proj"), { origin: "agent" });
  assert.deepEqual(viaAgent, { ok: false, reason: "a build is started with build.run" });
  assert.equal(posted.length, 0);

  await postClientDraft(deps, { ...base, origin: "agent", headline: "h", headlineBy: "assess", pastBudget: { until: 1 }, budgetPass: { window: "weekly" } });
  const d = posted.at(-1);
  assert.equal(d.origin, undefined, "a socket client cannot claim the agent mark");
  assert.equal(d.headlineBy, "hand");
  assert.equal(d.pastBudget, undefined);
  assert.equal(d.budgetPass, undefined);

  await postClientDraft(deps, base, { origin: "agent" });
  assert.equal(posted.at(-1).origin, "agent", "the agent route writes it");
});

test("when it fires is the send sheet's sentence", () => {
  assert.equal(agentWhenOf({ trigger: { kind: "now" } }), "now");
  assert.equal(agentWhenOf({ trigger: { kind: "after", id: "p", title: "t", onlyIfOk: true } }), "after “t”, only if it worked");
  assert.match(agentWhenOf({ trigger: { kind: "at", rule: { kind: "window", window: "weekly", edge: "before", offsetMin: -180, oneShot: true } }, nextAt: null }), /armed once the host reads the window/);
});

test("a backlog add is words on the list: no clock, no fire, and the shared add path marks it", async () => {
  const r = agentBacklogFrom({ key: "b1", steps: ["one", "two"], label: "l", resume: true }, facts());
  assert.deepEqual(r.add, { id: "agent-b1", repoDir: "/root/proj", text: "one", steps: ["one", "two"], label: "l", targetSessionId: undefined, resume: true });
  const s = agentBacklogFrom({ key: "b2", prompt: "x", session: "s1", resume: true }, facts({ cwd: null }));
  assert.equal(s.add.targetSessionId, "s1");
  assert.equal(s.add.resume, undefined, "resume means a fresh session, which a session target is not");
  assert.match(agentBacklogFrom({ key: "b3", prompt: "x", when: { kind: "now" } }, facts()).refused, /never starts by itself/);
  assert.match(agentBacklogFrom({ key: "b4", prompt: "x", fire: true }, facts()).refused, /never starts by itself/);

  const calls = [];
  const deps = {
    containRepoDir: async (d) => (d === "/root/proj" ? d : null),
    backlog: { add: (...args) => { calls.push(args); return { id: args[5]?.id ?? "x", status: "queued" }; } },
  };
  assert.deepEqual(await addClientBacklogItem(deps, { repoDir: "/etc", text: "x" }), { ok: false, refusedCwd: true });
  assert.equal(calls.length, 0);
  await addClientBacklogItem(deps, { ...r.add, origin: "agent", manual: true });
  const opts = calls.at(-1)[5];
  assert.equal(opts.id, "agent-b1");
  assert.equal(opts.origin, "agent");
  assert.equal(opts.manual, true);
  assert.equal(calls.at(-1)[4], undefined, "no autoFire — the row is never pinned past the switch");
  assert.equal(agentWhenOf({ manual: true, trigger: { kind: "idle" } }), "waits for your tap — nothing starts it by itself");
});

test("an agent may say closeWhenDone for a NEW session — a boolean or nothing; never on a live session", () => {
  const on = agentDraftFrom({ key: "c1", prompt: "x", closeWhenDone: true }, facts());
  assert.equal(on.draft.closeWhenDone, true);
  const keep = agentDraftFrom({ key: "c2", prompt: "x", closeWhenDone: false }, facts());
  assert.equal(keep.draft.closeWhenDone, false, "keep-open is kept as an answer");
  assert.equal("closeWhenDone" in agentDraftFrom({ key: "c3", prompt: "x", closeWhenDone: "yes" }, facts()).draft, false);
  assert.equal("closeWhenDone" in agentDraftFrom({ key: "c4", prompt: "x", session: "s1", closeWhenDone: true }, facts({ cwd: null })).draft, false,
    "typed into a session already there: it opens nothing, so there is nothing to close");
  assert.equal(agentBacklogFrom({ key: "c5", prompt: "x", closeWhenDone: false }, facts()).add.closeWhenDone, false);
});

test("the run order: every waiting row in tick order, and a reorder names only waiting rows", () => {
  const row = (id, over = {}) => ({ id, cwd: "/root/proj", state: "queued", createdAt: 100, payload: { kind: "prompt", steps: [`do ${id}`] }, target: { kind: "repo" }, trigger: { kind: "idle" }, ...over });
  const rows = [
    row("b", { order: 5 }),
    row("a", { order: 2, origin: "agent" }),
    row("ran", { state: "running", order: 1 }),
    row("gone", { state: "done", order: 0 }),
    row("aside", { archived: true, order: 0 }),
    row("other", { cwd: "/root/else", order: 3 }),
  ];
  const q = agentQueue(rows, "/root/proj");
  assert.deepEqual(q.map((r) => [r.seat, r.id]), [[1, "a"], [2, "b"]], "started, settled, archived and other repos have no seat");
  assert.equal(q[1].shownAs, "the person's");
  assert.deepEqual(agentQueue(rows, null).map((r) => r.id), ["a", "other", "b"], "no repo = the tick's own order across repos");

  const get = (id) => rows.find((r) => r.id === id);
  assert.deepEqual(agentOrderIds({ ids: ["b", "a"] }, get), { ids: ["b", "a"] });
  assert.match(agentOrderIds({ ids: ["b"] }, get).refused, /2-200/);
  assert.match(agentOrderIds({ ids: ["b", "b"] }, get).refused, /twice/);
  assert.match(agentOrderIds({ ids: ["b", "nope"] }, get).refused, /no such intent: nope/);
  assert.match(agentOrderIds({ ids: ["b", "ran"] }, get).refused, /ran is running/);
  assert.match(agentOrderIds({ ids: ["b", "aside"] }, get).refused, /aside is archived/);
});

test("a script's proposal: its own origin, still manual, at-most-once by key, ONE push and none on the retry", async () => {
  const rows = new Map();
  const pushes = [];
  const d = {
    containRepoDir: async (x) => (x === "/root/garmin" ? x : null),
    repoDir: async () => null,
    sessionCwd: () => null,
    intents: { get: (id) => rows.get(id), list: () => [...rows.values()], post: () => ({ ok: false }), cancel: () => false },
    backlog: {
      add: (text, repoDir, label, _t, _a, opts) => {
        const id = opts.id;
        if (!rows.has(id)) rows.set(id, { id, cwd: repoDir, state: "queued", createdAt: 1, label, origin: opts.origin, manual: opts.manual, payload: { kind: "prompt", steps: opts.steps ?? [text] }, target: { kind: "repo" }, trigger: { kind: "idle" } });
        return { id, status: "queued" };
      },
      reorder: () => {},
    },
    json: (res, data, status = 200) => { res.status = status; res.body = data; },
    readJson: async (req) => req.body,
    announceProposal: (row) => pushes.push(proposalNotice(row)),
  };
  const call = async (body) => {
    const req = { method: "POST", socket: { remoteAddress: "127.0.0.1" }, headers: {}, body };
    const res = {};
    assert.equal(await handleAgentIntents(req, res, "/api/agent/backlog", new URL("http://x/api/agent/backlog"), d), true);
    return res;
  };
  const body = { key: "crash-123", dir: "/root/garmin", prompt: "look at crash group 123", label: "crash 123", proposedBy: "crash-findings.py" };
  const first = await call(body);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.existing, false);
  const row = rows.get("agent-crash-123");
  assert.equal(row.origin, "proposed:crash-findings.py");
  assert.equal(row.manual, true, "a proposal waits for the person's tap");
  assert.equal(first.body.shownAs, "proposed by crash-findings.py — fire, schedule or delete it");
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].title, "garmin: crash-findings.py proposes work");
  assert.equal(pushes[0].body, "crash 123");
  assert.equal(pushes[0].key, "proposal:agent-crash-123");
  assert.deepEqual(pushes[0].backlog, { cwd: "/root/garmin", ids: ["agent-crash-123"] });

  const again = await call(body);
  assert.equal(again.body.existing, true, "a retry under the same key is the same row");
  assert.equal(pushes.length, 1, "no second push on the retry");

  const bad = await call({ ...body, key: "k2", proposedBy: "  !!  " });
  assert.equal(bad.status, 400);
  assert.equal(rows.has("agent-k2"), false, "a refused proposer writes nothing");

  const plain = await call({ key: "k3", dir: "/root/garmin", prompt: "x" });
  assert.equal(plain.status, 200);
  assert.equal(rows.get("agent-k3").origin, "agent", "without proposedBy the add is the agent's, unchanged");
  assert.equal(pushes.length, 1, "and sends no proposal push");
});

test("proposal names are short and safe, and only waiting rows count", () => {
  assert.equal(proposerName("crash-findings.py"), "crash-findings.py");
  assert.equal(proposerName("my script/../x"), "my-script-..-x", "a name, never a path: only the separators change");
  assert.equal(proposerName(""), null);
  assert.equal(proposerName(42), null);
  assert.ok(proposerName("x".repeat(80)).length + "proposed:".length <= 40, "origin stays within its 40-char cap");
  assert.equal(proposedWords("proposed:nightly"), "proposed by nightly — fire, schedule or delete it");
  const r = (over) => ({ origin: "proposed:s", manual: true, state: "queued", trigger: { kind: "idle" }, ...over });
  assert.equal(isPendingProposal(r({})), true);
  assert.equal(isPendingProposal(r({ state: "blocked" })), true);
  assert.equal(isPendingProposal(r({ state: "running" })), false, "fired");
  assert.equal(isPendingProposal(r({ state: "canceled" })), false, "deleted");
  assert.equal(isPendingProposal(r({ archived: true })), false);
  assert.equal(isPendingProposal(r({ trigger: { kind: "at" } })), false, "scheduled");
  assert.equal(isPendingProposal(r({ origin: "agent" })), false);
  assert.equal(isPendingProposal({ origin: "proposed:s", manual: true, status: "queued" }), true, "a BacklogItem reads the same");
  assert.equal(isPendingProposal({ origin: "proposed:s", manual: true, status: "queued", at: { nextAt: 1 } }), false);
  assert.deepEqual(pendingProposals([r({ id: 1 }), r({ id: 2, state: "done" }), r({ id: 3 })]).map((x) => x.id), [1, 3]);
});

test("R-workspaces-004: an agent's backlog item posted from a topic is filed under the WORKSPACE and carries the topic", async () => {
  const { mkdtempSync, realpathSync, mkdirSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { createWorkspace } = await import("../dist/workspacemake.js");
  const { createTopic } = await import("../dist/workspacetopic.js");
  const r = realpathSync(mkdtempSync(join(tmpdir(), "waterplane-ai-")));
  const ws = await createWorkspace(r, join(r, "WS"), { git: "none" });
  const topic = createTopic(ws.path, "trip");
  mkdirSync(join(r, "plain"));
  const added = [];
  const deps = { containRepoDir: async (d) => d, backlog: { add: (text, dir, _l, _t, _a, opts) => { added.push({ text, dir, launch: opts.launch }); return { id: "i", status: "queued" }; } } };
  await addClientBacklogItem(deps, { repoDir: topic.path, text: "later", launch: { effort: "low" } });
  await addClientBacklogItem(deps, { repoDir: ws.path, text: "root", launch: undefined });
  await addClientBacklogItem(deps, { repoDir: join(r, "plain"), text: "repo", launch: { effort: "low" } });
  assert.deepEqual(added[0], { text: "later", dir: ws.path, launch: { effort: "low", topic: "trip" } });
  assert.deepEqual(added[1], { text: "root", dir: ws.path, launch: undefined });
  assert.deepEqual(added[2], { text: "repo", dir: join(r, "plain"), launch: { effort: "low" } }, "a repo is untouched");
});
