/**
 * The signed web bundle, phone side: the shared vector, the policy table of the
 * LAN security plan (section 5), and the words every refusal says. Keys are
 * generated per run with node's WebCrypto, the same API the WebView has.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import {
  ALLOWED_BEFORE, ASK_WORDS, DECLINED_WORDS, NATIVE_NO_SCREEN_LOCK, NATIVE_UNVERIFIED_REASON, REFUSAL_WORDS, REFUSED_NOTICE, TRUST_BUTTON, UNVERIFIED_FALLBACK, allowGoesWith, askOf,
  baseOfDial, decide, goodUpdateKey, nativeRefusal, readSigned, signatureOk, unbase64,
} from "./updateTrust.ts";
import { createUpdateTrust, dropSharedKeys } from "./updatePins.ts";
import { addHost, activeHostOf, readHosts, setHostPins, setHostUpdateKey, setHostUpdateNo } from "./hosts.ts";
import { sealedAsk } from "./pairRedeem.ts";
import { LS } from "./storage.ts";

const vector = JSON.parse(readFileSync(new URL("../../shared/test/fixtures/update-signature-vector.json", import.meta.url), "utf8"));
const JAVA = new URL("../../app/android/app/src/main/java/dev/waterplane/app/", import.meta.url);

const b64 = (bytes) => Buffer.from(bytes).toString("base64");

async function desktop() {
  const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const key = b64(new Uint8Array(await webcrypto.subtle.exportKey("spki", pair.publicKey)));
  const sign = async (body) => {
    const bytes = Buffer.from(typeof body === "string" ? body : JSON.stringify(body), "utf8");
    const sig = await webcrypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, bytes);
    return { signed: bytes.toString("base64"), sig: b64(new Uint8Array(sig)) };
  };
  return { key, sign };
}

const sha = "a".repeat(64);
const body = (over = {}) => ({
  v: 1, hostId: "abcd1234", buildId: "0123456789ab", gen: 5, total: 11,
  files: [{ path: "index.html", size: 11, sha256: sha }], ...over,
});
const facts = (over = {}) => ({ rowHostId: "abcd1234", pin: null, shell: null, offered: null, canLearn: true, ...over });

// ── the vector ───────────────────────────────────────────────────────────
test("the shared vector verifies, and its tampered case does not", async () => {
  assert.equal(await signatureOk(unbase64(vector.signed), vector.sig, vector.updateKey), true);
  assert.equal(await signatureOk(unbase64(vector.tampered.signed), vector.tampered.sig, vector.updateKey), false);
  assert.equal(goodUpdateKey(vector.updateKey), true);
  const b = readSigned(unbase64(vector.signed));
  assert.equal(b.gen, 1, "first signed gen is 1");
  assert.equal(b.hostId, "msu35b1c");
});

test("the same vector goes through the whole gate, tampered refused", async () => {
  const hostId = readSigned(unbase64(vector.signed)).hostId;
  const pin = { key: vector.updateKey, gen: 0 };
  const good = await decide(facts({ rowHostId: hostId, pin, signed: vector.signed, sig: vector.sig }));
  assert.equal(good.v, "good");
  const bad = await decide(facts({ rowHostId: hostId, pin, signed: vector.tampered.signed, sig: vector.tampered.sig }));
  assert.deepEqual(bad, { v: "refuse", why: "bad-signature" });
});

test("a signature of the wrong length or a junk key is a no, never a throw", async () => {
  const bytes = unbase64(vector.signed);
  assert.equal(await signatureOk(bytes, b64(new Uint8Array(70)), vector.updateKey), false);
  assert.equal(await signatureOk(bytes, undefined, vector.updateKey), false);
  assert.equal(await signatureOk(bytes, vector.sig, "AAAA"), false);
  assert.equal(await signatureOk(bytes, vector.sig, vector.updateKey, undefined), true);
});

test("goodUpdateKey takes only a P-256 SPKI", () => {
  assert.equal(goodUpdateKey("AAAA"), false);
  assert.equal(goodUpdateKey(undefined), false);
  assert.equal(goodUpdateKey(b64(new Uint8Array(91))), false);
});

test("base64 is the one strict spelling the native reader takes", () => {
  assert.equal(unbase64("QUJD\n"), null);
  assert.equal(unbase64("QUJ"), null);
  assert.equal(unbase64("QU-_"), null);
  assert.deepEqual([...unbase64("QUJD")], [65, 66, 67]);
});

// ── reading `signed` ─────────────────────────────────────────────────────
test("readSigned refuses what ShellBundleVerify.parse refuses", () => {
  const read = (o) => readSigned(Buffer.from(JSON.stringify(o)));
  assert.ok(read(body()));
  for (const [name, bad] of Object.entries({
    version: body({ v: 2 }),
    hostId: body({ hostId: "NOPE" }),
    buildId: body({ buildId: "xyz" }),
    gen: body({ gen: -1 }),
    "fractional gen": body({ gen: 1.5 }),
    "no files": body({ files: [], total: 0 }),
    "total off": body({ total: 12 }),
    "no index": body({ files: [{ path: "a.js", size: 11, sha256: sha }] }),
    "bad hash": body({ files: [{ path: "index.html", size: 11, sha256: "zz" }] }),
    climbing: body({ files: [{ path: "index.html", size: 5, sha256: sha }, { path: "../x", size: 6, sha256: sha }] }),
    repeated: body({ files: [{ path: "index.html", size: 5, sha256: sha }, { path: "index.html", size: 6, sha256: sha }] }),
  })) assert.equal(read(bad), null, name);
  assert.equal(readSigned(Buffer.from("not json")), null);
  assert.equal(readSigned(new Uint8Array([0xff, 0xfe])), null);
});

// ── the policy table ─────────────────────────────────────────────────────
test("no pin, unsigned: today's behaviour, on either APK", async () => {
  assert.deepEqual(await decide(facts()), { v: "open" });
  assert.deepEqual(await decide(facts({ shell: [] })), { v: "open" });
});

// R-apk-031
test("nothing allowed yet on a shell that needs a key: unsigned is refused before any download", async () => {
  assert.deepEqual(await decide(facts({ shell: [], requirePin: true })), { v: "refuse", why: "unsigned-first" });
  assert.deepEqual(await decide(facts({ shell: [], requirePin: true, canLearn: false })), { v: "refuse", why: "unsigned-first" });
  const d = await desktop();
  const m = await d.sign(body());
  assert.deepEqual(await decide(facts({ ...m, canLearn: false, shell: [], requirePin: true })), { v: "refuse", why: "no-key" });
  // The key the desktop offers can still be pinned by a person.
  assert.equal((await decide(facts({ ...m, shell: [], requirePin: true, offered: { hostId: "abcd1234", key: d.key } }))).v, "pin");
});

test("no pin, signed: the offered key is asked about, and it has to be the one that signed", async () => {
  const d = await desktop();
  const other = await desktop();
  const m = await d.sign(body());
  const offered = { hostId: "abcd1234", key: d.key };
  assert.deepEqual(await decide(facts({ ...m, offered })), { v: "pin", hostId: "abcd1234", key: d.key, change: false });
  assert.deepEqual(await decide(facts({ ...m, offered: { ...offered, key: other.key } })), { v: "refuse", why: "bad-signature" });
  assert.deepEqual(await decide(facts({ ...m, offered: { ...offered, hostId: "wxyz9876" } })), { v: "refuse", why: "wrong-host" });
});

// R-apk-031: the id is the one this phone saved, never the one the desktop claims today.
test("an offer under another id than the saved desktop's is refused, never asked about", async () => {
  const d = await desktop();
  const old = await desktop();
  const m = await d.sign(body({ hostId: "wxyz9876" }));
  const offered = { hostId: "wxyz9876", key: d.key };
  for (const [name, over] of Object.entries({
    "nothing held": {},
    "its own key held": { pin: { key: d.key, gen: 0 } },
    "another key held": { pin: { key: old.key, gen: 0 } },
    "the claimed id allowed in the shell": { shell: [{ hostId: "wxyz9876", key: d.key, gen: 0 }] },
  })) {
    for (const requirePin of [false, true]) {
      assert.deepEqual(await decide(facts({ ...m, offered, requirePin, ...over })), { v: "refuse", why: "wrong-host" }, name);
    }
  }
  assert.equal((await decide(facts({ ...m, offered, rowHostId: null }))).v, "pin", "a desktop with no id saved yet names itself");
});

// R-apk-031
test("a desktop that says it is an allowed one passes on that one's updates, and nothing of its own", async () => {
  const mac = await desktop();
  const mailbox = await desktop();
  const shell = [{ hostId: "abcd1234", key: mac.key, gen: 5 }];
  const [macs, old, own] = [await mac.sign(body()), await mac.sign(body({ gen: 4 })), await mailbox.sign(body({ gen: 6 }))];
  // What it states, and what its row holds: nothing, or a key nobody allowed it with.
  for (const key of [mac.key, mailbox.key]) for (const rowHostId of ["abcd1234", null]) for (const pin of [null, { key: mailbox.key, gen: 0 }]) {
    const f = (m) => decide(facts({ ...m, offered: { hostId: "abcd1234", key }, rowHostId, pin, shell, requirePin: true }));
    assert.equal((await f(macs)).v, "good");
    assert.deepEqual(await f(own), { v: "refuse", why: "id-taken" }, "never put as the other one's changed key");
    assert.deepEqual(await f(old), { v: "refuse", why: "id-taken" }, "an old one played again");
  }
  assert.equal(askOf("id-taken"), undefined, "no button: there is nothing here to allow");
  const row = await decide(facts({ ...own, offered: { hostId: "abcd1234", key: mailbox.key }, pin: { key: mac.key, gen: 5 }, shell, requirePin: true }));
  assert.deepEqual([row.v, row.change], ["pin", true], "the allowed desktop's own new key is asked about");
});

test("on a shell that keeps no keys the row's is the only one there is, whatever another row says", async () => {
  const d = await desktop();
  const m = await d.sign(body());
  assert.equal((await decide(facts({ ...m, pin: { key: d.key, gen: 0 } }))).v, "good");
  assert.equal((await decide(facts({ ...m, offered: { hostId: "abcd1234", key: d.key } }))).v, "pin");
});

test("no pin, signed, no key yet: waits, except where none can ever come", async () => {
  const d = await desktop();
  const m = await d.sign(body());
  assert.deepEqual(await decide(facts({ ...m })), { v: "refuse", why: "no-key" });
  assert.deepEqual(await decide(facts({ ...m, canLearn: false })), { v: "open" }, "a passive device is never locked out");
  assert.deepEqual(await decide(facts({ ...m, canLearn: false, shell: [{ hostId: "wxyz9876", key: d.key, gen: 1 }] })),
    { v: "refuse", why: "no-key" }, "but the shell would refuse an unsigned bundle anyway");
});

test("pin, unsigned: refused, also when only the shell holds the pin", async () => {
  const d = await desktop();
  assert.deepEqual(await decide(facts({ pin: { key: d.key, gen: 3 } })), { v: "refuse", why: "unsigned" });
  assert.deepEqual(await decide(facts({ shell: [{ hostId: "abcd1234", key: d.key, gen: 3 }] })), { v: "refuse", why: "unsigned" });
});

test("another desktop's native pin refuses unsigned before a whole bundle is fetched", async () => {
  const d = await desktop();
  assert.deepEqual(await decide(facts({ shell: [{ hostId: "wxyz9876", key: d.key, gen: 3 }] })), { v: "refuse", why: "unsigned-elsewhere" });
});

test("pin, bad signature, wrong host or unreadable: refused", async () => {
  const d = await desktop();
  const other = await desktop();
  const pin = { key: d.key, gen: 0 };
  assert.deepEqual(await decide(facts({ pin, ...(await other.sign(body())) })), { v: "refuse", why: "bad-signature" });
  assert.deepEqual(await decide(facts({ pin, ...(await d.sign(body({ hostId: "wxyz9876" }))) })), { v: "refuse", why: "wrong-host" });
  assert.deepEqual(await decide(facts({ pin, ...(await d.sign("not json")) })), { v: "refuse", why: "bad-manifest" });
  assert.deepEqual(await decide(facts({ pin, signed: "!!!", sig: "AAAA" })), { v: "refuse", why: "bad-manifest" });
  const m = await d.sign(body());
  assert.deepEqual(await decide(facts({ pin, signed: m.signed })), { v: "refuse", why: "bad-signature" }, "signed with no sig");
});

test("only what is inside `signed` is read", async () => {
  const d = await desktop();
  const g = await decide(facts({ pin: { key: d.key, gen: 0 }, ...(await d.sign(body())), buildId: "ffffffffffff", files: [] }));
  assert.equal(g.v, "good");
  assert.equal(g.body.buildId, "0123456789ab");
  assert.equal(g.body.files[0].sha256, sha);
});

test("gen below the mark is refused, equal is not, and the higher of LS and native is the mark", async () => {
  const d = await desktop();
  const m = await d.sign(body({ gen: 5 }));
  assert.equal((await decide(facts({ pin: { key: d.key, gen: 5 }, ...m }))).v, "good");
  assert.deepEqual(await decide(facts({ pin: { key: d.key, gen: 6 }, ...m })), { v: "refuse", why: "rollback", hostId: "abcd1234", key: d.key });
  const shell = [{ hostId: "abcd1234", key: d.key, gen: 9 }];
  assert.equal((await decide(facts({ pin: { key: d.key, gen: 2 }, shell, ...m }))).why, "rollback");
  assert.equal((await decide(facts({ pin: { key: d.key, gen: 2 }, shell: [{ ...shell[0], gen: 3 }], ...m }))).v, "good");
  assert.equal((await decide(facts({ pin: { key: d.key, gen: 6 }, shell: [{ ...shell[0], gen: 3 }], ...m }))).why, "rollback", "the row's too");
  assert.equal((await decide(facts({ pin: { key: "x", gen: 6 }, shell: [{ ...shell[0], gen: 3 }], ...m }))).v, "good", "but not one counted under another key");
});

test("gen 0 on a row is a pin, and the first signed gen passes it", async () => {
  const d = await desktop();
  const g = await decide(facts({ pin: { key: d.key, gen: 0 }, ...(await d.sign(body({ gen: 1 }))) }));
  assert.equal(g.v, "good");
});

test("a key only the shell holds still gates, so a lost LS row cannot unpin", async () => {
  const d = await desktop();
  const other = await desktop();
  const shell = [{ hostId: "abcd1234", key: d.key, gen: 1 }];
  assert.equal((await decide(facts({ shell, ...(await d.sign(body())) }))).v, "good");
  assert.equal((await decide(facts({ shell, ...(await other.sign(body())) }))).why, "id-taken", "the row cannot show it is that desktop");
});

test("a new APK with the key only on the row asks the shell before a bundle is fetched", async () => {
  const d = await desktop();
  const g = await decide(facts({ pin: { key: d.key, gen: 2 }, shell: [], ...(await d.sign(body())) }));
  assert.deepEqual(g, { v: "pin", hostId: "abcd1234", key: d.key, change: false });
});

test("a changed key needs the protected offer AND its signature, and is marked as a change", async () => {
  const old = await desktop();
  const d = await desktop();
  const m = await d.sign(body());
  const pin = { key: old.key, gen: 7 };
  assert.deepEqual(await decide(facts({ pin, ...m, offered: { hostId: "abcd1234", key: d.key } })), { v: "pin", hostId: "abcd1234", key: d.key, change: true });
  assert.equal((await decide(facts({ pin, ...m }))).why, "bad-signature", "no offer: nothing vouches for the new key");
  const stranger = await desktop();
  assert.equal((await decide(facts({ pin, ...m, offered: { hostId: "abcd1234", key: stranger.key } }))).why, "bad-signature");
});

// ── the dial address ─────────────────────────────────────────────────────
test("baseOfDial turns the socket's own url into what the route rule reads", () => {
  assert.equal(baseOfDial("ws://100.100.1.2:8770/ws"), "http://100.100.1.2:8770");
  assert.equal(baseOfDial("wss://mac.tail1.ts.net/ws"), "https://mac.tail1.ts.net");
  assert.equal(baseOfDial("wss://[fd7a:115c:a1e0::1]:8443/ws"), "https://[fd7a:115c:a1e0::1]:8443");
  assert.equal(baseOfDial("nonsense"), null);
});

// ── words ────────────────────────────────────────────────────────────────
test("every native reject code has words, and no code is shown", () => {
  const java = readFileSync(new URL("ShellBundleVerify.java", JAVA), "utf8");
  const codes = [...java.matchAll(/static final String ([A-Z_]+) = "\1";/g)].map((m) => m[1]);
  for (const code of [...codes, "BAD_KEY"]) {
    const why = nativeRefusal({ code });
    assert.ok(why, `${code} has no refusal`);
    assert.ok(!REFUSAL_WORDS[why].includes(code), `${code} is shown raw`);
  }
  assert.ok(codes.length >= 9);
  assert.equal(nativeRefusal({ code: "BAD_BUILD" }), null, "held, not refused");
  assert.equal(nativeRefusal({ code: "constructor" }), null);
  assert.equal(nativeRefusal(new Error("x")), null);
  assert.equal(nativeRefusal(null), null);
});

test("an unsigned refusal never claims the desktop is out of date", () => {
  for (const why of ["unsigned", "unsigned-elsewhere", "unsigned-first"]) {
    assert.doesNotMatch(REFUSAL_WORDS[why], /update the desktop/i);
    assert.match(REFUSAL_WORDS[why], /cannot read its key file/);
  }
});

test("a refused launch never says it did not start, and the reason is the Java's", () => {
  assert.doesNotMatch(UNVERIFIED_FALLBACK, /did not start/);
  assert.ok(readFileSync(new URL("ShellUpdatePlugin.java", JAVA), "utf8").includes(`"${NATIVE_UNVERIFIED_REASON}"`));
});

test("both shells refuse a phone with no screen lock in the word the page knows", () => {
  const swift = new URL("../../app/ios/App/App/ShellUpdatePlugin.swift", import.meta.url);
  for (const src of [new URL("ShellUpdatePlugin.java", JAVA), swift]) {
    assert.match(readFileSync(src, "utf8"), new RegExp(`NO_SCREEN_LOCK = "${NATIVE_NO_SCREEN_LOCK}"`));
  }
});

test("every way out names its button as drawn", () => {
  assert.ok(REFUSAL_WORDS.rollback.includes(`"${TRUST_BUTTON.restored}"`));
  assert.ok(REFUSAL_WORDS["no-pin"].includes(`"${TRUST_BUTTON.pin}"`));
  for (const ask of ["pin", "key-changed"]) assert.ok(DECLINED_WORDS[ask].includes(`"${TRUST_BUTTON[ask]}"`), ask);
  const kv = memKv();
  const row = addHost(kv, { name: "Mac", base: "http://100.100.1.2:8770" }).host;
  setHostPins(kv, row.id, { hostId: "abcd1234" });
  const again = sealedAsk(kv, { hostId: "wxyz9876" }, { base: row.base });
  assert.ok(REFUSAL_WORDS["wrong-host"].includes(`"${again.confirmLabel}"`), "pairing again asks with this very button");
  assert.equal(askOf("rollback"), "restored");
  assert.equal(askOf("no-pin"), "pin");
  assert.equal(askOf("unsigned"), undefined);
  assert.ok(ASK_WORDS.pin && ASK_WORDS["key-changed"]);
});

// ── the wiring node cannot run ───────────────────────────────────────────
test("the seams the gate depends on are still connected", () => {
  const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const web = src("./webUpdate.ts");
  assert.match(web, /finishBundle\(proof \? \{ id, signed: proof\.signed, sig: proof\.sig \} : \{ id \}\)/);
  assert.doesNotMatch(web.slice(web.indexOf("async download("), web.indexOf("private unstage(")), /\bm\.files\b/, "the signed list is the only list");
  assert.match(web, /!base \|\| !row \|\| plainInShell\(base\)/, "a welcome is judged by its own dial");
  for (const fn of ["settleTrust", "check", "download"]) {
    assert.match(web, new RegExp(`\\n  async ${fn}\\([^\\n]*\\{\\n    await netRead\\(\\);`), `${fn} asks nobody before the shell has said which network this is`);
  }
  assert.match(web, /if \(shell\?\.requiresPin\) dropSharedKeys\(browserKV\(\), shell\.updateKeys\);\n    void this\.sayFallback/, "one key on two rows is settled at the start");
  assert.match(src("./main.tsx"), /updates\.markHealthy\(\)\.then\(\(\) => updates\.check\(\)\)/, "which comes before the first check");
  assert.match(src("./core/conn/useHostFrames.ts"), /updates\.noteWelcome\(msg, connRef\.current\.dialUrl\)/);
  assert.match(src("./core/settings/SettingsSheet.tsx"), new RegExp(`title="${REFUSED_NOTICE.split(" › ")[1]}"`), "the notice names a real section");
});

// ── how a key comes to be believed ───────────────────────────────────────
function memKv() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => { m.clear(); } };
}
/** What outlives a page load and not an app start. */
const session = memKv();
Object.defineProperty(globalThis, "sessionStorage", { value: session, configurable: true });

