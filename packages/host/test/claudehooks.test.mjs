/**
 * The claude hook pipe, end to end at the turn level: a RECORDED hook stream
 * handed to `turn.ts`'s `onHookEvent` (the `/api/hook` sink), over the real
 * `claudeBackend` descriptor, the real side channel slice, and the real turn and
 * box functions — a fake `SessionCore` whose unrelated members are no-ops.
 *
 * Written BEFORE claude moved onto the `sources` seam
 * (docs/analysis/backends-design.md §10) and unchanged by that move: it pins
 * what the hooks DO, not which file does it.
 *
 * Pinned: the first hook makes the pipe live (once, one `hook.pipe` good);
 * `SessionStart` adopts the id and sits at the prompt; `UserPromptSubmit`
 * starts a turn and records its words for `claimSubmittedPrompt` (claimed
 * once); a `Stop` is HELD against the working line and a duplicate ends the
 * turn ONCE; a `Stop` refused by a hook (working line keeps painting) keeps the
 * turn; `/compact` (no hook at all) is published off the screen and retired
 * quietly; a `Stop` arriving after such a screen-detected idle still ends a
 * turn; a hook for a session nobody has is a no-op.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";

// Module consts read at load: a short Stop hold so the test runs in ms.
process.env.WATERPLANE_STOP_VERIFY_MS = "30";

const turn = await import("../dist/sessions/turn.js");
const boxread = await import("../dist/sessions/boxread.js");
const { ChannelSlice } = await import("../dist/sessions/sidechannel.js");
const { claudeBackend } = await import("../dist/backends/claude.js");

const WINDOW = 30;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Past one hold window, with room for a timer that fires late. */
const pastWindow = () => wait(WINDOW * 3);
const WORKING = "✻ Crafting… (9m 35s · esc to interrupt)";
const COMPACT = "✻ Compacting conversation… (35s)";

function harness({ backend = claudeBackend, cwd = tmpdir(), claudeSessionId } = {}) {
  const events = []; const notes = []; const adopted = []; const rereads = []; const applied = []; const watchStops = [];
  const sessions = new Map();
  const base = {
    sessions,
    emit: (ev, ...args) => { events.push([ev, ...args]); return true; },
    noteFor: (s, sig, outcome) => { notes.push([sig, outcome]); },
    adoptClaudeId: (s, id, o) => { if (id && id !== s.info.claudeSessionId && (!s.info.claudeSessionId || o?.replace)) { adopted.push(id); s.info.claudeSessionId = id; } },
    stopClaudeIdWatch: () => { watchStops.push(1); },
    refreshModel: (s, path) => { rereads.push(path); },
    applyPrompt: (s, p) => { applied.push(p); s.info.prompt = p; },
    armTurnWatch: (s, seqAt) => turn.armTurnWatch(core, s, seqAt),
    armPromptCheck: () => {},
    // Both shapes: the switch (before the move) calls none of these; the seam calls them.
    sourceTurn: (s, e, f) => turn.sourceTurn(core, s, e, f),
    sourceIdentified: (s, id) => turn.sourceIdentified?.(core, s, id),
  };
  const core = new Proxy(base, { get: (t, k) => (k in t ? t[k] : () => undefined) });
  let grid = "";
  const s = {
    info: { id: "w1", cwd, running: true, title: "demo", ...(claudeSessionId ? { claudeSessionId } : {}) },
    backend,
    scrollback: "", seq: 0, spawnedAt: Date.now() - 60_000,
    screenLog: { gridText: () => grid },
    stopPending: false, stopVerifyTimer: null, turnActive: false, turnFromScreen: false,
    hooksActive: false, turnHookSeen: false, stopCount: 0, idleNotified: false, askDismissed: null,
    agentTimer: null, submits: [],
    // A prompt check already pending, so `scheduleChecks` never runs the real reader here.
    promptTimer: setTimeout(() => {}, 0), promptDueAt: 0, lastPromptCheckAt: Date.now(),
    idleTimer: null,
  };
  sessions.set(s.info.id, s);
  const slice = new ChannelSlice(core);
  slice.attach(s); // a no-op for a backend without `sources`; the hook pipe's channel with them
  const hook = (ev, extra = {}) => turn.onHookEvent(core, { hook_event_name: ev, cwd, ...extra });
  /** The CLI printed something: `n` fresh bytes, and the grid now reads `text`. */
  const paint = (text, n = 200) => { grid = text; s.seq += n; s.scrollback += text; };
  /** A CLI that keeps repainting `text`, as a working one does; returns the stop. */
  const keepPainting = (text) => { paint(text); const t = setInterval(() => paint(text, 50), 8); return () => clearInterval(t); };
  const ended = () => events.filter((e) => e[0] === "turnEnded").length;
  const stop = () => { s.info.running = false; slice.detach(s); turn.clearStopVerify(s); if (s.idleTimer) clearTimeout(s.idleTimer); if (s.recheckTimer) clearTimeout(s.recheckTimer); };
  return { core, s, events, notes, adopted, rereads, applied, watchStops, hook, paint, keepPainting, ended, stop, slice };
}

