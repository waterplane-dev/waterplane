// Workspaces through a real host (R-workspaces-001, R-workspaces-003): the default one is created on
// first run, its target carries `kind: "workspace"` and never `hasOrigin`, an existing plain folder
// can be added without git, and a repo beside them stays a repo.
import { watchdog } from "./lib-watchdog.mjs";
import "./lib-tmuxiso.mjs";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { WebSocket } from "ws";
import { basename, join } from "node:path";
import { bootHost } from "./lib-e2e.mjs";
import { E } from "./lib-brand.mjs";

watchdog(() => { console.log("FAIL: timeout"); process.exit(1); });
let failed = false;
const check = (cond, label) => { console.log(`${cond ? "PASS" : "FAIL"}: ${label}`); if (!cond) failed = true; };

// The CLI stand-in logs every unattended `-p` call (the spenders) before acting as the usual stub.
const spend = join(mkdtempSync(join(tmpdir(), "wp-spend-")), "spend.log");
const bin = join(mkdtempSync(join(tmpdir(), "wp-bin-")), "claude");
writeFileSync(bin, `#!/bin/bash\nfor a in "$@"; do if [ "$a" = "-p" ] || [ "$a" = "--print" ]; then echo "$@" >> ${spend}; fi; done\nexec ${process.cwd()}/scripts/claude-stub.sh "$@"\n`);
chmodSync(bin, 0o755);
const { base, root, stop } = await bootHost({ tag: "workspaces", env: { [E.WORKSPACE_DEFAULT]: "1", [E.CLAUDE_BIN]: bin } });
const post = (p, body) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const targets = async () => (await (await fetch(base + "/api/repos")).json()).targets;
try {
  // The default is made after boot, in the background.
  let ws;
  for (let i = 0; i < 50 && !ws; i++) { ws = (await targets()).find((t) => t.kind === "workspace"); if (!ws) await new Promise((r) => setTimeout(r, 200)); }
  check(!!ws, "the default workspace is listed on first run");
  check(ws?.worktreePath === join(root, "Workspace"), "it lives at <root>/Workspace");
  check(ws?.git === true && existsSync(join(root, "Workspace", ".git")), "it is a local git folder (R-workspaces-003)");
  check(!("hasOrigin" in (ws ?? {})), "a workspace carries no hasOrigin, so the phone has no 'no remote' mark");

  // A repo stays a repo, and carries no kind.
  mkdirSync(join(root, "demo"));
  execFileSync("git", ["init", "-q"], { cwd: join(root, "demo") });
  mkdirSync(join(root, "plain"));
  const added = await post("/api/workspace/add", { path: join(root, "plain"), git: "none" });
  check(added.status === 200, "an existing folder is added as a workspace with no git");
  const all = await targets();
  const plain = all.find((t) => t.repoName === "plain");
  check(plain?.kind === "workspace" && !plain.git && !existsSync(join(root, "plain", ".git")), "a non-git workspace is listed and has no git");
  check(all.find((t) => t.repoName === "demo")?.kind === undefined, "a repo carries no kind");
  check(all.filter((t) => t.kind === "workspace").every((t) => t.hasOrigin === undefined), "no workspace has hasOrigin");

  const bad = await post("/api/workspace/add", { path: join(root, "demo"), git: "local" });
  check(bad.status === 400, "a git repo is refused as a workspace");
  const out = await post("/api/workspace/add", { path: "/tmp", git: "none" });
  check(out.status === 400, "a folder outside the root is refused");

  // ── Topics (R-workspaces-004) ──
  const wsDir = ws.worktreePath;
  const mk = await (await post("/api/workspace/topic", { workspace: wsDir, name: "Standing desks" })).json();
  check(mk.topic === "standing-desks" && existsSync(join(wsDir, "standing-desks")), "POST /api/workspace/topic makes the slug folder");
  const mk2 = await (await post("/api/workspace/topic", { workspace: wsDir, name: "Standing desks" })).json();
  check(mk2.topic === "standing-desks-2", "a second one with the same words gets -2");
  // Typed words are slugged, never used as a path: a separator makes a folder INSIDE the workspace, nothing outside.
  for (const [typed, slug] of [["../escape", "escape"], ["TCP/IP basics", "tcp-ip-basics"], ["/etc", "etc"]]) {
    const r = await post("/api/workspace/topic", { workspace: wsDir, name: typed });
    const body = await r.json();
    check(r.status === 200 && body.topic === slug && existsSync(join(wsDir, slug)), `a topic typed ${JSON.stringify(typed)} is slugged to ${slug} inside the workspace`);
  }
  check((await post("/api/workspace/topic", { workspace: wsDir, name: "   " })).status === 400, "nothing typed is refused");
  check(!existsSync(join(root, "escape")) && !existsSync(join(root, "etc")), "nothing was made outside the workspace");
  check((await post("/api/workspace/topic", { workspace: join(root, "demo"), name: "x" })).status === 400, "a repo is not a workspace");
  const list = await (await fetch(`${base}/api/workspace/topics?workspace=${encodeURIComponent(wsDir)}`)).json();
  check(["standing-desks", "standing-desks-2"].every((n) => list.topics?.some((t) => t.name === n)), "the topics are listed");

  // ── Launch with a topic: folder made, cwd is it, tab named by it, no spender call (R-workspaces-004/007) ──
  const wsock = new WebSocket(base.replace("http", "ws") + "/ws");
  const got = [];
  wsock.on("message", (raw) => got.push(JSON.parse(raw.toString())));
  await new Promise((r) => wsock.on("open", r));
  wsock.send(JSON.stringify({ t: "hello", protocol: 1 }));
  const until = async (f, ms = 8000) => { for (let i = 0; i < ms / 100; i++) { const m = got.find(f); if (m) return m; await new Promise((r) => setTimeout(r, 100)); } return null; };
  await until((m) => m.t === "welcome");
  wsock.send(JSON.stringify({ t: "session.create", cwd: wsDir, cols: 80, rows: 24, launch: { topic: "Trip to Lisbon in March" } }));
  const created = await until((m) => m.t === "session.created");
  const info = created?.session;
  const topicDir = join(wsDir, "trip-lisbon-march");
  check(existsSync(topicDir), "launch with a topic creates the folder");
  check(info?.cwd && info.cwd.endsWith("/Workspace/trip-lisbon-march"), "the session cwd is the topic folder");
  check(info?.tabTitle === "trip-lisbon-march", "the tab is named by the topic at create");
  // A file the session leaves, then the end of the session commits it, deterministically.
  writeFileSync(join(topicDir, "plan.md"), "# plan\n");
  mkdirSync(join(topicDir, ".claude", "outbox"), { recursive: true });
  writeFileSync(join(topicDir, ".claude", "outbox", "plan.png"), "x");
  const withBox = (await targets()).find((t) => t.kind === "workspace" && t.worktreePath === wsDir);
  check(withBox?.outboxCount === 1, "the workspace's outboxCount reflects a topic's outbox");
  const art = await (await fetch(`${base}/api/repos/${withBox.id}/artifacts/?scope=outbox`)).json();
  check(art.files?.some((f) => f.topic === "trip-lisbon-march" && f.name === "plan.png"), "the outbox listing names the topic");
  wsock.send(JSON.stringify({ t: "session.kill", id: info.id }));
  let sub = "";
  for (let i = 0; i < 60 && !sub.startsWith("trip-lisbon-march: "); i++) {
    await new Promise((r) => setTimeout(r, 200));
    try { sub = execFileSync("git", ["log", "-1", "--format=%s"], { cwd: wsDir, encoding: "utf8" }).trim(); } catch { /* no commit yet */ }
  }
  check(/^trip-lisbon-march: \d{4}-\d\d-\d\d \d\d:\d\d$/.test(sub), `ending the session commits the workspace (${sub})`);
  check(!execFileSync("git", ["ls-files"], { cwd: wsDir, encoding: "utf8" }).includes("outbox"), "the outbox is never committed");
  check(!existsSync(spend) || readFileSync(spend, "utf8") === "", "no unattended model call was made for the workspace session");
  // A launch topic that is typed as a path is slugged: it runs inside the workspace, never outside it.
  wsock.send(JSON.stringify({ t: "session.create", cwd: wsDir, cols: 80, rows: 24, launch: { topic: "../../evil" }, ackId: "evil-1" }));
  await new Promise((r) => setTimeout(r, 800));
  check(!existsSync(join(root, "evil")) && !got.some((m) => m.t === "session.created" && m.session?.cwd && !m.session.cwd.includes(`/${basename(wsDir)}/`)), "a launch topic typed as a path stays inside the workspace");
  wsock.close();

  // ── No setup or health reading exists for a workspace (R-workspaces-002) ──
  await new Promise((r) => setTimeout(r, 1500));
  const sc = JSON.stringify(await (await fetch(`${base}/api/setupcheck/repos`)).json());
  check(!sc.includes("Workspace") && !sc.includes("plain"), "the setup checklist lists no workspace");
  const after = await targets();
  const dirty = after.filter((t) => t.kind === "workspace" && (t.setup || t.healthIndex || t.hasRepoHealth));
  if (dirty.length) console.log(JSON.stringify(dirty.map((t) => ({ n: t.repoName, setup: t.setup, h: t.healthIndex, r: t.hasRepoHealth }))));
  check(!dirty.length, "a workspace target carries no setup or health reading");
} catch (e) {
  console.log("FAIL: threw", e);
  failed = true;
}
await stop();
process.exit(failed ? 1 : 0);