/** `answers.pin`: true, "no" (the refusing button), "later" (Back, a cancelled fingerprint), "old"
 *  (a shell from before `said`: no word which of the two it was), or a reject code. */
function rig({ shellKeys = null, requirePin = false, answers = {} } = {}) {
  session.clear();
  const kv = memKv();
  const added = addHost(kv, { name: "Mac", base: "http://100.100.1.2:8770" });
  assert.ok(added.ok);
  kv.setItem(LS.hostActive, added.host.id);
  const calls = [];
  const state = { shellKeys, visible: true, hasSocket: true, confirm: answers.confirm ?? false, pin: answers.pin ?? true };
  const shell = {
    async pinUpdateKey(o) {
      calls.push(["pin", o.hostId, o.key, o.address]);
      if (state.shellKeys?.some((p) => p.hostId === o.hostId && p.key === o.key)) return { pinned: true };
      const said = state.pin;
      if (said === "old") return { pinned: false };
      if (said === "no" || said === "later") return { pinned: false, said };
      if (said !== true) throw Object.assign(new Error("x"), { code: said });
      if (state.shellKeys) state.shellKeys = [...state.shellKeys.filter((p) => p.hostId !== o.hostId), { hostId: o.hostId, key: o.key, gen: 0 }];
      return { pinned: true };
    },
    async forgetUpdateKey(o) {
      calls.push(["forget", o.hostId, o.name]);
      const yes = answers.forget ?? true;
      if (yes && state.shellKeys) state.shellKeys = state.shellKeys.filter((p) => p.hostId !== o.hostId);
      return { forgotten: !!yes };
    },
  };
  const deps = {
    kv: () => kv,
    activeRow: () => activeHostOf(kv),
    shell: () => (state.shellKeys ? shell : null),
    shellKeys: async () => state.shellKeys,
    requirePin: async () => requirePin,
    visible: () => state.visible,
    hasSocket: () => state.hasSocket,
    confirm: async (o) => { calls.push(["confirm", o.title]); return state.confirm; },
  };
  const trust = createUpdateTrust(deps);
  const row = () => activeHostOf(kv);
  /** A saved desktop beside the first one. */
  const save = (name, base, hostId, key) => {
    const { id } = addHost(kv, { name, base }).host;
    if (hostId) setHostPins(kv, id, { hostId });
    if (key) setHostUpdateKey(kv, id, { key, gen: 0 });
    return id;
  };
  const reload = () => createUpdateTrust(deps);
  return { kv, trust, calls, row, state, answers, save, reload, again: () => { session.clear(); return reload(); } };
}

