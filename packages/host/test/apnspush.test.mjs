/**
 * APNs, the iOS shell's push (`apnspush.ts`): the registration check, the provider JWT, the payload
 * translation and its 4096-byte budget, the refusal rule, dedupe, and the fan-out from
 * `PushManager.notify`. No network: `apnsTransport.send` is stood in for, and the key is a throwaway
 * P-256 pair made here.
 *
 *     node --test packages/host/test/apnspush.test.mjs
 */
import { test, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateKeyPairSync, verify } from "node:crypto";
import * as apns from "../dist/apnspush.js";
import { PushManager } from "../dist/webpush.js";
import { pushTransport } from "../dist/pushsend.js";

const { ApnsManager, apnsTransport } = apns;
const dirs = [];
const realSend = apnsTransport.send;
const realWebSend = pushTransport.sendNotification;
const realWarn = console.warn;
const realLog = console.log;
after(() => {
  apnsTransport.send = realSend; pushTransport.sendNotification = realWebSend;
  console.warn = realWarn; console.log = realLog;
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

let warned, logged;
beforeEach(() => {
  warned = []; logged = [];
  console.warn = (...a) => warned.push(a.join(" "));
  console.log = (...a) => logged.push(a.join(" "));
});

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const PEM = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
const config = { config: { keyId: "ABCDE12345", teamId: "TEAM123456", topic: "dev.waterplane.app", key: privateKey } };
const TOKEN = "a1".repeat(32);
const TOKEN2 = "b2".repeat(32);
const tmp = () => { const d = mkdtempSync(join(tmpdir(), "apns-")); dirs.push(d); return d; };
const reg = (over = {}) => apns.parseApnsRegistration({ kind: "apns", token: TOKEN, bundleId: "dev.waterplane.app", env: "production", ...over }, 1000);
const item = { id: "i1", kind: "question", ts: 5, title: "Needs a yes", body: "Session wants to run rm", level: "attention", sessionId: "ab12cd34" };

test("a registration is checked field by field, and a bad one says which", () => {
  assert.deepEqual(reg(), { kind: "apns", token: TOKEN, bundleId: "dev.waterplane.app", env: "production", at: 1000 });
  assert.equal(reg({ token: TOKEN.toUpperCase() }).token, TOKEN, "hex is lower-cased");
  assert.equal(reg({ hostId: "h0st42" }).hostId, "h0st42");
  for (const [over, word] of [
    [{ token: "xyz" }, "token"], [{ token: "ab".repeat(10) }, "token"], [{ token: 7 }, "token"],
    [{ bundleId: "noDots" }, "bundleId"], [{ bundleId: "a.b/../c" }, "bundleId"],
    [{ env: "staging" }, "env"], [{ hostId: "Not An Id!" }, "hostId"], [{ kind: "web" }, "kind"],
  ]) assert.match(reg(over).error ?? "", new RegExp(word), JSON.stringify(over));
});

test("the config is all four knobs or off with a sentence naming the missing ones, never a value", () => {
  const knobs = { APNS_KEY_FILE: "/k.p8", APNS_KEY_ID: "ABCDE12345", APNS_TEAM_ID: "TEAM123456", APNS_TOPIC: "dev.waterplane.app" };
  const ok = apns.apnsConfigFrom((k) => knobs[k], () => PEM);
  assert.ok("config" in ok && ok.config.topic === "dev.waterplane.app");
  assert.match(apns.apnsConfigFrom(() => undefined, () => PEM).off, /no APNs key/);
  assert.match(apns.apnsConfigFrom((k) => (k === "APNS_TEAM_ID" ? undefined : knobs[k]), () => PEM).off, /WATERPLANE_APNS_TEAM_ID not set/);
  assert.match(apns.apnsConfigFrom((k) => knobs[k], () => { throw Object.assign(new Error("x"), { code: "ENOENT" }); }).off, /could not be read \(ENOENT\)/);
  assert.match(apns.apnsConfigFrom((k) => knobs[k], () => "not a pem").off, /not a private key/);
  const rsa = generateKeyPairSync("rsa", { modulusLength: 1024 }).privateKey.export({ format: "pem", type: "pkcs8" }).toString();
  assert.match(apns.apnsConfigFrom((k) => knobs[k], () => rsa).off, /not a P-256 key/);
  assert.match(apns.apnsConfigFrom((k) => (k === "APNS_KEY_ID" ? "short" : knobs[k]), () => PEM).off, /KEY_ID/);
  const off = apns.apnsConfigFrom((k) => knobs[k], () => "-----BEGIN PRIVATE KEY-----\nsecretbytes\n-----END PRIVATE KEY-----");
  assert.doesNotMatch(off.off, /secretbytes/);
});

test("the provider JWT is ES256 with kid, iss = team and iat in seconds, and verifies", () => {
  const jwt = apns.apnsJwt(config.config, 1_700_000_000_123);
  const [h, c, s] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url")), { alg: "ES256", kid: "ABCDE12345" });
  assert.deepEqual(JSON.parse(Buffer.from(c, "base64url")), { iss: "TEAM123456", iat: 1_700_000_000 });
  const sig = Buffer.from(s, "base64url");
  assert.equal(sig.length, 64, "raw r||s, not DER");
  assert.ok(verify("sha256", Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, sig));
});

test("the tap target is Android's: session, else plugin:<id>, else notif:<item>, wrapped host:<id>|", () => {
  assert.equal(apns.apnsTarget(item), "ab12cd34");
  assert.equal(apns.apnsTarget(item, "h0st42"), "host:h0st42|ab12cd34");
  assert.equal(apns.apnsTarget({ ...item, sessionId: undefined, plugin: "vault" }), "plugin:vault");
  const notif = apns.apnsTarget({ ...item, sessionId: undefined, pull: "p1" });
  assert.ok(notif.startsWith("notif:"));
  const back = JSON.parse(notif.slice("notif:".length));
  assert.equal(back.id, "i1"); assert.equal(back.title, "Needs a yes");
  assert.equal(back.body, undefined, "the words are in the alert"); assert.equal(back.pull, undefined);
  assert.equal(apns.apnsTarget({ title: "t", body: "b" }), null);
  assert.equal(apns.apnsTarget({ title: "t", body: "b" }, "h0st42"), "host:h0st42|");
  assert.equal(apns.apnsTarget(item, "BAD ID"), "ab12cd34", "a host id that is not one is not wrapped");
});

test("the payload is aps.alert + sound for attention + thread-id + wp.target, and fits 4096 bytes", () => {
  const { text } = apns.apnsBody(item, "h0st42");
  const b = JSON.parse(text);
  assert.deepEqual(b.aps, { alert: { title: "Needs a yes", body: "Session wants to run rm" }, sound: "default", "thread-id": "ab12cd34" });
  assert.equal(b.wp.target, "host:h0st42|ab12cd34");
  const info = JSON.parse(apns.apnsBody({ ...item, level: "info" }).text);
  assert.equal(info.aps.sound, undefined, "information is silent");
  const huge = { ...item, sessionId: undefined, body: "é".repeat(5000), key: "k".repeat(2000), file: { repoId: "r", relPath: "x/".repeat(900), name: "n", size: 1 } };
  const fit = apns.apnsBody(huge, "h0st42");
  assert.ok(Buffer.byteLength(fit.text, "utf8") <= apns.APNS_LIMIT, `${Buffer.byteLength(fit.text, "utf8")} bytes`);
  const hb = JSON.parse(fit.text);
  assert.ok(hb.aps.alert.body.endsWith("…"), "the words are cut");
  assert.ok(hb.wp.target.startsWith("host:h0st42|notif:"), "the tap still names the item");
});

test("the refusal rule: dead tokens go, key/topic problems are kept and said, the rest is transient", () => {
  assert.equal(apns.apnsRefusal(410, "Unregistered"), "gone");
  assert.equal(apns.apnsRefusal(400, "BadDeviceToken"), "gone");
  assert.equal(apns.apnsRefusal(400, "DeviceTokenNotForTopic"), "gone");
  assert.equal(apns.apnsRefusal(403, "ExpiredProviderToken"), "provider-token");
  assert.equal(apns.apnsRefusal(403, "InvalidProviderToken"), "provider-token");
  assert.equal(apns.apnsRefusal(400, "TopicDisallowed"), "config");
  assert.equal(apns.apnsRefusal(403, "BadCertificate"), "config");
  for (const [s, r] of [[429, "TooManyRequests"], [500, "InternalServerError"], [503, undefined], [413, "PayloadTooLarge"], [undefined, undefined]])
    assert.equal(apns.apnsRefusal(s, r), "transient", `${s} ${r}`);
});

test("registrations dedupe by token, cap at APNS_MAX_SUBS, survive a restart, and say whether this desktop sends", () => {
  const d = tmp();
  const m = new ApnsManager(d, { config });
  assert.deepEqual(m.register(reg()), { ok: true, sending: true });
  assert.deepEqual(m.register({ ...reg(), hostId: "h0st42" }), { ok: true, sending: true });
  assert.equal(m.count, 1, "the same token twice is one row");
  assert.equal(new ApnsManager(d, { config }).count, 1, "persisted");
  for (let i = 0; i < apns.APNS_MAX_SUBS + 5; i++) m.register({ ...reg(), token: i.toString(16).padStart(64, "c"), at: 2000 + i });
  assert.equal(m.count, apns.APNS_MAX_SUBS);
  m.unregister(TOKEN.toUpperCase());
  const other = m.register({ ...reg(), bundleId: "com.other.app" });
  assert.equal(other.sending, false); assert.match(other.why, /another app/);
  const off = new ApnsManager(tmp(), { config: { off: "no APNs key is set up on this desktop" } });
  const r = off.register(reg());
  assert.equal(r.sending, false); assert.match(r.why, /APNs is off/);
  assert.ok(logged.some((l) => /APNs is off: no APNs key/.test(l)), "off is said in the log");
});

test("a notify sends one alert per phone with the APNs headers, never logs a whole token, and drops a dead one", async () => {
  const sent = [];
  apnsTransport.send = async (_pool, origin, token, headers, body) => {
    sent.push({ origin, token, headers, body });
    if (token === TOKEN2) throw new apns.ApnsRefused(410, "Unregistered");
  };
  let now = 1_700_000_000_000;
  const d = tmp();
  const m = new ApnsManager(d, { config, now: () => now });
  m.register({ ...reg(), hostId: "h0st42" });
  m.register({ ...reg(), token: TOKEN2, env: "sandbox" });
  await m.notify(item);
  assert.equal(sent.length, 2);
  const a = sent.find((s) => s.token === TOKEN);
  assert.equal(a.origin, "https://api.push.apple.com");
  assert.equal(sent.find((s) => s.token === TOKEN2).origin, "https://api.sandbox.push.apple.com");
  assert.equal(a.headers["apns-topic"], "dev.waterplane.app");
  assert.equal(a.headers["apns-push-type"], "alert");
  assert.equal(a.headers["apns-priority"], "10");
  assert.equal(a.headers["apns-expiration"], String(1_700_000_000 + 2_419_200));
  assert.match(a.headers.authorization, /^bearer [\w-]+\.[\w-]+\.[\w-]+$/);
  assert.equal(JSON.parse(a.body).wp.target, "host:h0st42|ab12cd34");
  assert.equal(m.count, 1, "the Unregistered token is dropped");
  assert.ok(!warned.join("\n").includes(TOKEN2), "no whole token in a log line");
  assert.ok(warned.some((w) => w.includes(TOKEN2.slice(-6))));
  // The JWT is reused inside 50 min and re-minted after.
  const first = a.headers.authorization;
  sent.length = 0; now += 10 * 60_000; await m.notify(item);
  assert.equal(sent[0].headers.authorization, first);
  sent.length = 0; now += 45 * 60_000; await m.notify(item);
  assert.notEqual(sent[0].headers.authorization, first);
  assert.equal(new ApnsManager(d, { config }).count, 1, "the drop is saved");
});

test("a transient or key refusal keeps the phone, is said once per hour, and is never retried in the notify", async () => {
  let calls = 0;
  apnsTransport.send = async () => { calls++; throw new apns.ApnsRefused(403, "TopicDisallowed"); };
  const m = new ApnsManager(tmp(), { config });
  m.register(reg());
  await m.notify(item); await m.notify(item);
  assert.equal(calls, 2, "one try per notify");
  assert.equal(m.count, 1);
  assert.equal(warned.filter((w) => /TopicDisallowed/.test(w)).length, 1, "logged once");
  apnsTransport.send = async () => { throw Object.assign(new Error("connect ECONNREFUSED 17.0.0.1:443"), { code: "ECONNREFUSED" }); };
  await m.notify(item);
  assert.equal(m.count, 1);
});

test("APNs off sends nothing and never throws", async () => {
  apnsTransport.send = async () => { throw new Error("must not be called"); };
  const m = new ApnsManager(tmp(), { config: { off: "x" } });
  m.register(reg());
  await m.notify(item);
});

test("PushManager.notify reaches APNs too, with no Web Push subscriber at all", async () => {
  const sent = [];
  apnsTransport.send = async (_p, _o, token, _h, body) => { sent.push({ token, body }); };
  pushTransport.sendNotification = async () => { throw new Error("no web subs here"); };
  const d = tmp();
  const am = new ApnsManager(d, { config });
  const pm = new PushManager(d, { apns: am });
  am.register(reg());
  await pm.notify(item);
  assert.equal(sent.length, 1);
  assert.equal(JSON.parse(sent[0].body).aps.alert.title, "Needs a yes");
});

test("the collapse id is the tag when it is plain ASCII under 64 bytes, else a hex digest — never CR, LF, NUL or non-latin1", () => {
  assert.equal(apns.apnsCollapseId("build:waterplane"), "build:waterplane");
  assert.equal(apns.apnsCollapseId(undefined), undefined);
  assert.equal(apns.apnsCollapseId(""), undefined);
  for (const bad of ["a\r\nx-evil: 1", "nul\0tag", "naïve", "日本語", "has space", "x".repeat(65)]) {
    const id = apns.apnsCollapseId(bad);
    assert.match(id, /^[0-9a-f]{64}$/, JSON.stringify(bad));
    assert.equal(apns.apnsCollapseId(bad), id, "same tag, same id");
  }
});

test("a notify sends the safe collapse id, and `pull` alone is not priority 10", async () => {
  const sent = [];
  apnsTransport.send = async (_p, _o, _t, headers) => { sent.push(headers); };
  const m = new ApnsManager(tmp(), { config });
  m.register(reg());
  await m.notify({ ...item, level: "info", pull: "p1", tag: "art\r\nfoo" });
  assert.equal(sent[0]["apns-priority"], "5");
  assert.match(sent[0]["apns-collapse-id"], /^[0-9a-f]{64}$/);
});

test("PushManager.notify with alert:false (pull-only transport) never reaches an iPhone", async () => {
  const sent = [];
  apnsTransport.send = async (_p, _o, token) => { sent.push(token); };
  pushTransport.sendNotification = async () => {};
  const d = tmp();
  const am = new ApnsManager(d, { config });
  const pm = new PushManager(d, { apns: am });
  am.register(reg());
  await pm.notify({ ...item, level: "info", pull: "p1" }, { alert: false });
  assert.equal(sent.length, 0);
  await pm.notify({ ...item, level: "info", pull: "p1" });
  assert.equal(sent.length, 1, "a person-facing payload that also carries pull still goes");
});

test("a registration bound to a device goes when that device is revoked, cleared or no longer known", async () => {
  const { DeviceLedger } = await import("../dist/deviceledger.js");
  const sent = [];
  apnsTransport.send = async (_p, _o, token) => { sent.push(token); };
  const d = tmp();
  const m = new ApnsManager(d, { config });
  // The revoke path (POST /api/devices/revoke, sign-out, a password change): the ledger tells
  // its listeners which ids went, as main.ts wires it.
  const ledger = new DeviceLedger(tmp());
  const a = ledger.mint("iPhone", "tailscale").row;
  const c = ledger.mint("iPad", "tailscale").row;
  ledger.onRemoved((ids) => m.dropDevices(ids));
  m.register({ ...reg(), deviceId: a.id });
  m.register({ ...reg(), token: TOKEN2 });
  assert.equal(m.count, 2);
  ledger.revoke("no-such-device");
  assert.equal(m.count, 2, "nothing revoked, nothing dropped");
  ledger.revoke(a.id);
  assert.equal(m.count, 1, "the revoked device's registration is gone");
  assert.equal(new ApnsManager(d, { config }).count, 1, "and the drop is saved");
  // A device that vanished any other way (expired, a restart with a changed ledger): dropped at the next notify.
  m.register({ ...reg(), deviceId: "dev-b" });
  m.setDeviceCheck((id) => id !== "dev-b");
  await m.notify(item);
  assert.equal(m.count, 1);
  assert.deepEqual(sent, [TOKEN2], "no alert to the gone device; an unbound registration still gets one");
  // A password change clears every device: every bound registration goes.
  m.register({ ...reg(), deviceId: c.id });
  ledger.clear();
  assert.equal(m.count, 1);
});

test("a send to a peer that accepts TCP and never answers times out, and the connection is destroyed and leaves the pool", async () => {
  const net = await import("node:net");
  const sockets = [];
  const server = net.createServer((s) => { sockets.push(s); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `https://127.0.0.1:${server.address().port}`;
  const pool = new apns.ApnsPool();
  try {
    const session = pool.get(origin);
    session.on("error", () => {});
    await assert.rejects(realSend(pool, origin, TOKEN, {}, "{}", 150), (e) => e.code === "ETIMEDOUT");
    assert.equal(pool.has(origin), false, "dropped from the pool");
    assert.equal(session.destroyed, true, "the dead connection is destroyed, never reused");
    assert.notEqual(pool.get(origin), session, "the next send dials a fresh connection");
  } finally {
    pool.close();
    for (const s of sockets) s.destroy();
    server.close();
  }
});

test("PushManager.bindDevices (main.ts's wiring): revoking the device drops its iPhone registration", async () => {
  const { DeviceLedger } = await import("../dist/deviceledger.js");
  const d = tmp();
  const am = new ApnsManager(d, { config });
  const pm = new PushManager(d, { apns: am });
  const ledger = new DeviceLedger(tmp());
  const dev = ledger.mint("iPhone", "tailscale").row;
  am.register({ ...reg(), deviceId: dev.id });
  am.register({ ...reg(), token: TOKEN2, deviceId: "gone-before-boot" });
  pm.bindDevices(ledger);
  await pm.apns;
  assert.equal(am.count, 1, "a registration whose device is already gone goes at bind");
  ledger.revoke(dev.id);
  assert.equal(am.count, 0);
});
