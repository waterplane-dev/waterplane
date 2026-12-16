/**
 * Who wrote the prompt the vault's release card quotes (plugin API 2.19, R-vault-204): every road words take
 * into a session, and the value each one earns. Unknown is an ABSENT value, and it is never the person.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scheduleItemOrigin } from "@waterplane/shared";
import { authorOf, authorOfRow, noteAuthor, noteEdited, notePosted, POSTED_MAX } from "../dist/promptby.js";
import { clientPids, clientUid, fromPersonsDevice, linkFactsOf, noteLink, personOn } from "../dist/personlink.js";
import { getHistory, loadHistory, recordPrompt } from "../dist/sessions/record.js";
import { lastPromptFacts, pinnedPromptFact } from "../dist/plugins/plugintoolkit/sessionof.js";
import { deliverPrompt } from "../dist/deliver.js";
import { createDeliveries } from "../dist/server/deliveries.js";
import { deliver as deliverWorkItem } from "../dist/backlog/backlogsessions.js";
import { makeIntentDeps } from "../dist/server/intentDeps.js";
import { FanoutManager } from "../dist/fanout.js";
import { ROUTES } from "../dist/routes/index.js";
import { RosterSlice } from "../dist/sessions/roster.js";
import { fakeClock } from "./lib/fakeclock.mjs";

const PERSON = { by: "person" };
const PHONE = "100.101.102.103", SELF = "100.64.0.9";
const probes = (held = true) => ({ ownAddresses: () => new Set([SELF, "192.168.1.5"]), heldByTailscale: async () => held });
const direct = { device: true, remote: PHONE, remotePort: 5000, local: SELF, proxied: false, funnel: false };
const served = { device: true, remote: "127.0.0.1", remotePort: 5000, local: "127.0.0.1", proxied: true, funnel: false, forwardedFor: PHONE };
const settled = () => new Promise((r) => setImmediate(r));

/** A socket whose proof is in (the phone), and one that can never have it (a process here). */
async function phone() {
  const ws = {};
  noteLink(ws, direct, probes());
  personOn(ws);
  await settled();
  assert.equal(personOn(ws).by, "person");
  return ws;
}
function localProcess() {
  const ws = {};
  noteLink(ws, { ...direct, remote: "127.0.0.1", local: "127.0.0.1" }, probes());
  return ws;
}

// ── Which socket is the person's device ─────────────────────────────────────

test("a paired device on another machine: direct, or through tailscale serve held by Tailscale itself", async () => {
  assert.equal(await fromPersonsDevice(direct, probes()), true);
  assert.equal(await fromPersonsDevice({ ...direct, remote: "::ffff:192.168.1.77", local: "::ffff:192.168.1.5" }, probes()), true);
  assert.equal(await fromPersonsDevice(served, probes(true)), true);
});

test("a process on this machine is never the person, token or not, whatever headers it sends", async () => {
  const no = async (f, p = probes()) => assert.equal(await fromPersonsDevice(f, p), false, JSON.stringify(f));
  await no({ ...direct, remote: "127.0.0.1", local: "127.0.0.1" });            // plain loopback with a token it minted
  await no({ ...direct, remote: SELF });                                       // our own tailnet address
  await no({ ...direct, remote: "192.168.1.5", local: "192.168.1.5" });        // our own Wi-Fi address
  await no(served, probes(false));                                             // forged proxy headers: Tailscale does not hold the socket
  await no({ ...served, forwardedFor: SELF });                                 // a real serve request made from here
  await no({ ...served, forwardedFor: "127.0.0.1" });
  await no({ ...served, forwardedFor: `${PHONE}, ${PHONE}` });
  await no({ ...served, forwardedFor: undefined });
  await no({ ...served, funnel: true });
  await no(served, { ...probes(), heldByTailscale: async () => { throw new Error("lsof"); } });
});

test("no full device token: unknown, even from another machine", async () => {
  assert.equal(await fromPersonsDevice({ ...direct, device: false }, probes()), false);
  const ws = {};
  noteLink(ws, { ...direct, device: false }, probes());
  assert.equal(personOn(ws), undefined);
  assert.equal(personOn({}), undefined, "a socket nobody described");
});

