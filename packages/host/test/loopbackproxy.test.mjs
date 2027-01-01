/**
 * What the host tells this machine stays on this machine, with a proxy in the environment.
 *
 * curl hands a request for 127.0.0.1 to `http_proxy` like any other, and so do Node's `fetch` under
 * `NODE_USE_ENV_PROXY`, `claude` and `opencode`. The bodies are prompts, sign-in links and what other sessions
 * said, and behind a company's proxy they all went there (and the host never heard of the turn). So every command
 * the host writes is RUN here, beside a sink and a second server the environment and curl's own config name as
 * the proxy: only the sink may get anything.
 */
import "../../../scripts/lib-tmuxiso.mjs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { envName } from "@waterplane/shared";

const { browserShimText, hookSettingsArg } = await import("../dist/backends/index.js");
const { repoSkillBody, workspaceSkillBody } = await import("../dist/reposkilltext.js");
const { leadBrief, leadNote } = await import("../dist/fanoutlead.js");
const { loopbackDirectEnv } = await import("../dist/ptyenv.js");
const { backendPaneEnv } = await import("../dist/sessions/tmux.js");

const dir = mkdtempSync(join(tmpdir(), "loopbackproxy-"));
const servers = [];
after(() => {
  for (const s of servers) { s.closeAllConnections(); s.close(); }
  rmSync(dir, { recursive: true, force: true });
});

async function server() {
  const got = [], panes = [];
  const s = createServer((req, res) => {
    panes.push(req.headers["x-host-session"]);
    let body = "";
    req.setEncoding("utf8").on("data", (d) => { body += d; }).on("end", () => { got.push({ url: req.url, body }); res.end("{}"); });
  });
  s.on("connect", (req, socket) => { got.push({ url: `CONNECT ${req.url}`, body: "" }); socket.end("HTTP/1.1 502 no\r\n\r\n"); });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  servers.push(s);
  return { got, panes, port: s.address().port, url: `http://127.0.0.1:${s.address().port}` };
}

/** A sink, a proxy, and the environment that names the proxy in every way there is. */
async function proxied() {
  const sink = await server(), proxy = await server();
  const home = mkdtempSync(join(dir, "home-"));
  writeFileSync(join(home, ".curlrc"), `proxy = "${proxy.url}"\n`);
  const env = { PATH: process.env.PATH, HOME: home, NO_PROXY: "", no_proxy: "" };
  for (const k of ["http_proxy", "HTTP_PROXY", "https_proxy", "HTTPS_PROXY", "all_proxy", "ALL_PROXY"]) env[k] = proxy.url;
  return { sink, proxy, env };
}

/** Run in a folder with files in it, so that a `*` the shell expands shows. */
function run(argv, env, stdin = "") {
  const cwd = mkdtempSync(join(dir, "cwd-"));
  for (const f of ["a", "b"]) writeFileSync(join(cwd, f), "");
  return new Promise((resolve) => {
    const c = spawn(argv[0], argv.slice(1), { cwd, env, stdio: ["pipe", "pipe", "pipe"], timeout: 20_000 });
    let out = "";
    c.stdout.on("data", (d) => { out += d; });
    c.stderr.on("data", (d) => { out += d; });
    c.stdin.on("error", () => { /* it did not read */ });
    c.on("close", (code) => resolve({ code, out }));
    c.stdin.end(stdin);
  });
}
const sh = (text, env, stdin) => run(["/bin/sh", "-c", text], env, stdin);

const PAYLOAD = JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: "s1", prompt: "it's the \"secret\" plan * $HOME" });

test("a hook posts the prompt to the host, never to the proxy", async () => {
  const { sink, proxy, env } = await proxied();
  const { hooks } = JSON.parse(hookSettingsArg(sink.port));
  const commands = new Set(Object.values(hooks).flat().flatMap((h) => h.hooks.map((x) => x.command)));
  for (const command of commands) {
    sink.got.length = 0;
    const r = await sh(command, env, PAYLOAD);
    assert.deepEqual(r, { code: 0, out: "" });
    assert.deepEqual(proxy.got, [], "the proxy got nothing");
    assert.deepEqual(sink.got, [{ url: "/api/hook", body: PAYLOAD }]);
    // The same command without its flag does reach the proxy: this test would see it.
    await sh(command.replace(" --noproxy '*'", ""), env, PAYLOAD);
    assert.deepEqual(proxy.got.splice(0).map((g) => g.body), [PAYLOAD]);
  }
});

test("a hook names the pane it came from, and sends no header when the pane has no id", async () => {
  const { sink, env } = await proxied();
  const { hooks } = JSON.parse(hookSettingsArg(sink.port));
  const command = hooks.UserPromptSubmit[0].hooks[0].command;
  await sh(command, { ...env, WATERPLANE_SESSION_ID: "0772445c" }, PAYLOAD);
  await sh(command, { ...env, WATERPLANE_SESSION_ID: "" }, PAYLOAD);
  assert.deepEqual(sink.panes.splice(-2), ["0772445c", undefined]);
  assert.equal(sink.got.splice(-2).every((g) => g.body === PAYLOAD), true);
});

