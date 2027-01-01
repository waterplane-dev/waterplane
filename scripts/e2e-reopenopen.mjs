// Reopening a conversation that is already open goes to that session (R-sessions-079).
// 2026-12-31: a stray `pkill` ended this host's tmux CLIENTS, an agent reopened the cut-off
// conversations, then the owner did, and four of them ran twice on one log and one folder.
// Against a real host, tmux and the stub TUI: two reopens (two ackIds, so the ledger cannot
// fold them) make one session; a row marked exited whose pane is alive is attached again, not
// opened beside; one that really ended is opened once and its exited row leaves the list.
import { watchdog } from "./lib-watchdog.mjs";
import "./lib-tmuxiso.mjs"; // tmux in a socket dir of its own, killed on exit
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { E, SLUG, rootEnv } from "./lib-brand.mjs";
import { waitForHost } from "./lib-e2e.mjs";

const PORT = 8890;
const SERVER = `${SLUG}-reopenopen-${process.pid}`;
const ROOT = mkdtempSync(join(tmpdir(), `${SLUG}-reopenopen-`));
const base = `http://127.0.0.1:${PORT}`;
let failed = false;
const check = (c, l) => { console.log(`${c ? "PASS" : "FAIL"}: ${l}`); if (!c) failed = true; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (pred, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (pred()) return true; await sleep(150); } return false; };

const host = spawn("node", ["packages/host/dist/main.js"], {
  env: { ...process.env, [E.PREFLIGHT]: "0", [E.PORT]: String(PORT), [E.HOST]: "127.0.0.1", ...rootEnv(ROOT),
    [E.CLAUDE_BIN]: process.cwd() + "/scripts/claude-stub-tui.mjs", [E.TMUX_SERVER]: SERVER, STUB_MODE: "repaint" },
  stdio: ["ignore", "ignore", "inherit"],
});
const finish = () => {
  spawnSync("tmux", ["-L", SERVER, "kill-server"], { stdio: "ignore" });
  host.kill();
  setTimeout(() => process.exit(failed ? 1 : 0), 200);
};
watchdog(() => { check(false, "timeout"); finish(); });

await waitForHost(PORT);
const repo = await fetch(`${base}/api/repo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "r" }) }).then((r) => r.json());
const acks = new Map(); let sessions = [];
const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
ws.on("message", (raw, bin) => {
  if (bin) return;
  const m = JSON.parse(raw.toString());
  if (m.t === "op.ack") acks.set(m.ackId, m);
  if (m.t === "session.list") sessions = m.sessions;
});
await new Promise((r) => ws.on("open", r));
const send = (m) => ws.send(JSON.stringify(m));
send({ t: "hello", protocol: 1 });
await sleep(400);
const create = async (ackId, extra = {}) => {
  send({ t: "session.create", cwd: repo.path, cols: 80, rows: 24, ackId, ...extra });
  await until(() => acks.has(ackId));
  return acks.get(ackId);
};
const list = async () => { sessions = []; send({ t: "session.list" }); await until(() => sessions.length > 0, 3000); return sessions; };
const row = (id) => sessions.find((s) => s.id === id);
const tmux = (...a) => execFileSync("tmux", ["-L", SERVER, ...a], { encoding: "utf8" }).trim();
const panes = () => tmux("list-sessions", "-F", "#{session_name}").split("\n").filter(Boolean);

const first = (await create("ro-1")).sessionId;
await list();
const conv = row(first)?.claudeSessionId;
check(!!conv, `the session names its conversation (${conv})`);
const reopen = (ackId, extra) => create(ackId, { resume: true, resumeSessionId: conv, ...extra });

// 1. It is running: both reopens are answered with it.
const a = await reopen("ro-2"), b = await reopen("ro-3");
check(a?.ok && b?.ok && a.sessionId === first && b.sessionId === first, `reopening an open conversation names the open session (${a?.sessionId}, ${b?.sessionId}, wanted ${first})`);
check((await list()).length === 1 && panes().length === 1, `…and starts nothing (${sessions.length} rows, ${panes().length} panes)`);

// 2. Only our tmux client dies: the row says exited, the CLI runs on.
const pane = panes()[0];
const pid = tmux("display-message", "-p", "-t", pane, "#{pane_pid}");
tmux("detach-client", "-s", pane);
await until(() => { send({ t: "session.list" }); return row(first)?.running === false; });
check(row(first)?.running === false && panes().length === 1, "the client died: the row says exited while the pane is alive");
const c = await reopen("ro-4");
await list();
check(c?.ok && c.sessionId === first && row(first)?.running === true, `a reopen attaches to it again (${c?.sessionId}, running ${row(first)?.running})`);
check(sessions.length === 1 && panes().length === 1 && tmux("display-message", "-p", "-t", pane, "#{pane_pid}") === pid, "…the same process, nothing beside it");

// 3. It really ended: one new session, and the exited row leaves.
tmux("kill-session", "-t", pane);
await until(() => { send({ t: "session.list" }); return row(first)?.running === false; });
const d = await reopen("ro-5");
await list();
check(d?.ok && d.sessionId && d.sessionId !== first && row(d.sessionId)?.claudeSessionId === conv, `an ended conversation is opened again as a new session (${d?.sessionId})`);
check(sessions.length === 1, `…and its exited row is gone (${JSON.stringify(sessions.map((s) => [s.id, s.running]))})`);

// 4. A fork is a new conversation and still opens beside.
const f = await create("ro-6", { resumeMode: "fork", resumeSessionId: conv });
await list();
check(f?.ok && f.sessionId !== d?.sessionId && sessions.length === 2, `a fork still opens its own session (${f?.sessionId})`);
finish();