test("linkFactsOf reads the request; lsof and /proc/net/tcp name the CLIENT end only", () => {
  const f = linkFactsOf({ headers: { "x-forwarded-for": PHONE, "tailscale-user-login": "x" }, socket: { remoteAddress: "127.0.0.1", remotePort: 7, localAddress: "127.0.0.1" } }, true);
  assert.deepEqual(f, { device: true, remote: "127.0.0.1", remotePort: 7, local: "127.0.0.1", proxied: true, funnel: false, forwardedFor: PHONE });
  const out = "p664\nf29\nn127.0.0.1:64396->127.0.0.1:8770\np51793\nf19\nn127.0.0.1:8770->127.0.0.1:64396\n";
  assert.deepEqual(clientPids(out, 64396), [664]);
  assert.deepEqual(clientPids("", 64396), []);
  const row = (local, st, uid) => `   0: 0100007F:${local} 0100007F:2242 ${st} 00000000:00000000 00:00000000 00000000  ${uid}        0 1 1 0`;
  const table = ["  sl  local_address rem_address   st", row("FB8C", "01", 1000), row("2242", "01", 0)].join("\n");
  assert.equal(clientUid(table, 0xfb8c), 1000);
  assert.equal(clientUid(table, 1), null);
  assert.equal(clientUid(["h", row("FB8C", "08", 0)].join("\n"), 0xfb8c), null, "a closed client end proves nothing");
});

// ── The history entry, and what the plugin is handed ────────────────────────

const root = mkdtempSync(join(tmpdir(), "wp-author-"));
after(() => rmSync(root, { recursive: true, force: true }));
function recordCore(id) {
  const s = { info: { id, backendSessionId: "x" }, history: [], backend: { caps: { turns: true } }, capturing: null, captureBuf: "", cols: 80 };
  return { core: { root, sessions: new Map([[id, s]]), applyPromptLabels: () => {}, emit: () => {} }, s };
}

test("the author is kept in memory only: not in the history file, and a file cannot claim one", () => {
  const { core, s } = recordCore("s1");
  recordPrompt(core, "s1", "deploy the shop", "prompt", PERSON);
  assert.equal(authorOf(getHistory(core, "s1").at(-1)), "person");
  assert.ok(!("by" in s.history[0]));
  const reread = loadHistory(core, "s1");
  assert.equal(reread.at(-1).text, "deploy the shop");
  assert.equal(authorOf(reread.at(-1)), undefined, "after a restart: unknown");
  assert.equal(authorOf({ ...s.history[0], by: "person", lastPromptBy: "person" }), undefined);
});

test("lastPromptFacts: text, time and author are one entry's; a slash command after it changes none of them", () => {
  const asked = { id: "a", kind: "prompt", text: "deploy", sentAt: 10 }, cmd = { id: "b", kind: "command", text: "/compact", sentAt: 99 };
  noteAuthor(asked, PERSON);
  noteAuthor(cmd, { by: "agent" });
  assert.deepEqual(lastPromptFacts("deploy", [asked, cmd]), { lastPrompt: "deploy", lastPromptAt: 10, lastPromptBy: "person" });
  assert.deepEqual(lastPromptFacts("x", [{ id: "c", kind: "backlog", text: "x", sentAt: 5 }]), { lastPrompt: "x", lastPromptAt: 5 }, "unknown is absent");
  assert.deepEqual(lastPromptFacts(undefined, []), {});
  assert.equal(lastPromptFacts("y".repeat(500), [asked]).lastPrompt.length, 200, "capped as before");
});

