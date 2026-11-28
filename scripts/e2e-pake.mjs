// PAKE pairing through a live host (`pair.ts`, `pairpake.ts`): temp root, real HTTP, node playing
// the phone with the same `shared/pake` a phone runs. Pins what needs the served router: mint →
// `start` → `finish` carrying no `Authorization` → the seal opens → the token works as a Bearer on a
// real route. The refusals (no password, no codes, wrong code, bad group element, replay, spent code),
// the commitment and the seal's contents are pinned in `packages/host/test/pairpake.test.mjs`.
import "./lib-tmuxiso.mjs"; // tmux in a socket dir of its own, killed on exit
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { pakePhoneFinish, pakePhoneOpen, pakePhoneStart } from "../packages/shared/dist/index.js";
import { bootWait } from "./lib-e2e.mjs";
import { watchdog } from "./lib-watchdog.mjs";
import { E, SLUG, rootEnv } from "./lib-brand.mjs";

const PORT = 8964;
const B = `http://127.0.0.1:${PORT}`;
const ROOT = mkdtempSync(join(tmpdir(), `${SLUG}-root-`));
const env = {
  ...process.env,
  [E.PREFLIGHT]: "0",
  [E.PORT]: String(PORT),
  ...rootEnv(ROOT),
  [E.HOST]: "127.0.0.1",
  [E.CLAUDE_BIN]: process.cwd() + "/scripts/claude-stub.sh",
};
delete env[E.ALLOW_PUBLIC];

let failed = false;
const check = (cond, label) => { console.log(`${cond ? "PASS" : "FAIL"}: ${label}`); if (!cond) failed = true; };
const host = spawn("node", ["packages/host/dist/main.js"], { env, stdio: ["ignore", "pipe", "pipe"] });
host.stderr.on("data", (d) => process.stderr.write(d));
const finishUp = async () => {
  await new Promise((r) => { if (host.exitCode !== null || host.signalCode !== null) return r(); host.once("exit", r); host.kill(); });
  process.exit(failed ? 1 : 0);
};
watchdog(() => { console.error("FAIL: timed out"); failed = true; void finishUp(); });

async function post(path, body, headers = {}) {
  const r = await fetch(`${B}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
}

const mint = () => post("/api/pair/mint", {});

bootWait(PORT, 600, async () => {
  try {
    // From the trusted path, as Settings does.
    const mgr = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    await new Promise((r) => mgr.once("open", r));
    mgr.send(JSON.stringify({ t: "auth.set", password: "e2e-pake-password" }));
    for (let i = 0; i < 100; i++) {
      const st = await (await fetch(`${B}/api/auth/status`)).json();
      if (st.enabled) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    mgr.close();

    const m = await mint();
    const code = m.json.code;

    // ── The exchange ──
    const p = await pakePhoneStart(code);
    const s = await post("/api/pair/pake/start", p.request);
    check(s.status === 200 && typeof s.json.nh === "string" && s.json.yb.length === 1, "start answers nh and a share");
    const f = await pakePhoneFinish(p.state, s.json, { deviceName: "e2e phone" });
    const done = await post("/api/pair/pake/finish", f.request);
    check(done.status === 200 && typeof done.json?.seal === "string", "finish answers a seal, carrying no Authorization");
    check(done.json?.token === undefined, "the token is not outside the seal");
    const reply = await pakePhoneOpen(f.candidates, done.json.seal);
    check(reply?.ok === true && typeof reply.token === "string", "the seal opens and holds a token");
    check(typeof reply?.hostId === "string" && reply.lanIdentity?.hostId === reply.hostId && !!reply.lanIdentity?.secret, "the seal holds hostId and the LAN identity");

    // ── The token works ──
    const list = await fetch(`${B}/api/devices`, { headers: { authorization: `Bearer ${reply.token}` } });
    const devices = await list.json();
    const cur = devices?.devices?.find((d) => d.current);
    check(list.status === 200 && cur?.id === reply.deviceId && cur?.name === "e2e phone", "the token works as a Bearer, its row named from the box");
  } catch (e) {
    console.error(e);
    failed = true;
  }
  await finishUp();
});