test("migration: a row with no key learns it on a shipped APK with no question", async () => {
  const d = await desktop();
  const r = rig();
  r.trust.offer(r.row().id, { hostId: "abcd1234", key: d.key });
  assert.equal(await r.trust.learn(), "pinned");
  assert.deepEqual(r.row().updateKey, { key: d.key, gen: 0 });
  assert.equal(r.row().hostId, "abcd1234");
  assert.deepEqual(r.calls, []);
});

test("migration: a new APK goes through the native dialog, and a no keeps no key", async () => {
  const d = await desktop();
  const r = rig({ shellKeys: [], answers: { pin: "no" } });
  r.trust.offer(r.row().id, { hostId: "abcd1234", key: d.key });
  assert.equal(await r.trust.learn(), "declined");
  assert.equal(r.row().updateKey, undefined);
  assert.deepEqual(r.calls, [["pin", "abcd1234", d.key, "100.100.1.2:8770"]], "with the address this phone reaches it at");
});

// R-apk-031
test("a no is for good: no later start asks again, whatever key the desktop then offers", async () => {
  const d = await desktop();
  const next = await desktop();
  const r = rig({ shellKeys: [], requirePin: true, answers: { pin: "no" } });
  const id = r.row().id;
  r.trust.offer(id, { hostId: "abcd1234", key: d.key });
  await r.trust.learn();
  assert.equal(r.row().updateNo, true);
  assert.equal(r.calls.length, 1);
  // A new app start: nothing in memory, only what the row keeps.
  const later = r.again();
  for (const key of [d.key, next.key]) {
    later.offer(id, { hostId: "abcd1234", key });
    assert.equal(await later.learn(), "held");
    assert.equal(await later.ask({ hostId: "abcd1234", key, change: false }, false), "declined");
  }
  assert.equal(r.calls.length, 1, "nobody was asked");
  assert.equal(await later.ask({ hostId: "abcd1234", key: d.key, change: false }, true), "declined", "the button asks");
  assert.equal(r.calls.length, 2);
  r.state.pin = true;
  assert.equal(await later.ask({ hostId: "abcd1234", key: d.key, change: false }, true), "pinned");
  assert.equal(r.row().updateNo, undefined, "and a yes ends it");
});