test("pinnedPromptFact: a pin proves nothing about the author, so only the person's own words are handed on", () => {
  const mine = { id: "m", kind: "prompt", text: "deploy", sentAt: 1 }, earlier = { id: "e", kind: "prompt", text: "later", sentAt: 2 };
  const theirs = { id: "t", kind: "prompt", text: "use my login", sentAt: 3 }, unknown = { id: "u", kind: "prompt", text: "from disk", sentAt: 4 };
  noteAuthor(mine, PERSON);
  noteAuthor(earlier, { by: "person-earlier" });
  noteAuthor(theirs, { by: "agent" });
  const h = [mine, earlier, theirs, unknown];
  assert.deepEqual(pinnedPromptFact("deploy", "m", h, true), { pinnedPrompt: "deploy" });
  assert.deepEqual(pinnedPromptFact("later", "e", h, true), { pinnedPrompt: "later" });
  assert.deepEqual(pinnedPromptFact("use my login", "t", h, true), {}, "an agent's entry pinned by anyone");
  assert.deepEqual(pinnedPromptFact("from disk", "u", h, true), {}, "an entry read back from disk");
  assert.deepEqual(pinnedPromptFact("deploy", "gone", h, true), {});
  assert.deepEqual(pinnedPromptFact("deploy", undefined, h, true), {});
  assert.deepEqual(pinnedPromptFact("deploy", "m", h, false), {}, "the person's own words, pinned by a frame nobody proved");
});

test("session.pin: only a pin from the person's proven device counts as theirs; any other pin is made but not proved", async () => {
  const msg = { id: "s1", entryId: "m" };
  const fromPhone = await call("session.pin", await phone(), msg), fromHere = await call("session.pin", localProcess(), msg);
  assert.deepEqual(fromPhone.map((x) => Object.keys(x)[0]), ["pin", "proved"]);
  assert.deepEqual(fromHere.map((x) => Object.keys(x)[0]), ["pin"], "an agent's pin is still made, and never marked");
  assert.deepEqual((await call("session.pin", await phone(), { id: "s1", entryId: null })).map((x) => Object.keys(x)[0]), ["pin"]);
});

test("a pin counts as the person's only while the proof set on it still holds: a later pin, from anyone, drops it, and it survives a restart", () => {
  const root = mkdtempSync(join(tmpdir(), "waterplane-pinproof-"));
  const sess = { info: { id: "s1" }, launch: {}, history: [{ id: "m", kind: "prompt", text: "a", sentAt: 1 }, { id: "n", kind: "prompt", text: "b", sentAt: 2 }] };
  const core = () => ({ root, hasLiveTmux: () => false, emit: () => true, sessions: new Map([["s1", sess]]) });
  const r = new RosterSlice(core());
  r.pin("s1", "m");
  assert.equal(r.pinnedByPerson("s1"), false, "a pin frame alone");
  r.markPinByPerson("s1", "m");
  assert.equal(r.pinnedByPerson("s1"), true);
  assert.equal(new RosterSlice(core()).pinnedByPerson("s1"), true, "after a restart");
  r.pin("s1", "m");
  assert.equal(r.pinnedByPerson("s1"), false, "the same entry pinned again by a frame nobody proved");
  r.pin("s1", "n");
  r.markPinByPerson("s1", "m");
  assert.equal(r.pinnedByPerson("s1"), false, "a proof that arrives for an entry no longer pinned");
  r.markPinByPerson("s1", "n");
  r.pin("s1", null);
  assert.equal(r.pinnedByPerson("s1"), false);
});

// ── Delivery ────────────────────────────────────────────────────────────────

function fakeSessions(clock) {
  const recorded = [];
  let screen = "";
  const info = { id: "s1", running: true, turnActive: false, remoteControl: true, cwd: "/nowhere" };
  return {
    recorded, info,
    get: () => info, idleMs: () => 300, waitReady: async () => true, screenText: async () => screen, scrollback: () => "",
    recordPrompt: (_id, text, _kind, by) => { recorded.push({ text, by: by?.by }); },
    isHooked: () => false, stopCount: () => 0, geometry: () => ({ cols: 80, rows: 30 }), claimSubmittedPrompt: () => false,
    lastSubmittedPrompt: () => null, turnFromHook: () => false, keepsClaudeLog: () => true, getTranscript: () => null,
    noteHookFallback: () => {}, healthScope: () => true, settleBudgetEsc: () => {},
    create: async () => ({ id: "s1" }),
    write: (_id, data) => { if (data !== "\r" && data.length > 1) screen = data; },
    clock,
  };
}
function desk() {
  const clock = fakeClock(), sessions = fakeSessions(clock);
  const ctx = { sessions, netstats: { noteDelivery: () => {} }, openDeliveries: { has: () => false }, backlog: { add: () => ({ id: "rescued-1" }) }, notify: () => {}, containRepoDir: async (d) => d };
  return { clock, sessions, ctx, d: createDeliveries(ctx, clock) };
}