test("a recorded hook stream: start, prompt, held Stop, duplicate Stop — one turn, ended once", async () => {
  const h = harness();
  try {
    assert.equal(h.s.info.sideChannel, undefined, "claude publishes no side channel, before or after its hooks");
    assert.equal(h.s.info.hooked, undefined, "no pipe until a hook arrives");

    h.hook("SessionStart", { session_id: "c1", transcript_path: "/p/c1.jsonl", source: "startup" });
    assert.equal(h.s.hooksActive, true);
    assert.equal(h.s.info.hooked, true, "the first hook makes the pipe live");
    assert.equal(h.s.turnHookSeen, true);
    assert.deepEqual(h.notes, [["hook.pipe", "good"]], "one health observation, from the pipe GOING LIVE");
    assert.deepEqual(h.adopted, ["c1"], "SessionStart hands the session its conversation id");
    assert.equal(h.watchStops.length, 1, "…and retires the project-dir polling");
    assert.deepEqual(h.rereads, ["/p/c1.jsonl"], "the model is re-read off the log the CLI named");
    assert.equal(h.s.turnActive, false, "a booted session sits at its prompt");
    assert.equal(h.s.info.sideChannel, undefined);
    assert.ok(h.events.some((e) => e[0] === "updated"), "the pipe going live is broadcast");

    h.s.info.prompt = { kind: "tool", question: "q", options: [{ index: 1, label: "Yes" }] };
    const since = Date.now() - 1;
    h.hook("UserPromptSubmit", { session_id: "c1", prompt: "fix the bug" });
    assert.equal(h.s.turnActive, true, "a submitted prompt starts a turn");
    assert.equal(h.s.info.turnActive, true);
    assert.deepEqual(h.applied.at(-1), null, "a submitted prompt is proof no dialog is up");
    assert.equal(turn.claimSubmittedPrompt(h.core, "w1", "fix the bug", since), true, "the delivery proof: the CLI named the words");
    assert.equal(turn.claimSubmittedPrompt(h.core, "w1", "fix the bug", since), false, "…claimed ONCE");
    assert.deepEqual(h.notes, [["hook.pipe", "good"]], "one pipe, one observation — not one per hook");

    h.hook("Stop", { session_id: "c1", transcript_path: "/p/c1.jsonl" });
    h.hook("Stop", { session_id: "c1", transcript_path: "/p/c1.jsonl" }); // the duplicate
    assert.equal(h.s.turnActive, true, "a Stop is HELD until the screen agrees");
    assert.equal(h.ended(), 0);
    assert.deepEqual(h.rereads, ["/p/c1.jsonl", "/p/c1.jsonl", "/p/c1.jsonl"], "each Stop re-reads the model");
    await pastWindow();
    assert.equal(h.s.turnActive, false, "nothing painted since: the turn is over");
    assert.equal(h.s.stopCount, 1, "two Stops, one turn");
    assert.equal(h.ended(), 1, "one turnEnded");

    h.hook("SessionEnd", { session_id: "c1" });
    assert.equal(h.s.turnActive, false);
    assert.equal(h.s.stopCount, 1, "SessionEnd ends nothing that was not running");
  } finally { h.stop(); }
});

test("a pasted prompt named back in its envelope is the delivery's proof, claimed once", () => {
  // The payload's shape as 2.1.301 sends it for a ~1.7 KB write read in two
  // pieces. Before the envelope rule this claimed nothing, and a backlog item
  // whose echo the screen missed was reported `unconfirmed` though it ran.
  const h = harness();
  try {
    h.hook("SessionStart", { session_id: "c1", transcript_path: "/p/c1.jsonl", source: "startup" });
    const ours = "Implement the WHOLE plan.\n\nOne subagent per package, in order.\n- Commit after each one.";
    const since = Date.now() - 1;
    h.hook("UserPromptSubmit", { session_id: "c1", prompt: `\n\n<pasted_content id="7ed2">\n${ours.slice(0, 30)}\n</pasted_content id="7ed2">\n\n${ours.slice(30)}` });
    assert.equal(turn.claimSubmittedPrompt(h.core, "w1", ours, since), true, "the CLI named our words, wrapped");
    assert.equal(turn.claimSubmittedPrompt(h.core, "w1", ours, since), false, "…claimed ONCE");
  } finally { h.stop(); }
});