test("keeping the old key is for good too, and the old key's updates still pass", async () => {
  const old = await desktop();
  const d = await desktop();
  const r = rig({ shellKeys: [{ hostId: "abcd1234", key: old.key, gen: 1 }], requirePin: true, answers: { pin: "no" } });
  setHostPins(r.kv, r.row().id, { hostId: "abcd1234" });
  setHostUpdateKey(r.kv, r.row().id, { key: old.key, gen: 1 });
  assert.equal(await r.trust.ask({ hostId: "abcd1234", key: d.key, change: true }, false), "declined");
  assert.equal(await r.again().ask({ hostId: "abcd1234", key: d.key, change: true }, false), "declined");
  assert.equal(r.calls.length, 1);
  assert.equal(r.row().updateKey.key, old.key);
  assert.equal((await r.trust.judge(await old.sign(body()))).v, "good");
  r.trust.taken(r.row().id, old.key, body());
  assert.equal(r.row().updateNo, true, "an update under the old key is no answer to the new one");
});

// R-apk-031
test("put off is not a no: asked again at the next start, not again in this one", async () => {
  const d = await desktop();
  for (const said of ["later", "old"]) {
    const r = rig({ shellKeys: [], answers: { pin: said } });
    r.trust.offer(r.row().id, { hostId: "abcd1234", key: d.key });
    assert.equal(await r.trust.learn(), "later");
    assert.equal(r.row().updateNo, undefined, said);
    assert.equal(await r.trust.learn(), "later");
    assert.equal(r.calls.length, 1);
    r.trust.offer(r.row().id, { hostId: "abcd1234", key: (await desktop()).key });
    assert.equal(await r.trust.learn(), "later", "nor for a new key");
    const page = r.reload();
    page.offer(r.row().id, { hostId: "abcd1234", key: d.key });
    assert.equal(await page.learn(), "later", "nor after a switch to another desktop and back, which loads the page anew");
    assert.equal(r.calls.length, 1);
    const next = r.again();
    next.offer(r.row().id, { hostId: "abcd1234", key: d.key });
    await next.learn();
    assert.equal(r.calls.length, 2);
  }
});