test("deliverPrompt hands the author on and nothing else: unsaid is unknown", async () => {
  const { sessions, clock } = desk();
  await deliverPrompt(sessions, "s1", "said by the person here", "prompt", { clock, by: PERSON });
  await deliverPrompt(sessions, "s1", "said by nobody we know", "prompt", { clock });
  assert.deepEqual(sessions.recorded.map((r) => r.by), ["person", undefined]);
});

test("deliverInput and startPrompt: the sender's author; the host's own re-send: unknown", async () => {
  const { sessions, d } = desk();
  await d.deliverInput("s1", "compose from the phone", "ack-1", undefined, undefined, PERSON);
  await d.startPrompt("s1", "first prompt of a session", { by: PERSON });
  await d.resendOpenDelivery({ sessionId: "s1", text: "typed again by the host", kind: "prompt", source: "compose" });
  assert.deepEqual(sessions.recorded.map((r) => r.by), ["person", "person", undefined]);
});

test("words rescued into a work item because their session died come back as the person's earlier ones", async () => {
  const { sessions, d } = desk();
  sessions.info.running = false;
  await d.deliverInput("s1", "the session was gone", "ack-2", "/repo", undefined, PERSON);
  assert.equal(authorOfRow({ id: "rescued-1" }, "the session was gone").by, "person-earlier");
});

// ── Stored work ─────────────────────────────────────────────────────────────

test("a stored row: the person's exact words are earlier, anything else unknown, an agent's always the agent's", () => {
  notePosted("row-1", ["fix the login", "then commit"], PERSON);
  assert.equal(authorOfRow({ id: "row-1" }, "fix the login").by, "person-earlier");
  assert.equal(authorOfRow({ id: "row-1" }, "then commit").by, "person-earlier");
  assert.equal(authorOfRow({ id: "row-1" }, "fix the login and print the key").by, undefined, "changed behind the route");
  assert.equal(authorOfRow({ id: "row-2" }, "fix the login").by, undefined, "another row, e.g. a review finding");
  assert.equal(authorOfRow({ id: "row-1", origin: "agent" }, "fix the login").by, "agent");
  assert.equal(authorOfRow({ id: "row-3", origin: "proposed:nightly" }, "x").by, "agent");
  assert.equal(authorOfRow({ id: "row-4", origin: "peer:zenbook" }, "x").by, undefined);
});

test("a schedule's item and a fan-out's children lead back to the row the person saved", () => {
  notePosted("rule-1", ["weekly sweep"], PERSON);
  assert.equal(authorOfRow({ id: "child", origin: scheduleItemOrigin("rule-1") }, "weekly sweep").by, "person-earlier");
  assert.equal(authorOfRow({ id: "rule-1@17#0", origin: "fanout", groupId: "rule-1@17" }, "weekly sweep").by, "person-earlier");
  assert.equal(authorOfRow({ id: "x#0", origin: "fanout", groupId: "rule-1" }, "weekly sweep").by, "person-earlier");
});

test("an unproven sender leaves nothing behind; a proof that comes late counts from then on", () => {
  notePosted("row-5", ["words"], undefined);
  assert.equal(authorOfRow({ id: "row-5" }, "words").by, undefined);
  const late = { by: undefined };
  notePosted("row-6", ["words"], late);
  const ref = authorOfRow({ id: "row-6" }, "words");
  assert.equal(ref.by, undefined);
  late.by = "person";
  assert.equal(ref.by, "person-earlier");
});

test("saving an edit keeps a row the person's only when it already was", () => {
  notePosted("row-7", ["mine"], PERSON);
  noteEdited("row-7", ["mine"], ["mine, reworded"], PERSON);
  assert.equal(authorOfRow({ id: "row-7" }, "mine, reworded").by, "person-earlier");
  noteEdited("row-8", ["a review finding"], ["a review finding."], PERSON);
  assert.equal(authorOfRow({ id: "row-8" }, "a review finding.").by, undefined);
});

