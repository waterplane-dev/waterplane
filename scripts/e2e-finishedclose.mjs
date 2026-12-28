// Finished sessions close themselves (R-sessions-076), on a real host with hooks and a real input box:
//   1. a session whose last answer was opened closes by itself, as "closed automatically"
//   2. one flagged for follow up, one whose answer nobody opened, and one with typed words stay
//   3. a fan-out's repos close unread (their lead reads them); the lead still reads their state
//   4. words the lead sends open the repo's conversation again and reach it
import { watchdog } from "./lib-watchdog.mjs";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { E, SLUG } from "./lib-brand.mjs";
import { bootHost } from "./lib-e2e.mjs";

const LOG = join(mkdtempSync(join(tmpdir(), `${SLUG}-finished-`)), "stub-input.log");
writeFileSync(LOG, "");
const { base, port, root, stop } = await bootHost({
  tag: "finishedclose", quiet: true, home: true,
  env: { [E.CLAUDE_BIN]: process.cwd() + "/scripts/claude-stub-tui.mjs", [E.IDLE_MS]: "1500", [E.FINISHED_CLOSE_MS]: "5000", STUB_MODE: "permmode", STUB_HOOKS: "1", STUB_LOG: LOG },
});

let failed = false;
const check = (c, l) => { console.log(`${c ? "PASS" : "FAIL"}: ${l}`); if (!c) failed = true; };
const end = async () => { await stop(); process.exit(failed ? 1 : 0); };
watchdog(() => { check(false, "timeout"); void end(); }, 150_000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 45_000) => { const t = Date.now() + ms; while (Date.now() < t) { const v = await f(); if (v) return v; await sleep(250); } return null; };
const count = (probe) => readFileSync(LOG, "utf8").split(probe).length - 1;
const mk = (name) => fetch(`${base}/api/repo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) }).then((r) => r.json());
const dirs = [];
for (const n of ["read", "flagged", "unread", "typed", "alpha", "beta"]) dirs.push((await mk(n)).path);

// The stub keeps no conversation log, and a session whose log cannot be read stays open: give each one its file.
const keepLog = (s) => {
  if (!s.claudeSessionId) return;
  const dir = join(root, "..", ".claude", "projects", realpathSync(s.cwd).replace(/[^a-zA-Z0-9]/g, "-"));
  const file = join(dir, `${s.claudeSessionId}.jsonl`);
  if (!existsSync(file)) { mkdirSync(dir, { recursive: true }); writeFileSync(file, '{"type":"summary","summary":"stub"}\n'); }
};
const note = (s) => { sessions.set(s.id, s); keepLog(s); };
let closed = []; const sessions = new Map(); const runs = new Map(); const notes = [];
const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.t === "session.created" || m.t === "session.updated") note(m.session);
  if (m.t === "session.list") for (const s of m.sessions) note(s);
  if (m.t === "closed.list") closed = m.closed;
  if (m.t === "fanout.run") runs.set(m.run.id, m.run);
  if (m.t === "notification") notes.push(m.item ?? m);
});
await new Promise((r) => ws.on("open", r));
const say = (o) => ws.send(JSON.stringify(o));
say({ t: "hello", protocol: 1 });
const byDir = (d) => [...sessions.values()].find((s) => s.cwd === d);
const isClosed = (id) => closed.find((c) => c.id === id);

dirs.slice(0, 4).forEach((cwd, i) => say({ t: "session.create", cwd, cols: 80, rows: 24, ackId: `c${i}`, prompt: `look at this ${i}` }));
// Its creator leaves at once, so nobody sees the answer come.
until(() => byDir(dirs[2])).then((s) => { if (s) say({ t: "session.detach", id: s.id }); });
const [read, flagged, unread, typed] = await until(() => { const l = dirs.slice(0, 4).map(byDir); return l.every((s) => s?.firstPrompt) ? l : null; }) ?? [];
check(!!typed, "four sessions, each asked something");
if (!typed) await end();
say({ t: "session.followup", id: flagged.id, on: true });
await until(() => [read, flagged, unread, typed].every((s) => sessions.get(s.id)?.lastTurnAt || sessions.get(s.id)?.turnActive === false), 15_000);
say({ t: "session.input", id: typed.id, data: "half a thought" }); // after its turn: before, they would join the prompt
await until(() => count("half a thought") === 1, 5_000);
for (const s of [read, flagged, typed]) say({ t: "session.detach", id: s.id });

const row = await until(() => isClosed(read.id));
check(row?.closedBy === "auto-done", `the finished one closed itself (${row?.closedBy})`);
await sleep(6000);
check(!isClosed(flagged.id), "the flagged one stays");
check(!isClosed(unread.id), "the one whose answer nobody opened stays");
check(!isClosed(typed.id), "the one with typed words stays");

const TEXT = "Tidy the changelog please";
say({ t: "fanout.run", cols: 80, rows: 24, dirs: dirs.slice(4), text: TEXT });
const run = await until(() => [...runs.values()].find((r) => r.lead?.sessionId && r.targets.length === 2 && r.targets.every((t) => t.sessionId)));
check(!!run, "a run with a lead");
if (!run) await end();
const [ta, tb] = run.targets;
check(!!(await until(() => isClosed(ta.sessionId) && isClosed(tb.sessionId))), "both repos' sessions close themselves, though nobody opened them");
const lead = run.lead.sessionId;
check(!isClosed(lead), "the lead's own answer is unread, so it stays");
const api = (verb, body) => fetch(`${base}/api/agent/fanout/${run.id}${verb}?session=${lead}`,
  body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}).then(async (r) => ({ status: r.status, ...(await r.json()) }));
const seen = await api("");
check(seen.targets?.map((t) => t.state).join() === "finished,finished", `the lead still reads them as finished (${JSON.stringify(seen.targets?.map((t) => t.state) ?? seen)})`);

const WORDS = "Also bump the version line";
const sent = await api("/send", { targets: [1], text: WORDS });
check(sent.ok, `words for repo 1 are accepted (${JSON.stringify(sent)})`);
check(!!(await until(() => count(WORDS) === 1)), `…its conversation opened again and got them, once (${count(WORDS)})`);
const again = [...sessions.values()].find((s) => s.cwd === ta.dir && s.id !== ta.sessionId && s.id !== lead);
check(!!again && again.claudeSessionId === sessions.get(ta.sessionId)?.claudeSessionId, "the same conversation, in a new session");
check(![...sessions.values()].some((s) => s.cwd === tb.dir && s.id !== tb.sessionId), "repo 2 stays closed");
ws.close();
await end();