test("a phone with no screen lock: its own answer, and nothing kept", async () => {
  const d = await desktop();
  const r = rig({ shellKeys: [{ hostId: "wxyz9876", key: "x", gen: 0 }], answers: { pin: NATIVE_NO_SCREEN_LOCK } });
  assert.equal(await r.trust.ask({ hostId: "abcd1234", key: d.key, change: false }, true), "no-lock");
  assert.equal(r.row().updateNo, undefined);
  assert.equal(r.row().updateKey, undefined);
});

// R-apk-031
test("a greeting under another id teaches nothing, and a saved id is never written over", async () => {
  const d = await desktop();
  for (const shellKeys of [null, []]) {
    const r = rig({ shellKeys });
    setHostPins(r.kv, r.row().id, { hostId: "abcd1234" });
    r.trust.offer(r.row().id, { hostId: "wxyz9876", key: d.key });
    assert.equal(await r.trust.learn(), "held");
    assert.equal((await r.trust.judge(await d.sign(body({ hostId: "wxyz9876" })))).why, "wrong-host");
    assert.equal(await r.trust.ask({ hostId: "wxyz9876", key: d.key, change: false }, true), "later");
    assert.deepEqual([r.row().hostId, r.row().updateKey, r.calls.length], ["abcd1234", undefined, 0]);
  }
});

