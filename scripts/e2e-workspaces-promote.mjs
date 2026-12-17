// "Make it a repo" through a real host with a real temp git (R-workspaces-005): a topic moves out of
// its workspace and becomes a repo with one commit and no remote; the workspace's history keeps it;
// every refusal changes nothing; the move needs the browser's confirm.
import { watchdog } from "./lib-watchdog.mjs";
import "./lib-tmuxiso.mjs";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { WebSocket } from "ws";
import { join } from "node:path";
import { bootHost } from "./lib-e2e.mjs";

watchdog(() => { console.log("FAIL: timeout"); process.exit(1); });
let failed = false;
const check = (cond, label) => { console.log(`${cond ? "PASS" : "FAIL"}: ${label}`); if (!cond) failed = true; };
const { base, root, stop } = await bootHost({ tag: "workspaces-promote" });
const j = async (r) => ({ status: r.status, ...(await r.json().catch(() => ({}))) });
const post = (p, body, headers = { origin: base }) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }).then(j);
const get = (p) => fetch(base + p).then(j);
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();
const plan = (ws, topic, name) => get(`/api/workspace/promote?workspace=${encodeURIComponent(ws)}&topic=${encodeURIComponent(topic)}${name ? `&name=${encodeURIComponent(name)}` : ""}`);
// The sheet's own two steps: the read that draws the confirm, then the POST with its token.
const promote = async (ws, topic, name) => {
  const p = await plan(ws, topic, name);
  if (p.error) return p;
  return post("/api/workspace/promote", { workspace: ws, topic, ...(name ? { name } : {}), confirm: p.confirm });
};
try {
  const ws = join(root, "Notes");
  check((await post("/api/workspace/add", { path: ws, git: "local" })).status === 200, "a local-git workspace is made");
  const topic = (name, files) => {
    const t = join(ws, name);
    mkdirSync(join(t, ".claude", "outbox"), { recursive: true });
    for (const [f, body] of Object.entries(files)) writeFileSync(join(t, f), body);
    writeFileSync(join(t, ".claude", "outbox", "pic.png"), "x");
    return t;
  };
  topic("garden", { "plan.md": "# garden\n" });
  topic("kitchen", { "list.md": "milk\n" });
  topic("keepme", { "a.md": "a\n" });
  git(ws, "add", "-A"); git(ws, "commit", "-q", "-m", "seed");

  // ── The happy path ──
  const r = await promote(ws, "garden", "garden-app");
  const dest = join(realpathSync(root), "garden-app"); // the host answers realpath-resolved (macOS /tmp is a link)
  check(r.status === 200 && r.path === dest && r.keptInWorkspaceHistory === true, "garden moves to <root>/garden-app and says the workspace keeps its history");
  check(!existsSync(join(ws, "garden")) && existsSync(join(dest, "plan.md")), "the folder moved, files intact");
  check(existsSync(join(dest, ".claude", "outbox", "pic.png")), "the topic's own outbox moved with it");
  check(git(dest, "rev-list", "--count", "HEAD") === "1" && git(dest, "log", "-1", "--format=%s") === "start: garden", "the new repo has exactly one commit, 'start: garden'");
  check(git(dest, "remote") === "", "the new repo has no remote");
  check(git(dest, "ls-files").split("\n").sort().join() === ".gitignore,plan.md", "the outbox is ignored, not committed");
  const gi = readFileSync(join(dest, ".gitignore"), "utf8");
  check(gi.includes(".claude/outbox/") && gi.includes(".claude/inbox/"), ".gitignore names the outbox and inbox");
  check(git(ws, "log", "-1", "--format=%s") === "moved out: garden", "the workspace records 'moved out: garden'");
  check(git(ws, "ls-files").split("\n").every((f) => !f.startsWith("garden/")), "the workspace no longer tracks the folder");
  check(git(ws, "show", "HEAD~1:garden/plan.md") === "# garden", "the workspace's history still holds the file");
  const ts = (await get("/api/repos")).targets;
  const made = ts.find((t) => t.worktreePath === dest);
  check(made && r.id === made.id, "the answer carries the new repo's id");
  check(made && made.kind === undefined, "the new folder is listed as a repo, not a workspace");
  check(!ts.some((t) => t.worktreePath === join(ws, "garden")), "the old topic is not listed");

  // ── Refusals change nothing ──
  const ls = (d) => execFileSync("ls", ["-A", d], { encoding: "utf8" });
  const snapshot = () => git(ws, "log", "--format=%H", "-1") + ls(ws);
  mkdirSync(join(root, "outside"), { recursive: true });
  symlinkSync(join(root, "outside"), join(ws, "linked"));
  const before = snapshot();
  check((await promote(ws, "kitchen", "garden-app")).status === 400 && existsSync(join(ws, "kitchen")), "an existing target is refused");
  check((await promote(ws, "kitchen", "../x")).status === 400, "a name that is a path is refused");
  check((await promote(ws, "../Notes", "x")).status === 400, "a topic that is a path is refused");
  check((await promote(ws, "nothere", "x")).status === 400, "a missing topic is refused");
  check((await promote(dest, "plan.md", "x")).status === 400, "a repo is not a workspace");
  check((await promote(ws, ".claude", "x")).status === 400, "the state folder is no topic");
  check((await promote(ws, "linked", "x")).status === 400 && existsSync(join(root, "outside")) && !existsSync(join(root, "x")), "a topic that is a symlink out is refused and the target untouched");
  check(snapshot() === before, "no refusal changed the workspace");

  // ── The confirm is the consent ──
  const p = await plan(ws, "kitchen");
  check(typeof p.confirm === "string" && p.name === "kitchen" && p.git === true, "the plan names the repo and carries a token");
  check((await post("/api/workspace/promote", { workspace: ws, topic: "kitchen", confirm: p.confirm }, {})).status === 403, "no Origin: refused");
  check((await post("/api/workspace/promote", { workspace: ws, topic: "kitchen" })).status === 403, "no token: refused");
  check((await post("/api/workspace/promote", { workspace: ws, topic: "keepme", confirm: p.confirm })).status === 403, "a token for another topic: refused");
  check(existsSync(join(ws, "kitchen")) && existsSync(join(ws, "keepme")), "refused calls moved nothing");
  const ok = await post("/api/workspace/promote", { workspace: ws, topic: "kitchen", confirm: p.confirm });
  check(ok.status === 200 && existsSync(join(root, "kitchen", "list.md")), "the right token moves it, default name = the topic");
  check((await post("/api/workspace/promote", { workspace: ws, topic: "keepme", confirm: p.confirm })).status !== 200, "a used token never works twice");

  // ── A live session inside the topic blocks it, by name ──
  const sock = new WebSocket(base.replace("http", "ws") + "/ws");
  const got = [];
  sock.on("message", (raw) => got.push(JSON.parse(raw.toString())));
  await new Promise((res) => sock.on("open", res));
  sock.send(JSON.stringify({ t: "hello", protocol: 1 }));
  const until = async (f, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { const m = got.find(f); if (m) return m; await new Promise((res) => setTimeout(res, 100)); } return null; };
  await until((m) => m.t === "welcome");
  sock.send(JSON.stringify({ t: "session.create", cwd: ws, cols: 80, rows: 24, launch: { topic: "keepme" } }));
  const created = await until((m) => m.t === "session.created");
  check(created?.session?.cwd?.endsWith("/Notes/keepme"), "a session runs in the keepme topic");
  const busy = await promote(ws, "keepme", "keepme-app");
  check(busy.status === 400 && /keepme/.test(busy.error) && /session/i.test(busy.error) && existsSync(join(ws, "keepme")), `refused with a live session inside: ${busy.error}`);
  sock.send(JSON.stringify({ t: "session.kill", id: created.session.id }));
  sock.close();

  // ── A workspace with no git: moves, no history to edit ──
  const plain = join(root, "Plain");
  mkdirSync(join(plain, "idea"), { recursive: true });
  writeFileSync(join(plain, "idea", "n.md"), "n\n");
  await post("/api/workspace/add", { path: plain, git: "none" });
  const np = await promote(plain, "idea", "idea-repo");
  check(np.status === 200 && np.keptInWorkspaceHistory === false && git(join(root, "idea-repo"), "rev-list", "--count", "HEAD") === "1", "a no-git workspace's topic becomes a one-commit repo");
} catch (e) {
  console.log("FAIL: threw", e);
  failed = true;
}
await stop();
process.exit(failed ? 1 : 0);