test("a Stop a hook refused: the working line keeps the turn, and it ends when the line stops", async () => {
  const h = harness();
  try {
    h.hook("UserPromptSubmit", { prompt: "loop until done" });
    h.hook("Stop", {});
    const quiet = h.keepPainting(WORKING); // printed AFTER the Stop: the CLI carried on
    await pastWindow();
    assert.equal(h.s.turnActive, true, "the CLI is still working: the Stop was refused");
    assert.equal(h.s.stopCount, 0);
    quiet();
    h.paint("");
    await pastWindow();
    await pastWindow();
    assert.equal(h.s.turnActive, false, "the working line stopped: the held Stop is believed");
    assert.equal(h.s.stopCount, 1);
    assert.equal(h.ended(), 1);
  } finally { h.stop(); }
});

test("/compact announces nothing: published off the screen, retired quietly; a later Stop still ends a turn", async () => {
  const h = harness();
  try {
    h.hook("SessionStart", { session_id: "c2" });
    assert.equal(h.s.info.hooked, true);
    // Output on a hooked session with no turn believed arms the screen turn watch.
    boxread.scheduleChecks(h.core, h.s);
    assert.ok(h.s.stopVerifyTimer, "the screen turn watch is armed for a hooked claude session");
    const quiet = h.keepPainting(COMPACT);
    await pastWindow();
    assert.equal(h.s.turnActive, true, "a compaction nobody announced is published");
    assert.equal(h.s.turnFromScreen, true, "…as read off the screen");
    quiet();
    h.paint("");
    await pastWindow();
    await pastWindow();
    assert.equal(h.s.turnActive, false, "the line stopped: retired");
    assert.equal(h.s.stopCount, 0, "quietly — no stopCount");
    assert.equal(h.ended(), 0, "…and no turnEnded");

    // A Stop arriving AFTER that screen-detected idle is still owed an end.
    h.hook("Stop", { session_id: "c2" });
    await pastWindow();
    assert.equal(h.s.stopCount, 1, "a Stop is counted even with no turn believed");
    assert.equal(h.ended(), 1);
  } finally { h.stop(); }
});

test("the first hook may be a Notification: the pipe is live, no turn-shaped hook seen", () => {
  const h = harness();
  try {
    h.hook("Notification", { session_id: "x", notification_type: "idle_prompt" });
    assert.equal(h.s.info.hooked, true);
    assert.equal(h.s.turnHookSeen, false, "a Notification is not a turn-shaped hook");
    assert.equal(h.s.turnActive, false);
    h.hook("SomethingNew", {});
    assert.equal(h.s.turnActive, false, "an unknown event changes nothing beyond the pipe");
    assert.deepEqual(h.notes, [["hook.pipe", "good"]]);
  } finally { h.stop(); }
});

// 2.1.326, 2026-11-18: after `/clear` the CLI runs on a NEW conversation id.
// The host kept the old one, so the next prompt's UserPromptSubmit routed to
// another session in the cwd, deliver.submit filed a miss, the log check read
// the dead conversation, and the host's re-send ran the prompt twice.
test("/clear: the SessionEnd(clear) under the old id hands the session the new id its SessionStart(clear) carries", () => {
  for (const order of ["end-first", "start-first"]) {
    const h = harness({ claudeSessionId: "old" });
    // A second live session in the same cwd, newer and without an id: the cwd
    // fallback's favourite, and exactly the wrong home for this start.
    const other = { ...h.s, info: { ...h.s.info, id: "w2", claudeSessionId: undefined }, spawnedAt: Date.now(), submits: [] };
    h.core.sessions.set("w2", other);
    h.slice.attach(other);
    try {
      const end = () => h.hook("SessionEnd", { session_id: "old", reason: "clear" });
      const start = () => h.hook("SessionStart", { session_id: "new", source: "clear", transcript_path: "/p/new.jsonl" });
      if (order === "end-first") { end(); start(); } else { start(); end(); }
      assert.equal(h.s.info.claudeSessionId, "new", `${order}: the cleared session follows its CLI onto the new conversation`);
      assert.equal(other.info.claudeSessionId, undefined, `${order}: the cwd's other session never adopts it`);
      h.hook("UserPromptSubmit", { session_id: "new", prompt: "next" });
      assert.equal(h.s.turnActive, true, `${order}: the next prompt's hook routes to the session it was typed into`);
      assert.equal(other.turnActive, false);
    } finally { h.stop(); other.info.running = false; h.slice.detach(other); }
  }
});