// R-apk-031. An id and a public key can be read off any desktop in reach, so stating them is no proof.
test("a desktop never allowed gets nothing by stating an allowed one's id and key", async () => {
  const mac = await desktop();
  const mailbox = await desktop();
  const pins = [{ hostId: "abcd1234", key: mac.key, gen: 5 }];
  const r = rig({ shellKeys: pins, requirePin: true });
  const first = r.save("Mac", "http://100.100.1.3:8770", "abcd1234", mac.key);
  for (const key of [mailbox.key, mac.key]) {
    r.trust.offer(r.row().id, { hostId: "abcd1234", key });
    assert.equal(await r.trust.learn(), "held");
    assert.equal(await r.trust.ask({ hostId: "abcd1234", key, change: true }, true), "later", "not by hand either");
  }
  assert.equal((await r.trust.judge(await mailbox.sign(body({ gen: 6 })))).why, "id-taken");
  const g = await r.trust.judge(await mac.sign(body({ gen: 6 })));
  assert.equal(g.v, "good", "what the allowed one signed is still that one's");
  r.trust.taken(r.row().id, g.key, g.body);
  assert.deepEqual([r.calls, r.row().updateKey, r.state.shellKeys], [[], undefined, pins], "nobody was asked and nothing was kept");
  const rows = readHosts(r.kv), row = r.row();
  assert.equal(allowGoesWith(row, rows, pins), false, "and removing it takes no Allow along");
  assert.equal(allowGoesWith(rows.find((h) => h.id === first), rows, pins), true);
});

// R-apk-031
test("a refused desktop that stated another's id first does not keep that one out", async () => {
  const mac = await desktop();
  const mailbox = await desktop();
  const r = rig({ shellKeys: [], requirePin: true });
  const liar = r.save("Mailbox", "http://100.100.9.9:8770", "abcd1234", mailbox.key);
  setHostUpdateNo(r.kv, liar, true);
  setHostPins(r.kv, r.row().id, { hostId: "abcd1234" });
  r.trust.offer(r.row().id, { hostId: "abcd1234", key: mac.key });
  assert.equal(await r.trust.learn(), "pinned");
  assert.equal((await r.trust.judge(await mac.sign(body()))).v, "good");
  assert.equal(readHosts(r.kv).find((h) => h.id === liar).updateNo, true);
});

test("one desktop saved twice: allowed once, updated through both, and taken back in both", async () => {
  const d = await desktop();
  const r = rig({ shellKeys: [{ hostId: "abcd1234", key: d.key, gen: 0 }], requirePin: true });
  setHostPins(r.kv, r.row().id, { hostId: "abcd1234" });
  setHostUpdateKey(r.kv, r.row().id, { key: d.key, gen: 0 });
  const other = r.save("the same one", "http://192.168.1.5:8770", "abcd1234");
  const rows = () => readHosts(r.kv);
  r.kv.setItem(LS.hostActive, other);
  r.trust.offer(other, { hostId: "abcd1234", key: d.key });
  assert.equal(await r.trust.learn(), "held");
  assert.equal((await r.trust.judge(await d.sign(body()))).v, "good");
  assert.equal(await r.trust.stop(), true);
  assert.deepEqual(rows().map((h) => [h.updateNo, h.updateKey]), [[true, undefined], [undefined, undefined]], "a no where there was an Allow; the other row was never asked");
  for (const h of rows()) setHostUpdateKey(r.kv, h.id, { key: d.key, gen: 0 });
  assert.equal(allowGoesWith(rows()[0], rows(), [{ hostId: "abcd1234", key: d.key }]), false, "nor does one of two take the Allow along");
});