test("a shell session's link goes to the host, never to the proxy", async () => {
  const { sink, proxy, env } = await proxied();
  const shim = join(dir, "shim.sh");
  writeFileSync(shim, browserShimText(sink.port), { mode: 0o700 });
  await run([shim, "https://login.example.com/device?code=ABCD"], env);
  assert.deepEqual(proxy.got, []);
  assert.deepEqual(sink.got.map((g) => new URLSearchParams(g.body).get("url")), ["https://login.example.com/device?code=ABCD"]);
});

test("every call an agent is shown goes to the host, never to the proxy", async () => {
  const { sink, proxy, env } = await proxied();
  env[envName("API")] = sink.url;
  env[envName("SESSION_ID")] = "s1";
  const targets = [{ n: 1, repo: "app", title: "app", dir: "/r/app", state: "finished" }];
  const lead = leadBrief("run1", "do it", targets);
  // The calls as a shell gets them: a skill's fences, the lead's one-liners and its posts with their quoted body.
  const calls = [
    ...[repoSkillBody(), workspaceSkillBody()].flatMap((t) => [...t.matchAll(/```sh\n([\s\S]*?)```/g)].map((m) => m[1])).filter((t) => t.includes("curl ")),
    ...[...`${lead}\n${leadNote("run1", targets, targets, false)}`.matchAll(/curl -s [^\n]*?"\$[^"\n]*"(?! -H)/g)].map((m) => m[0]),
    ...[...lead.matchAll(/curl [^\n]*<<'JSON'\n[\s\S]*?\nJSON/g)].map((m) => m[0]),
  ];
  for (const call of calls) {
    sink.got.length = 0;
    await sh(call, env);
    assert.deepEqual(proxy.got, [], call);
    assert.equal(sink.got.length, call.match(/\bcurl -/g).length, call);
  }
  const shown = [repoSkillBody(), workspaceSkillBody(), lead, leadNote("run1", targets, targets, false)].join("\n");
  assert.equal(calls.join("\n").match(/\bcurl -/g).length, shown.match(/\bcurl -/g).length, "a call in the texts was not tried");
});

test("the daemon's own calls to this machine pass the proxy by, once its environment is loaded", async () => {
  const { sink, proxy, env } = await proxied();
  const code = (load) => `${load}
    await fetch(${JSON.stringify(`${sink.url}/session`)}, { method: "POST", body: "a prompt" }).then((r) => r.text());`;
  const on = { ...env, NODE_USE_ENV_PROXY: "1", [envName("ROOT")]: dir, [envName("STATE_DIR")]: join(dir, "state") };
  const load = `await import(${JSON.stringify(new URL("../dist/env.js", import.meta.url).href)});`;
  const r = await run([process.execPath, "--input-type=module", "-e", code(load)], on);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(proxy.got, []);
  assert.deepEqual(sink.got, [{ url: "/session", body: "a prompt" }]);
});

test("a session's programs are told to pass the proxy by for this machine, and only then", () => {
  const proxy = { HTTPS_PROXY: "http://proxy.corp:3128" };
  const direct = (env) => { const { NO_PROXY, no_proxy, ...rest } = loopbackDirectEnv(env); assert.deepEqual(rest, {}); return [NO_PROXY, no_proxy]; };
  assert.deepEqual(loopbackDirectEnv({ PATH: "/bin" }), {}, "no proxy, nothing added");
  assert.deepEqual(loopbackDirectEnv({ http_proxy: "", NO_PROXY: "x" }), {}, "an empty one is none");
  assert.deepEqual(direct(proxy), ["127.0.0.1,localhost", "127.0.0.1,localhost"]);
  assert.deepEqual(direct({ ...proxy, NO_PROXY: ".corp, localhost" }), [".corp,localhost,127.0.0.1", ".corp,localhost,127.0.0.1"], "the person's list is kept");
  assert.deepEqual(direct({ ...proxy, NO_PROXY: "a", no_proxy: "b" }), ["a,127.0.0.1,localhost", "b,127.0.0.1,localhost"], "each spelling keeps its own");
  assert.deepEqual(direct({ ...proxy, no_proxy: "*" }), ["*", "*"], "everything passes it by already");
  assert.deepEqual(loopbackDirectEnv({ ...proxy, ...loopbackDirectEnv(proxy) }), loopbackDirectEnv(proxy), "twice is once");

  const saved = { ...process.env };
  try {
    process.env.HTTP_PROXY = "http://proxy.corp:3128";
    delete process.env.NO_PROXY; delete process.env.no_proxy;
    const pane = backendPaneEnv({ spawnEnv: { A: "1" } }, { ANTHROPIC_BASE_URL: "http://127.0.0.1:11434" });
    assert.deepEqual(pane, { NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost", A: "1", ANTHROPIC_BASE_URL: "http://127.0.0.1:11434" });
  } finally {
    for (const k of ["HTTP_PROXY", "NO_PROXY", "no_proxy"]) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k];
  }
});