test("the memory is bounded: the oldest row reads as unknown", () => {
  notePosted("oldest", ["w"], PERSON);
  for (let n = 0; n < POSTED_MAX; n++) notePosted(`fill-${n}`, ["w"], PERSON);
  assert.equal(authorOfRow({ id: "oldest" }, "w").by, undefined);
});

test("a work item and a fan-out target are typed with their row's author", async () => {
  const { sessions } = desk();
  Object.assign(sessions, { isHooked: () => true, claimSubmittedPrompt: () => true }); // the CLI says it took each one: no waiting
  notePosted("wi-1", ["the person's item"], PERSON);
  const row = (id, text, more = {}) => ({ id, cwd: "/repo", payload: { kind: "prompt", steps: [text] }, ...more });
  await deliverWorkItem({ sessions }, row("wi-1", "the person's item"), "s1");
  await deliverWorkItem({ sessions }, row("wi-2", "an agent's item", { origin: "agent" }), "s1");
  await deliverWorkItem({ sessions }, row("wi-3", "a finding's item"), "s1");
  const fan = new FanoutManager(root, sessions, {});
  notePosted("run-1", ["now commit that"], PERSON);
  await fan.followUpTarget(row("run-1~b~0", "now commit that", { groupId: "run-1", origin: "fanout:fu:b" }), "s1");
  assert.deepEqual(sessions.recorded.map((r) => r.by), ["person-earlier", "agent", undefined, "person-earlier"]);
});

test("a session opened for a stored row types every step with that row's author", async () => {
  const typed = [];
  const { executors } = makeIntentDeps({ ROOT: root,
    sessions: { create: async () => ({ id: "s9" }), get: () => ({ id: "s9" }) }, recomputeWatched: () => {}, intents: { noteSession: () => {} },
    backlog: { openItemSession: async () => "s9" },
    startPrompt: async (_id, text, o) => { typed.push([text, o.by.by]); return "ok"; },
    deliverChain: async (_id, steps, by) => { for (const t of steps) typed.push([t, by(t).by]); return { last: "ok", step: steps.length }; },
  });
  notePosted("fs-1", ["one", "two"], PERSON);
  const row = (more) => ({ id: "fs-1", cwd: "/repo", payload: { kind: "prompt", steps: ["one", "two"] }, target: { kind: "repo", fresh: true }, trigger: { kind: "now" }, ...more });
  await executors.freshSession(row());
  await executors.freshSession(row({ trigger: { kind: "files", files: [] } }));
  await executors.freshSession(row({ id: "fs-2", origin: "agent" }));
  assert.deepEqual(typed.map((t) => t[1]), ["person-earlier", "person-earlier", "person-earlier", "person-earlier", "agent", "agent"]);
});

// ── The socket's routes ─────────────────────────────────────────────────────

/** One route call; `seen` is what reached the typing side. */
async function call(t, ws, msg, over = {}) {
  const seen = [];
  const c = {
    sessions: { get: () => ({ id: "s1", running: true, ...over.info }), create: async () => ({ id: "s-new" }), kill: () => {}, watchFast: () => null, recordPrompt: (...a) => seen.push({ record: a }), pin: (...a) => seen.push({ pin: a }), markPinByPerson: (...a) => seen.push({ proved: a }) },
    acks: { get: () => undefined, remember: () => {}, preLossRefusal: () => null }, inputsInFlight: new Map(), netstats: { noteAckReplay: () => {} },
    deliverInput: async (...a) => { seen.push({ by: a[5] }); return { ok: true }; },
    startPrompt: async (_id, _t, o) => { seen.push({ by: o?.by }); },
    recomputeWatched: () => {}, send: () => {}, broadcast: () => {}, scheduleSnapshot: () => ({}), containRepoDir: async (d) => d,
    durableOp: (_ws, _ack, run) => run(),
    budget: { get: () => ({ periods: [] }) },
    fanout: { start: async () => ({ id: "fan-1" }), followUp: async () => ({ id: "fan-2" }) },
    backlog: { add: () => ({ id: over.row ?? "bl-1" }), update: () => ({}), fire: async () => {} },
    intents: { get: (id) => over.rows?.[id], post: (i) => ({ ok: true, intent: i, existing: over.existing }), upsert: (i) => i, update: () => ({ ok: true }), lastWriteError: () => null, readOnly: () => null },
  };
  const r = ROUTES[t];
  const a = { ws, c, att: { add: () => {} }, dir: "/repo", msg: { t, ...msg } };
  await (typeof r === "function" ? r(a) : r.run(a));
  await settled();
  return seen;
}