// An app from before 2026-12-26 wrote an allowed desktop's key on any row that stated its id and key, and asked nobody.
test("one key left on two rows by an older app: neither counts as allowed, updates go on, and a new yes is about one row", async () => {
  const d = await desktop(), pi = await desktop(), before = await desktop();
  const pins = [{ hostId: "abcd1234", key: d.key, gen: 4 }, { hostId: "0therone", key: pi.key, gen: 0 }];
  const r = rig({ shellKeys: pins, requirePin: true });
  const at = (id) => readHosts(r.kv).find((h) => h.id === id);
  setHostPins(r.kv, r.row().id, { hostId: "abcd1234" });
  setHostUpdateKey(r.kv, r.row().id, { key: d.key, gen: 4 });
  const mac = r.row().id;
  const mailbox = r.save("Mailbox", "http://100.100.9.9:8770", "abcd1234", d.key);
  const alone = r.save("Pi", "http://100.100.9.8:8770", "0therone", pi.key);
  const old = r.save("Pi, its key before", "http://100.100.9.7:8770", "0therone", before.key);
  dropSharedKeys(r.kv, pins);
  assert.deepEqual([mac, mailbox, alone, old].map((id) => at(id).updateKey?.key), [undefined, undefined, pi.key, before.key], "only where two hold the allowed key");
  dropSharedKeys(r.kv, pins); dropSharedKeys(r.kv, null); dropSharedKeys(null, pins);
  assert.equal(at(alone).updateKey.key, pi.key);
  assert.equal((await r.trust.judge(await d.sign(body({ gen: 4 })))).v, "good", "what the allowed desktop signed still passes");

  r.calls.length = 0;
  const stale = r.save("the same id, another key", "http://100.100.9.6:8770", "abcd1234", before.key);
  assert.equal(await r.trust.stop(), true, "the Allow nobody's row is known to hold is ended");
  assert.deepEqual(r.calls, [["forget", "abcd1234", ALLOWED_BEFORE]], "and not under the name of a desktop that never had it");
  assert.deepEqual([mac, mailbox, stale].map((id) => [at(id).updateNo, at(id).updateKey]), Array(3).fill([undefined, undefined]), "none of them was allowed, so none gets a no");
  setHostUpdateKey(r.kv, mailbox, { key: d.key, gen: 0 });
  r.trust.offer(mac, { hostId: "abcd1234", key: d.key });
  assert.equal(await r.trust.learn(), "pinned");
  assert.deepEqual([at(mac).updateKey?.key, at(mailbox).updateKey], [d.key, undefined], "a yes about one row leaves the key on that one alone");
});

test("one desktop saved twice and refused in both can still be allowed", async () => {
  const d = await desktop();
  const r = rig({ shellKeys: [], requirePin: true });
  const other = r.save("the same one", "http://192.168.1.5:8770");
  for (const id of [r.row().id, other]) { setHostPins(r.kv, id, { hostId: "abcd1234" }); setHostUpdateNo(r.kv, id, true); }
  r.trust.offer(r.row().id, { hostId: "abcd1234", key: d.key });
  const g = await r.trust.judge(await d.sign(body()));
  assert.equal(g.v, "pin");
  assert.equal(await r.trust.ask(g, true), "pinned");
});

test("taking an Allow back asks the shell, forgets the key and stays a no", async () => {
  const d = await desktop();
  const r = rig({ shellKeys: [{ hostId: "abcd1234", key: d.key, gen: 3 }], answers: { forget: false } });
  setHostPins(r.kv, r.row().id, { hostId: "abcd1234" });
  setHostUpdateKey(r.kv, r.row().id, { key: d.key, gen: 3 });
  assert.equal(await r.trust.stop(), false, "kept in the dialog");
  assert.deepEqual([r.row().updateNo, r.row().updateKey?.gen], [undefined, 3]);
  r.answers.forget = true;
  assert.equal(await r.trust.stop(), true);
  assert.deepEqual([r.row().updateNo, r.row().updateKey, r.state.shellKeys], [true, undefined, []]);
  r.trust.offer(r.row().id, { hostId: "abcd1234", key: d.key });
  assert.equal(await r.trust.learn(), "held", "or the next greeting would ask at once");
});

test("no unasked dialog on a screen nobody is looking at", async () => {
  const d = await desktop();
  const r = rig({ shellKeys: [] });
  r.state.visible = false;
  r.trust.offer(r.row().id, { hostId: "abcd1234", key: d.key });
  assert.equal(await r.trust.learn(), "later");
  assert.deepEqual(r.calls, []);
  r.state.visible = true;
  assert.equal(await r.trust.learn(), "pinned", "and being hidden did not spend the one ask");
});

test("a key learned on a shipped APK goes on to the native store after a new APK", async () => {
  const d = await desktop();
  const r = rig({ shellKeys: [] });
  setHostUpdateKey(r.kv, r.row().id, { key: d.key, gen: 4 });
  r.trust.offer(r.row().id, { hostId: "abcd1234", key: d.key });
  assert.equal(await r.trust.learn(), "pinned");
  assert.deepEqual(r.row().updateKey, { key: d.key, gen: 4 }, "the mark survives the move");
});

test("a welcome alone never changes a held key, on either APK", async () => {
  const old = await desktop();
  const d = await desktop();
  for (const shellKeys of [null, [{ hostId: "abcd1234", key: old.key, gen: 2 }]]) {
    const r = rig({ shellKeys });
    setHostUpdateKey(r.kv, r.row().id, { key: old.key, gen: 2 });
    r.trust.offer(r.row().id, { hostId: "abcd1234", key: d.key });
    assert.equal(await r.trust.learn(), "held");
    assert.equal(r.row().updateKey.key, old.key);
    assert.deepEqual(r.calls, []);
  }
});

test("a changed key on a shipped APK asks only by hand, and its gen starts over", async () => {
  const old = await desktop();
  const d = await desktop();
  const r = rig();
  setHostUpdateKey(r.kv, r.row().id, { key: old.key, gen: 7 });
  const want = { hostId: "abcd1234", key: d.key, change: true };
  assert.equal(await r.trust.ask(want, false), "later");
  assert.deepEqual(r.calls, [], "an unasked Confirm would answer someone else's");
  assert.equal(await r.trust.ask(want, true), "declined");
  assert.equal(r.row().updateKey.key, old.key);
  r.state.confirm = true;
  assert.equal(await r.trust.ask(want, true), "pinned");
  assert.deepEqual(r.row().updateKey, { key: d.key, gen: 0 });
});