test("a SessionStart(clear) with no SessionEnd(clear) behind it is routed nowhere — never by cwd", () => {
  const h = harness({ claudeSessionId: "old" });
  try {
    h.hook("SessionStart", { session_id: "stray", source: "clear" });
    assert.equal(h.s.info.claudeSessionId, "old", "an id is never replaced without the CLI's own clear");
    assert.equal(h.s.hooksActive, false, "nothing routed");
  } finally { h.stop(); }
});

test("a hook for a session nobody has is a no-op", () => {
  const h = harness({ claudeSessionId: "mine" });
  try {
    turn.onHookEvent(h.core, { hook_event_name: "UserPromptSubmit", session_id: "theirs", cwd: "/nowhere/else", prompt: "x" });
    turn.onHookEvent(h.core, { hook_event_name: "", session_id: "mine" });
    turn.onHookEvent(h.core, {});
    assert.equal(h.events.length, 0, "nothing emitted");
    assert.equal(h.s.hooksActive, false);
    assert.equal(h.s.info.hooked, undefined);
    assert.equal(h.s.turnActive, false);
    assert.deepEqual(h.notes, []);
  } finally { h.stop(); }
});

test("a hookless backend is never handed a claude hook, even by exact id", () => {
  const hookless = { ...claudeBackend, id: "hookless", caps: { ...claudeBackend.caps, hooks: "none" }, sources: undefined };
  const h = harness({ backend: hookless, claudeSessionId: "c9" });
  try {
    h.hook("UserPromptSubmit", { session_id: "c9", prompt: "x" });
    assert.equal(h.s.hooksActive, false);
    assert.equal(h.s.turnActive, false);
    assert.equal(h.events.length, 0);
  } finally { h.stop(); }
});

test("a relaunch onto the same conversation gets the hooks, not the exited session it replaced", () => {
  // `replaceSessionId`: the old session is killed and stays in the map, exited,
  // with the SAME claudeSessionId — and was inserted first.
  const h = harness({ claudeSessionId: "c1" });
  const old = h.s;
  h.stop();
  const s2 = { ...old, info: { ...old.info, id: "w2", running: true }, hooksActive: false, turnHookSeen: false, spawnedAt: Date.now() };
  h.core.sessions.set("w2", s2);
  h.slice.attach(s2);
  try {
    h.hook("SessionStart", { session_id: "c1", source: "resume" });
    assert.equal(s2.hooksActive, true, "the live replacement is the route");
    assert.equal(s2.info.hooked, true);
    assert.equal(old.hooksActive, false, "the exited session hears nothing");
  } finally { s2.info.running = false; h.slice.detach(s2); turn.clearStopVerify(s2); }
});

// 2.1.358, 2026-12-31: two live sessions on one conversation. Both CLIs send the same
// `session_id`, every hook went to the older session, and each prompt into the newer
// one filed a `deliver.submit` fallback though it ran (4 of the last 20, all `ok`).
test("one conversation open in two live sessions: a hook goes to the pane that sent it", async () => {
  const h = harness({ claudeSessionId: "c1" });
  // `channel` is the attached session's own object: a copy of it would report to w1.
  const s2 = { ...h.s, info: { ...h.s.info, id: "w2" }, channel: undefined, submits: [], spawnedAt: Date.now() };
  h.core.sessions.set("w2", s2);
  h.slice.attach(s2);
  try {
    const since = Date.now() - 1;
    h.hook("UserPromptSubmit", { session_id: "c1", prompt: "All done?", hostSessionId: "w2" });
    assert.equal(s2.hooksActive, true, "the pane that spoke is hooked");
    assert.equal(turn.claimSubmittedPrompt(h.core, "w2", "All done?", since), true, "…and its delivery has its proof");
    assert.equal(h.s.hooksActive, false, "its twin heard nothing");
    assert.equal(h.s.turnActive, false, "…and is not told of a turn it does not run");
    assert.equal("hostSessionId" in s2.lastHook, false, "the pane is never filed as part of the CLI's payload");
    h.hook("Stop", { session_id: "c1", hostSessionId: "w2" });
    await pastWindow();
    assert.deepEqual([h.s.stopCount, s2.stopCount], [0, 1], "the end of the turn is the pane's too");
    // An id no session has (an older CLI, another host's pane) falls back to the payload.
    h.hook("UserPromptSubmit", { session_id: "c1", prompt: "x", hostSessionId: "gone" });
    assert.equal(h.s.hooksActive, true);
  } finally { h.stop(); s2.info.running = false; h.slice.detach(s2); turn.clearStopVerify(s2); if (s2.idleTimer) clearTimeout(s2.idleTimer); }
});