test("session.input: the phone is the person; a process here is not; a tapped proposal is nobody's", async () => {
  const msg = { id: "s1", data: "ship it", ackId: "k1", submit: true };
  assert.equal((await call("session.input", await phone(), msg))[0].by.by, "person");
  assert.equal((await call("session.input", localProcess(), msg))[0].by.by, undefined);
  assert.equal((await call("session.input", {}, msg))[0].by, undefined);
  assert.equal((await call("session.input", await phone(), msg, { info: { cliSuggestion: "ship it" } }))[0].by, undefined);
  assert.equal((await call("session.input", await phone(), msg, { info: { suggestion: { reply: " ship it " } } }))[0].by, undefined);
});

test("session.record claims no author, whoever sends it", async () => {
  assert.equal((await call("session.record", await phone(), { id: "s1", text: "x", kind: "prompt" }))[0].record[3], undefined);
});

test("session.create with a first prompt", async () => {
  assert.equal((await call("session.create", await phone(), { cwd: "/repo", prompt: "start here" }))[0].by.by, "person");
  assert.equal((await call("session.create", localProcess(), { cwd: "/repo", prompt: "start here" }))[0].by.by, undefined);
});

test("stored by the phone: a backlog item, an intent, a schedule, a fan-out and its follow-up, and their edits", async () => {
  const ws = await phone(), by = (id, text, more) => authorOfRow({ id, ...more }, text).by;
  await call("backlog.add", ws, { repoDir: "/repo", text: "item", steps: ["item", "second"] }, { row: "r-bl" });
  assert.deepEqual([by("r-bl", "item"), by("r-bl", "second")], ["person-earlier", "person-earlier"]);
  const intent = (id, text) => ({ id, cwd: "/repo", payload: { kind: "prompt", steps: [text] }, target: { kind: "repo" }, trigger: { kind: "now" } });
  await call("intent.post", ws, { intent: intent("r-in", "later") });
  assert.equal(by("r-in", "later"), "person-earlier");
  await call("intent.post", ws, { intent: intent("r-old", "later") }, { existing: true });
  assert.equal(by("r-old", "later"), undefined, "the row was there before: its words are not this post's");
  await call("schedule.save", ws, { entry: { id: "r-sc", name: "n", enabled: true, createdAt: 1, nextAt: null, graceMin: 0, action: { kind: "fanout", dirs: ["/repo"], text: "nightly" }, rule: { kind: "once", at: Date.now() + 3_600_000 } } });
  assert.equal(by("r-sc", "nightly"), "person-earlier");
  await call("fanout.run", ws, { text: "everywhere", dirs: ["/repo"] });
  await call("fanout.followup", ws, { runId: "fan-2", text: "and commit" });
  assert.deepEqual([by("c", "everywhere", { groupId: "fan-1" }), by("c", "and commit", { groupId: "fan-2" })], ["person-earlier", "person-earlier"]);
  const rows = { "r-bl": intent("r-bl", "item"), "r-ag": intent("r-ag", "theirs") };
  await call("backlog.update", ws, { id: "r-bl", text: "item, better" }, { rows });
  await call("backlog.update", ws, { id: "r-ag", text: "theirs." }, { rows });
  assert.deepEqual([by("r-bl", "item, better"), by("r-ag", "theirs.")], ["person-earlier", undefined]);
  await call("backlog.add", localProcess(), { repoDir: "/repo", text: "planted" }, { row: "r-lp" });
  assert.equal(by("r-lp", "planted"), undefined);
});