test("a changed key on a new APK resets the row with the dialog's yes", async () => {
  const old = await desktop();
  const d = await desktop();
  const r = rig({ shellKeys: [{ hostId: "abcd1234", key: old.key, gen: 7 }] });
  setHostUpdateKey(r.kv, r.row().id, { key: old.key, gen: 7 });
  assert.equal(await r.trust.ask({ hostId: "abcd1234", key: d.key, change: true }, false), "pinned");
  assert.deepEqual(r.row().updateKey, { key: d.key, gen: 0 });
});

test("restored desktop, new APK: forget then pin, and the whole gate then passes", async () => {
  const d = await desktop();
  const r = rig({ shellKeys: [{ hostId: "abcd1234", key: d.key, gen: 9 }] });
  setHostUpdateKey(r.kv, r.row().id, { key: d.key, gen: 9 });
  r.trust.offer(r.row().id, { hostId: "abcd1234", key: d.key });
  const m = await d.sign(body({ gen: 3 }));
  assert.equal((await r.trust.judge(m)).why, "rollback");
  assert.equal(await r.trust.restored("abcd1234", d.key), "pinned");
  assert.deepEqual(r.calls.map((c) => c[0]), ["forget", "pin"]);
  assert.deepEqual(r.row().updateKey, { key: d.key, gen: 0 });
  assert.equal((await r.trust.judge(m)).v, "good");
});

test("restored desktop: a no at either dialog changes no mark, and asking again reaches the second", async () => {
  const d = await desktop();
  const r = rig({ shellKeys: [{ hostId: "abcd1234", key: d.key, gen: 9 }], answers: { forget: false } });
  setHostUpdateKey(r.kv, r.row().id, { key: d.key, gen: 9 });
  assert.equal(await r.trust.restored("abcd1234", d.key), "later");
  assert.equal(r.row().updateKey.gen, 9);

  const s = rig({ shellKeys: [{ hostId: "abcd1234", key: d.key, gen: 9 }], answers: { pin: "later" } });
  setHostUpdateKey(s.kv, s.row().id, { key: d.key, gen: 9 });
  assert.equal(await s.trust.restored("abcd1234", d.key), "later");
  assert.equal(s.row().updateKey.gen, 9, "the row's mark holds, so the JS check still refuses");
  const m = await d.sign(body({ gen: 3 }));
  assert.equal((await s.trust.judge(m)).why, "rollback", "the way out is still on screen");
});

test("restored desktop, shipped APK: one Confirm", async () => {
  const d = await desktop();
  const r = rig();
  setHostUpdateKey(r.kv, r.row().id, { key: d.key, gen: 9 });
  assert.equal(await r.trust.restored("abcd1234", d.key), "later");
  assert.equal(r.row().updateKey.gen, 9);
  r.state.confirm = true;
  assert.equal(await r.trust.restored("abcd1234", d.key), "pinned");
  assert.equal(r.row().updateKey.gen, 0);
});

test("a taken bundle raises the mark and never lowers it", async () => {
  const d = await desktop();
  const r = rig();
  setHostUpdateKey(r.kv, r.row().id, { key: d.key, gen: 4 });
  r.trust.taken(r.row().id, d.key, body({ gen: 6 }));
  assert.equal(r.row().updateKey.gen, 6);
  r.trust.taken(r.row().id, d.key, body({ gen: 2 }));
  assert.equal(r.row().updateKey.gen, 6);
  r.trust.taken("nosuchrow", d.key, body({ gen: 20 }));
  assert.equal(r.row().updateKey.gen, 6);
});

test("an offer holds for the row it came on, not the row switched to", async () => {
  const d = await desktop();
  const r = rig();
  r.trust.offer("otherrow", { hostId: "abcd1234", key: d.key });
  assert.equal(await r.trust.learn(), "held");
  assert.equal((await r.trust.judge(await d.sign(body()))).why, "no-key");
});

test("a passive device has no socket, so on a shell that needs no key a signed manifest stays today's behaviour", async () => {
  const d = await desktop();
  for (const shellKeys of [null, []]) {
    const r = rig({ shellKeys });
    r.state.hasSocket = false;
    assert.equal((await r.trust.judge({ ...(await d.sign(body())), hostId: "abcd1234", updateKey: d.key })).v, "open");
  }
});

// R-apk-031: a kids' phone paired before its shell needed a key.
test("a passive device on a shell that needs a key learns it from the manifest, and a person still answers", async () => {
  const d = await desktop();
  const r = rig({ shellKeys: [], requirePin: true });
  r.state.hasSocket = false;
  const m = { ...(await d.sign(body())), hostId: "abcd1234", updateKey: d.key };
  assert.equal((await r.trust.judge(await d.sign(body()))).why, "no-key", "a desktop that states none");
  assert.equal((await r.trust.judge({ ...m, updateKey: "junk" })).why, "no-key");
  assert.equal((await r.trust.judge({ ...m, updateKey: (await desktop()).key })).why, "bad-signature");
  const g = await r.trust.judge(m);
  assert.deepEqual(g, { v: "pin", hostId: "abcd1234", key: d.key, change: false });
  assert.equal(await r.trust.ask(g, false), "pinned");
  assert.equal((await r.trust.judge(m)).v, "good");
  const full = rig({ shellKeys: [], requirePin: true });
  assert.equal((await full.trust.judge(m)).why, "no-key", "a device with a socket waits for its greeting");
});

test("a native BAD_KEY is its own answer", async () => {
  const d = await desktop();
  const r = rig({ shellKeys: [], answers: { pin: "BAD_KEY" } });
  assert.equal(await r.trust.ask({ hostId: "abcd1234", key: d.key, change: false }, true), "bad-key");
});
