// Pairing through a live host (`pair.ts`), bound on loopback. Pins what needs the served router:
// mint's response, the landing page's headers, the APK route streaming the <ENV>_APK_PATH fixture
// with the Android content type, a redeemed token working as a Bearer, a Funnel request refused at
// mint, and the login rate limit. Code lifetime, single use, the no-password and error answers and
// the landing page's content are pinned in `packages/host/test/pairing.test.mjs` and `pairpake.test.mjs`.
import "./lib-tmuxiso.mjs"; // tmux in a socket dir of its own, killed on exit
import { spawn } from "node:child_process";
import { request as httpRequest } from "node:http";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { bootWait } from "./lib-e2e.mjs";
import { E, PAIR_SCHEME, SLUG, rootEnv } from "./lib-brand.mjs";

const PORT = 8814;
const ROOT = mkdtempSync(join(tmpdir(), `${SLUG}-root-`));
const APK = join(mkdtempSync(join(tmpdir(), `${SLUG}-apk-`)), "fixture.apk");
const APK_BYTES = Buffer.from("PK\u0003\u0004 not really an apk, but bytes " + "x".repeat(4096));
writeFileSync(APK, APK_BYTES);
const env = {
  ...process.env,
  [E.PREFLIGHT]: "0",
  [E.PORT]: String(PORT),
  ...rootEnv(ROOT),
  [E.HOST]: "127.0.0.1",
  [E.APK_PATH]: APK,
  [E.CLAUDE_BIN]: process.cwd() + "/scripts/claude-stub.sh",
};
delete env[E.ALLOW_PUBLIC];

let failed = false;
const check = (cond, label) => { console.log(`${cond ? "PASS" : "FAIL"}: ${label}`); if (!cond) failed = true; };
const host = spawn("node", ["packages/host/dist/main.js"], { env, stdio: ["ignore", "pipe", "pipe"] });
host.stderr.on("data", (d) => process.stderr.write("[host] " + d));
const finish = async () => {
  await new Promise((r) => { if (host.exitCode !== null || host.signalCode !== null) return r(); host.once("exit", r); host.kill(); });
  process.exit(failed ? 1 : 0);
};

const B = `http://127.0.0.1:${PORT}`;
async function api(path, { method = "GET", headers = {}, body } = {}) {
  const r = await fetch(B + path, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await r.json(); } catch { /* not json */ }
  return { status: r.status, headers: r.headers, json };
}
const mint = () => api("/api/pair/mint", { method: "POST" });
const redeem = (code, deviceName = "e2e phone") => api("/api/pair/redeem", { method: "POST", body: { code, deviceName } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

bootWait(PORT, 600, async () => {
  try {
    // ── mint, as served ──
    const m0 = await mint();
    check(m0.status === 200 && /^[2-9A-HJ-NP-Z]{8}$/.test(m0.json?.code ?? ""), "mint answers an 8-character code");
    check(m0.json?.landingUrl?.endsWith(`/pair/${m0.json.code}`) && m0.json?.deepLink?.startsWith(`${PAIR_SCHEME}://pair?u=`), "mint carries the landing URL and the deep link");
    check(m0.headers.get("cache-control") === "no-store", "mint is not cacheable");

    // ── set the password from the trusted path, as Settings does ──
    const mgr = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    await new Promise((r) => mgr.once("open", r));
    mgr.send(JSON.stringify({ t: "auth.set", password: "e2e-pair-password" }));
    await sleep(300);
    mgr.close();
    const old = await redeem(m0.json.code);
    check(old.status === 410 && !old.json?.token, "R-security-041: a code made before the password was set pairs nothing after it");

    // ── a token request let in before a password change, whose body arrives after it ──
    const late = await new Promise((done, fail) => {
      const req = httpRequest(`${B}/api/auth/token`, { method: "POST", headers: { "content-type": "application/json", "transfer-encoding": "chunked" } }, (r) => {
        let s = ""; r.on("data", (d) => { s += d; }); r.on("end", () => done({ status: r.statusCode, body: s }));
      });
      req.on("error", fail);
      req.write("{");
      sleep(200).then(async () => {
        const w = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
        await new Promise((r) => w.once("open", r));
        w.send(JSON.stringify({ t: "auth.set", password: "e2e-pair-password" }));
        await sleep(300);
        w.close();
        req.end('"deviceName":"late"}');
      }).catch(fail);
    });
    check(late.status === 401 && !/"token"/.test(late.body), "R-security-041: a token request under way when the password changes gets no token");

    const m1 = await mint();
    const code = m1.json?.code;
    const page = await fetch(`${B}/pair/${code}`);
    const html = await page.text();
    check(page.status === 200, "landing page is 200");
    check(page.headers.get("x-frame-options") === "DENY" && /default-src 'none'/.test(page.headers.get("content-security-policy") ?? ""), "landing carries the security headers");
    check(page.headers.get("cache-control") === "no-store", "landing is not cacheable");
    check(html.includes(`/pair/${code}/apk`), "landing offers the APK");

    const apk = await fetch(`${B}/pair/${code}/apk`);
    const bytes = Buffer.from(await apk.arrayBuffer());
    check(apk.status === 200 && apk.headers.get("content-type") === "application/vnd.android.package-archive", "APK route streams with the Android content type");
    check(new RegExp(`attachment; filename="${SLUG}-\\d{8}-\\d{4}\\.apk"`).test(apk.headers.get("content-disposition") ?? ""), "APK carries a dated file name");
    check(bytes.equals(APK_BYTES), "APK bytes are the APK_PATH fixture");

    const r1 = await redeem(code);
    check(r1.status === 200 && typeof r1.json?.token === "string" && typeof r1.json?.deviceId === "string", "redeem after a password hands out a token");
    const list = await api("/api/devices", { headers: { authorization: `Bearer ${r1.json.token}` } });
    const cur = list.json?.devices?.find((d) => d.current);
    check(cur?.id === r1.json.deviceId && cur?.name === "e2e phone", "the token works as a Bearer (its device row is current, named)");

    // ── L2: a funnel request (public internet via the serve proxy) is never loopback-trusted ──
    const fm = await api("/api/pair/mint", { method: "POST", headers: { "tailscale-funnel-request": "?1", "x-forwarded-for": "203.0.113.9" } });
    check(fm.status === 401 || fm.status === 403, "a Tailscale-Funnel-Request mint is refused (needs a token / cannot manage)");

    // ── M2: password login is rate-limited before the hash is checked ──
    const codes = [];
    for (let i = 0; i < 16; i++) codes.push((await api("/api/auth/login", { method: "POST", body: { password: "wrong-" + i } })).status);
    const lr = await api("/api/auth/login", { method: "POST", body: { password: "wrong-x" } });
    check(codes.includes(401) && lr.status === 429 && Number(lr.headers.get("retry-after")) >= 1, "a login flood is answered 429 with retry-after");
  } catch (e) {
    console.error(e);
    failed = true;
  }
  await finish();
});
