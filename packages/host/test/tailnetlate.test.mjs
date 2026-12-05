/**
 * A Tailscale IP that answers only after boot is adopted and bound, without a restart (net.ts `tailscaleIp` is
 * the only evidence of one, and its CLI can fail for a while: WSL interop off, tailscaled starting).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { watchTailnetIp, adoptLateTailnet } from "../dist/net.js";

const until = async (cond, ms = 2000) => { const t = Date.now(); while (!cond() && Date.now() - t < ms) await new Promise((r) => setTimeout(r, 5)); };

test("asks again until the address answers, then adopts it once and binds what adoption returns", async () => {
  let asks = 0; const adopted = []; const bound = [];
  watchTailnetIp(
    async () => (++asks < 3 ? null : "100.64.0.9"),
    async (ip) => { adopted.push(ip); return [ip]; },
    (h) => bound.push(h),
    { firstMs: 5, maxMs: 10 },
  );
  await until(() => bound.length > 0);
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(adopted, ["100.64.0.9"]);
  assert.deepEqual(bound, ["100.64.0.9"]);
  assert.equal(asks, 3, "it stops asking once adopted");
});

test("a failing CLI or a failing adoption is asked again, never fatal; stop() ends the watch", async () => {
  let asks = 0; let adoptions = 0; const bound = [];
  const stop = watchTailnetIp(
    async () => { if (++asks === 1) throw new Error("tailscale.exe: Exec format error"); return "100.64.0.9"; },
    async (ip) => { if (++adoptions === 1) throw new Error("origins"); return [ip]; },
    (h) => bound.push(h),
    { firstMs: 5, maxMs: 10 },
  );
  await until(() => bound.length > 0);
  assert.deepEqual(bound, ["100.64.0.9"]);
  assert.equal(adoptions, 2);
  stop();
  let n = 0;
  const stop2 = watchTailnetIp(async () => { n++; return null; }, async () => [], () => {}, { firstMs: 5, maxMs: 10 });
  stop2();
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(n, 0, "a stopped watch never asks");
});

test("adopting a late IP sets the bound IP and state first, re-arms origins, then returns the new binds and the peer address", async () => {
  const log = [];
  const added = await adoptLateTailnet("100.64.0.9", {
    setBoundTailnetIp: (ip) => log.push(`bound ${ip}`),
    remember: (ip) => log.push(`remember ${ip}`),
    configureOrigins: async (ip) => { await new Promise((r) => setTimeout(r, 5)); log.push(`origins ${ip}`); },
    plan: (ip) => { log.push(`plan ${ip}`); return { added: [ip], bound: true }; },
    setPeerSelfAddr: (a) => log.push(`peer ${a}`),
    port: 8770,
  });
  assert.deepEqual(added, ["100.64.0.9"]);
  assert.deepEqual(log, ["bound 100.64.0.9", "remember 100.64.0.9", "origins 100.64.0.9", "plan 100.64.0.9", "peer 100.64.0.9:8770"]);
});

test("a late IP the plan does not bind (HOST knob) gives no peer address", async () => {
  let peer = "unset";
  const added = await adoptLateTailnet("100.64.0.9", {
    setBoundTailnetIp() {}, remember() {}, configureOrigins: async () => {},
    plan: () => ({ added: [], bound: false }), setPeerSelfAddr: (a) => { peer = a; }, port: 8770,
  });
  assert.deepEqual(added, []);
  assert.equal(peer, null);
});

// The glue no helper test can see (main.ts → server/listen.ts + server/bind.ts since W1, 2026-12-03): pin that it starts the watch and hands it the real collaborators.
test("main.ts starts the late-bind watch with the real collaborators and shares one welcome payload", () => {
  const src = readFileSync(new URL("../src/server/listen.ts", import.meta.url), "utf8");
  const bindSrc = readFileSync(new URL("../src/server/bind.ts", import.meta.url), "utf8");
  const at = src.indexOf("if (!a.ip && !a.doctor) watchTailnetIp(");
  assert.ok(at > 0, "the watch is started when boot found no Tailscale IP, never in the doctor");
  const call = src.slice(at);
  assert.match(call, /adoptLateTailnet\(found,/);
  for (const piece of ["setBoundTailnetIp,", "learnNames()", "addedBinds(", "setPeerSelfAddr", "listenWithRetry(", "welcomeNet.ip = f", "watchMagicDns()"]) assert.ok(call.includes(piece), `late-bind glue keeps ${piece}`);
  const learn = bindSrc.slice(bindSrc.indexOf("const learnNames = async"), bindSrc.indexOf("const watchMagicDns"));
  for (const piece of ["Object.assign(welcomeNet", "tsDns: dns", "httpsUrl: serveUrl", "configureOrigins("]) assert.ok(learn.includes(piece), `learnNames keeps ${piece}`);
  assert.match(src, /wireWsConnections\(wss, arming\.welcomeNet\)/, "every server reads the one shared welcome payload");
  const main = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  assert.match(main, /listenAll\(/, "main.ts hands the listen step the plan and the arming");
});