test("/clear from a named pane: the new id is taken in either order, and no stamp is left behind", () => {
  for (const startFirst of [false, true]) {
    const h = harness({ claudeSessionId: "old" });
    try {
      const end = () => h.hook("SessionEnd", { session_id: "old", reason: "clear", hostSessionId: "w1" });
      const start = () => h.hook("SessionStart", { session_id: "new", source: "clear", hostSessionId: "w1" });
      if (startFirst) { start(); end(); } else { end(); start(); }
      assert.equal(h.s.info.claudeSessionId, "new");
      assert.equal(h.s.clearedAt, undefined, "a stamp left here would take the next clear in this folder");
    } finally { h.stop(); }
  }
});

test("a StopFailure for authentication_failed ENDS the turn, saying nothing ran", async () => {
  const h = harness();
  try {
    h.hook("SessionStart", { session_id: "c1" });
    h.hook("UserPromptSubmit", { session_id: "c1", prompt: "hi" });
    h.hook("StopFailure", { session_id: "c1", error: "rate_limit" });
    await pastWindow();
    assert.equal(h.s.turnActive, true, "a limit's StopFailure stays with the wall readers: no end");
    h.hook("StopFailure", { session_id: "c1", error: "authentication_failed", transcript_path: "/p/c1.jsonl" });
    assert.equal(h.s.turnActive, true, "held like a Stop until the screen agrees");
    await pastWindow();
    assert.equal(h.s.turnActive, false, "signed out: the turn is over for the host");
    assert.equal(h.ended(), 1, "one turnEnded");
    assert.deepEqual(h.events.find((e) => e[0] === "turnEnded").slice(2), [1, { net: "signedOut" }],
      "the work waiting on it is told nothing ran — never a served reply, never a net give-up");
    assert.equal(h.events.filter((e) => e[0] === "idle").length, 0, "no turn-finished ping for a turn that did not run");
  } finally { h.stop(); }
});

test("a PreToolUse for AskUserQuestion keeps the call for the box; a turn boundary retires it", () => {
  const h = harness();
  try {
    h.hook("SessionStart", { session_id: "c1" });
    const input = { questions: [{ question: "Which?", options: [{ label: "A" }, { label: "B" }] }] };
    h.hook("PreToolUse", { session_id: "c1", tool_name: "AskUserQuestion", tool_use_id: "toolu_1", tool_input: input });
    assert.deepEqual(h.s.askHook, { id: "toolu_1", input });
    assert.equal(h.s.turnHookSeen, true, "set by the SessionStart, untouched by a tool hook");
    h.hook("PreToolUse", { session_id: "c1", tool_name: "Bash", tool_use_id: "toolu_2", tool_input: {} });
    assert.equal(h.s.askHook.id, "toolu_1", "another tool is not a question");
    h.hook("Stop", { session_id: "c1" });
    assert.equal(h.s.askHook, null);
  } finally { h.stop(); }
});

test("a StopFailure for authentication_failed marks the session signed out; the next hook clears it", () => {
  const h = harness();
  try {
    h.hook("SessionStart", { session_id: "c1" });
    h.hook("UserPromptSubmit", { session_id: "c1", prompt: "hi" });
    h.hook("StopFailure", { session_id: "c1", error: "rate_limit" });
    assert.equal(h.s.info.signedOut, undefined, "another failure kind is not a sign-out");
    h.hook("StopFailure", { session_id: "c1", error: "authentication_failed" });
    assert.equal(h.s.info.signedOut, true);
    assert.ok(h.events.some((e) => e[0] === "updated" && e[1].signedOut === true), "broadcast to the phone");
    h.hook("UserPromptSubmit", { session_id: "c1", prompt: "again" });
    assert.equal(h.s.info.signedOut, undefined, "a turn got through: signed in again");
  } finally { h.stop(); }
});
