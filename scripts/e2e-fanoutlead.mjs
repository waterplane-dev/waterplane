// A fan-out's lead session (R-automation-080), on a real host with hooks:
//   1. a run over two repos opens a third session, told the instruction and how to steer
//   2. it reads both repos over the loopback route; a repo's own session is refused
//   3. it is woken ONCE when the repos have finished, and the words it sends reach only the repo it named
//   4. a run in one repo, and a run with `lead: false`, open none
import { watchdog } from "./lib-watchdog.mjs";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { E, SLUG } from "./lib-brand.mjs";
import { bootHost } from "./lib-e2e.mjs";

const LOG = join(mkdtempSync(join(tmpdir(), `${SLUG}-lead-`)), "stub-input.log");
writeFileSync(LOG, "");
const { base, port, stop } = await bootHost({
  tag: "fanoutlead", quiet: true,
  env: { [E.CLAUDE_BIN]: process.cwd() + "/scripts/claude-stub-tui.mjs", [E.IDLE_MS]: "1500", STUB_MODE: "repaint", STUB_HOOKS: "1", STUB_LOG: LOG },
});

let failed = false;
const check = (c, l) => { console.log(`${c ? "PASS" : "FAIL"}: ${l}`); if (!c) failed = true; };
const end = async () => { await stop(); process.exit(failed ? 1 : 0); };
watchdog(() => { check(false, "timeout"); void end(); }, 150_000); // six sessions, two waits for a woken lead
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 45_000) => { const t = Date.now() + ms; while (Date.now() < t) { const v = await f(); if (v) return v; await sleep(250); } return null; };
const count = (probe) => readFileSync(LOG, "utf8").split(probe).length - 1;
const mk = (name) => fetch(`${base}/api/repo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) }).then((r) => r.json());
const [a, b] = [await mk("alpha"), await mk("beta")];

const sessions = new Map(); const runs = new Map();
const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
ws.on("message", (raw) => {
  const m = JSON.parse(raw.toString());
  if (m.t === "session.created") sessions.set(m.session.id, m.session);
  if (m.t === "session.list") for (const s of m.sessions) sessions.set(s.id, s);
  if (m.t === "fanout.run") runs.set(m.run.id, m.run);
});
await new Promise((r) => ws.on("open", r));
ws.send(JSON.stringify({ t: "hello", protocol: 1 }));
const fire = (o) => ws.send(JSON.stringify({ t: "fanout.run", cols: 80, rows: 24, ...o }));

const TEXT = "Tidy the changelog please";
fire({ dirs: [a.path, b.path], text: TEXT });
const run = await until(() => [...runs.values()].find((r) => r.lead?.sessionId && r.targets.length === 2 && r.targets.every((t) => t.sessionId)));
check(!!run, "a run over two repos has a lead beside its two targets");
if (!run) await end();
check(sessions.size === 3 || !!(await until(() => sessions.size === 3, 5000)), `three sessions, not two (${sessions.size})`);
check(!!(await until(() => count("You are the lead of a fan-out") >= 1)), "the lead is told what it is");

const api = (verb, session, body) => fetch(`${base}/api/agent/fanout/${run.id}${verb}?session=${session}`,
  body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}).then(async (r) => ({ status: r.status, ...(await r.json()) }));
const lead = run.lead.sessionId;
const [ta] = run.targets;
check((await api("", ta.sessionId)).status === 403, "a repo's own session may not steer the run");

const over = await until(() => { const r = runs.get(run.id); return r?.finishedAt ? r : null; });
check(!!over, "the run is over when its repos are, whatever its lead is doing");
check(!!(await until(() => count("Fan-out update:") === 1)), `the lead is woken when they finished (${count("Fan-out update:")})`);
const read = await api("", lead);
check(read.ok && read.targets.map((t) => t.state).join() === "finished,finished", `it reads both repos (${JSON.stringify(read.targets?.map((t) => t.state) ?? read)})`);

const WORDS = "Also bump the version line";
const sent = await api("/send", lead, { targets: [1], text: WORDS });
check(sent.ok && sent.sentTo.join() === "1", `words are accepted for repo 1 (${JSON.stringify(sent)})`);
check(!!(await until(() => count(WORDS) >= 1)), "…and typed into it");
check(!!(await until(() => count("Fan-out update:") === 2)), "its end wakes the lead again");
await sleep(6000);
check(count("Fan-out update:") === 2, "and nothing is told twice");
check(count(WORDS) === 1, `repo 2 never got them (${count(WORDS)})`);
check((await api("/answer", lead, { target: 1, box: "x", choice: 1 })).status === 409, "with no box open there is nothing to answer");

fire({ dirs: [a.path], text: "Only here" });
fire({ dirs: [a.path, b.path], text: "Without a lead", lead: false });
await until(() => [...runs.values()].filter((r) => r.id !== run.id && r.targets.length && r.targets.every((t) => t.sessionId)).length === 2);
const rest = [...runs.values()].filter((r) => r.id !== run.id);
check(rest.length === 2 && rest.every((r) => !r.lead), "one repo, or lead: false, opens no lead");
check(sessions.size === 6, `and no extra session (${sessions.size})`);
ws.close();
await end();
