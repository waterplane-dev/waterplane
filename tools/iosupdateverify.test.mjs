// The iOS shell's over-the-air bundle check (packages/app/ios/App/App/ShellUpdatePlugin.swift)
// against the signer it has to agree with: Node's `crypto.sign` with `dsaEncoding: "ieee-p1363"`,
// as `host/src/updatekey.ts` signs. The file's pure half (verify, pins, file writes) compiles
// without Capacitor, so `swiftc` builds it with a small driver (packages/app/ios/test/updateverify)
// and every case below runs the real Swift. macOS with swiftc only; elsewhere the suite skips.
// The same cases as the Android JVM tests (ShellBundleVerifyTest, ShellUpdatePinsTest), so the
// two shells refuse the same things with the same codes.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
const rd = readFileSync;
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SWIFT = join(ROOT, "packages/app/ios/App/App/ShellUpdatePlugin.swift");
const DRIVER = join(ROOT, "packages/app/ios/test/updateverify/main.swift");
const VC = join(ROOT, "packages/app/ios/App/App/ShellViewController.swift");
const haveSwift = process.platform === "darwin" && spawnSync("swiftc", ["--version"]).status === 0;
const skip = haveSwift ? false : "needs macOS with swiftc";

let work;
let bin;
before(() => {
  work = mkdtempSync(join(tmpdir(), "iosupd-"));
  if (!haveSwift) return;
  bin = join(work, "updateverify");
  const r = spawnSync("swiftc", ["-D", "WP_OTA", "-o", bin, SWIFT, DRIVER], { encoding: "utf8" });
  assert.equal(r.status, 0, `swiftc failed:\n${r.stderr}`);
});
process.on("exit", () => { if (work) rmSync(work, { recursive: true, force: true }); });

/** Run cases through the Swift driver; one result per case. */
function swift(cases) {
  const r = spawnSync(bin, [], { input: JSON.stringify(cases), encoding: "utf8", maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}
const one = (c) => swift([c])[0];

// ── a host of our own, signing like updatekey.ts ───────────────────────
const host = generateKeyPairSync("ec", { namedCurve: "P-256" });
const other = generateKeyPairSync("ec", { namedCurve: "P-256" });
const spki = (k) => k.publicKey.export({ type: "spki", format: "der" }).toString("base64");
const KEY = spki(host);
const OTHER = spki(other);
const HOST = "a1b2c3d4";
const ID = "0123456789abcdef";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const FILES = { "index.html": "<!doctype html><title>t</title>\n", "assets/app.js": "console.log(1);\n", "assets/empty.txt": "" };

function bundle(files = FILES) {
  const dir = mkdtempSync(join(work, "b-"));
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(join(dir, p, ".."), { recursive: true });
    writeFileSync(join(dir, p), text);
  }
  return dir;
}
function manifest({ hostId = HOST, buildId = ID, gen = 7, files = FILES } = {}) {
  const rows = Object.entries(files).map(([path, t]) => ({ path, size: Buffer.byteLength(t), sha256: sha(t) }));
  return { v: 1, hostId, buildId, gen, total: rows.reduce((n, f) => n + f.size, 0), files: rows };
}
function signText(text, key = host) {
  const bytes = Buffer.from(text, "utf8");
  return { signed: bytes.toString("base64"), sig: sign("sha256", bytes, { key: key.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64") };
}
const signBody = (body, key) => signText(JSON.stringify(body), key);
const PIN = [{ hostId: HOST, key: KEY, gen: 0 }];
const verify = (extra) => one({ op: "verify", pins: PIN, id: ID, dir: bundle(), ...signBody(manifest()), ...extra });

// ── the fixed vectors the JVM tests use ────────────────────────────────
test("the fixed vectors verify, and their tampered twins do not", { skip }, () => {
  const a = JSON.parse(readFileSync(join(ROOT, "packages/app/android/app/src/test/resources/update-signature-vector.json"), "utf8"));
  const h = JSON.parse(readFileSync(join(ROOT, "packages/shared/test/fixtures/update-signature-vector.json"), "utf8"));
  const [ok, edge1, edge2, edge3, edge4, tamperedA, wrongKey, hostOk, hostTampered, fp, parsed] = swift([
    { op: "sigOk", signed: a.signed, sig: a.sig, key: a.publicKey },
    ...Object.values(a.edges).map((sig) => ({ op: "sigOk", signed: a.signed, sig, key: a.publicKey })),
    { op: "sigOk", signed: a.tampered.signed, sig: a.tampered.sig, key: a.publicKey },
    { op: "sigOk", signed: a.signed, sig: a.sig, key: a.otherKey },
    { op: "sigOk", signed: h.signed, sig: h.sig, key: h.updateKey },
    { op: "sigOk", signed: h.tampered.signed, sig: h.tampered.sig, key: h.updateKey },
    { op: "fingerprint", key: h.updateKey },
    { op: "parse", b64: h.signed },
  ]);
  assert.equal(Object.keys(a.edges).length, 4);
  assert.deepEqual([ok.ok, edge1.ok, edge2.ok, edge3.ok, edge4.ok], [true, true, true, true, true]);
  assert.equal(tamperedA.ok, false);
  assert.equal(wrongKey.ok, false);
  assert.equal(hostOk.ok, true, "what the host signed verifies");
  assert.equal(hostTampered.ok, false);
  assert.equal(fp.value, h.fingerprint);
  assert.equal(parsed.ok, true);
});

test("every fresh Node signature verifies (high and low s alike), and a flipped bit does not", { skip }, () => {
  const text = JSON.stringify(manifest());
  const cases = [];
  for (let i = 0; i < 24; i++) {
    const s = signText(text);
    cases.push({ op: "sigOk", ...s, key: KEY });
    const sig = Buffer.from(s.sig, "base64");
    sig[i % 64] ^= 1;
    cases.push({ op: "sigOk", signed: s.signed, sig: sig.toString("base64"), key: KEY });
  }
  const out = swift(cases);
  out.forEach((r, i) => assert.equal(r.ok, i % 2 === 0, `case ${i}`));
});

test("a signature of the wrong length, or with a zero or out-of-range scalar, is refused", { skip }, () => {
  const s = signText(JSON.stringify(manifest()));
  const raw = Buffer.from(s.sig, "base64");
  const n = Buffer.from("ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551", "hex");
  const withR = (r) => Buffer.concat([r, raw.subarray(32)]).toString("base64");
  const out = swift([
    { op: "sigOk", signed: s.signed, sig: raw.subarray(0, 63).toString("base64"), key: KEY },
    { op: "sigOk", signed: s.signed, sig: Buffer.concat([raw, Buffer.alloc(1)]).toString("base64"), key: KEY },
    { op: "sigOk", signed: s.signed, sig: withR(Buffer.alloc(32)), key: KEY },
    { op: "sigOk", signed: s.signed, sig: withR(n), key: KEY },
    { op: "sigOk", signed: s.signed, sig: withR(Buffer.alloc(32, 0xff)), key: KEY },
  ]);
  assert.deepEqual(out.map((r) => r.ok), [false, false, false, false, false]);
});

test("only a P-256 SPKI is a key", { skip }, () => {
  const ed = generateKeyPairSync("ed25519").publicKey.export({ type: "spki", format: "der" }).toString("base64");
  const p384 = generateKeyPairSync("ec", { namedCurve: "P-384" }).publicKey.export({ type: "spki", format: "der" }).toString("base64");
  const raw = host.publicKey.export({ format: "jwk" });
  const out = swift([KEY, ed, p384, "", "not base64!", Buffer.from(raw.x, "base64url").toString("base64")].map((key) => ({ op: "validKey", key })));
  assert.deepEqual(out.map((r) => r.ok), [true, false, false, false, false, false]);
});

test("base64 has exactly one spelling", { skip }, () => {
  const out = swift(["QQ==", "QR==", "QQ=", "Q===", "QUJD", "QU JD", "QUJD\n", ""].map((s) => ({ op: "unbase64", s })));
  assert.deepEqual(out.map((r) => r.value), ["QQ==", null, null, null, "QUJD", null, null, ""]);
});

// ── the verification ladder ────────────────────────────────────────────
test("a bundle signed by the pinned key, for this build, with exactly its files, verifies", { skip }, () => {
  assert.deepEqual(verify(), { ok: true, hostId: HOST, gen: 7 });
});

test("each rung of the ladder refuses with its own code", { skip }, () => {
  const dir = bundle();
  const good = signBody(manifest());
  const otherSigned = signBody(manifest(), other);
  const out = swift([
    { op: "verify", pins: [{ hostId: "zzzz9999", key: KEY, gen: 0 }], id: ID, dir, ...good },
    { op: "verify", pins: PIN, id: ID, dir, ...otherSigned },
    { op: "verify", pins: [{ hostId: HOST, key: OTHER, gen: 0 }], id: ID, dir, ...good },
    { op: "verify", pins: PIN, id: "fedcba9876543210", dir, ...good },
    { op: "verify", pins: [{ hostId: HOST, key: KEY, gen: 8 }], id: ID, dir, ...good },
    { op: "verify", pins: [{ hostId: HOST, key: KEY, gen: 8 }], id: ID, dir, ...good, checkGen: false },
    { op: "verify", pins: [{ hostId: HOST, key: KEY, gen: 7 }], id: ID, dir, ...good },
    { op: "verify", pins: PIN, id: ID, dir, signed: "@@@@", sig: good.sig },
  ]);
  assert.deepEqual(out.map((r) => r.code ?? "OK"), ["NOT_PINNED", "BAD_SIGNATURE", "BAD_SIGNATURE", "WRONG_BUILD", "ROLLBACK", "OK", "OK", "BAD_MANIFEST"]);
});

test("a second key for another desktop does not let it sign for this one", { skip }, () => {
  const pins = [...PIN, { hostId: "e5f6a7b8", key: OTHER, gen: 0 }];
  assert.equal(one({ op: "verify", pins, id: ID, dir: bundle(), ...signBody(manifest(), other) }).code, "BAD_SIGNATURE");
});

test("admit: with no pin nothing passes (iOS has no legacy acceptance); signed needs a pin first", { skip }, () => {
  const dir = bundle();
  const good = signBody(manifest());
  const out = swift([
    { op: "admit", pins: [], id: ID, dir },
    { op: "admit", pins: PIN, id: ID, dir },
    { op: "admit", pins: [], id: ID, dir, ...good },
    { op: "admit", pins: PIN, id: ID, dir, ...good },
    // A store that cannot be read is not "no pins": it refuses unsigned AND signed.
    { op: "admit", pinsJson: "{not json", id: ID, dir },
    { op: "admit", pinsJson: "{not json", id: ID, dir, ...good },
  ]);
  assert.deepEqual(out.map((r) => r.code ?? (r.unsigned ? "UNSIGNED_OK" : "OK")), ["PIN_FIRST", "UNSIGNED", "PIN_FIRST", "OK", "UNSIGNED", "NOT_PINNED"]);
});

test("stage/applyNow and the launch re-verify from what was kept beside the bundle", { skip }, () => {
  const dir = bundle();
  const good = signBody(manifest());
  const stored = join(work, "kept.manifest");
  const junk = join(work, "junk.manifest");
  writeFileSync(junk, "only one line");
  const out = swift([
    { op: "writeStored", file: stored, ...good },
    { op: "recheck", pins: PIN, id: ID, dir, stored },
    { op: "recheck", pins: PIN, id: ID, dir, stored: join(work, "none.manifest") },
    { op: "recheck", pins: PIN, id: ID, dir, stored: junk },
    { op: "recheck", pins: [], id: ID, dir, stored },
    { op: "servable", pins: PIN, id: ID, dir, stored },
    { op: "servable", pins: PIN, id: ID, dir, stored: junk },
    { op: "servable", pins: [{ hostId: HOST, key: KEY, gen: 99 }], id: ID, dir, stored },
    { op: "servable", pins: PIN, id: "fedcba9876543210", dir, stored },
    { op: "servable", pinsJson: "[1]", id: ID, dir, stored },
    { op: "servable", pins: [], id: ID, dir, stored },
  ]);
  assert.equal(rd(stored, "utf8"), `${good.signed}\n${good.sig}\n`);
  assert.deepEqual(out.map((r) => r.code ?? r.ok),
    [true, true, "NOT_VERIFIED", "NOT_VERIFIED", "PIN_FIRST", true, false, true, false, false, false]);
});

test("the exact file set: an extra, missing, altered or resized file, an empty dir or a link fails", { skip }, () => {
  const good = signBody(manifest());
  const run = (mutate) => { const dir = bundle(); mutate(dir); return { op: "verify", pins: PIN, id: ID, dir, ...good }; };
  const out = swift([
    run((d) => writeFileSync(join(d, "extra.js"), "x")),
    run((d) => mkdirSync(join(d, "empty"))),
    run((d) => rmSync(join(d, "assets/app.js"))),
    run((d) => writeFileSync(join(d, "assets/app.js"), "console.log(2);\n")),
    run((d) => writeFileSync(join(d, "assets/app.js"), "console.log(1);;\n")),
    run((d) => { const real = join(work, `real-${Math.random()}`); writeFileSync(real, FILES["assets/app.js"]); rmSync(join(d, "assets/app.js")); symlinkSync(real, join(d, "assets/app.js")); }),
    run((d) => { const real = bundle({ "app.js": FILES["assets/app.js"], "empty.txt": "" }); rmSync(join(d, "assets"), { recursive: true }); symlinkSync(real, join(d, "assets")); }),
    run((d) => symlinkSync("/nowhere", join(d, "dangling"))),
  ]);
  const why = [/extra file extra\.js/, /extra empty directory empty/, /assets\/app\.js is missing/, /app\.js has the wrong hash/,
    /app\.js has the wrong size/, /app\.js is a link/, /assets is a link/, /dangling is a link/];
  out.forEach((r, i) => { assert.equal(r.code, "BAD_FILES", r.words); assert.match(r.words, why[i]); });
  const real = bundle();
  const link = join(work, `rootlink-${Date.now()}`);
  symlinkSync(real, link);
  const root = one({ op: "verify", pins: PIN, id: ID, dir: link, ...good });
  assert.equal(root.code, "BAD_FILES");
  assert.match(root.words, /is a link/);
});

test("a malformed or ambiguous manifest is refused as BAD_MANIFEST", { skip }, () => {
  const m = manifest();
  const f = (path) => ({ ...m, files: [...m.files, { path, size: 0, sha256: sha("") }] });
  const texts = [
    JSON.stringify({ ...m, v: 2 }),
    JSON.stringify(m).replace('"gen":7', '"gen":7.0'),
    JSON.stringify(m).replace('"gen":7', '"gen":7e0'),
    JSON.stringify({ ...m, gen: -1 }),
    JSON.stringify({ ...m, gen: 2 ** 53 }),
    JSON.stringify({ ...m, total: m.total + 1 }),
    JSON.stringify({ ...m, hostId: "A1B2C3D4" }),
    JSON.stringify({ ...m, buildId: "xyz" }),
    JSON.stringify({ ...m, files: m.files.filter((x) => x.path !== "index.html"), total: 16 }),
    JSON.stringify({ ...m, files: [] }),
    JSON.stringify(f("../escape")),
    JSON.stringify(f("a//b")),
    JSON.stringify(f("/abs")),
    JSON.stringify(f("a\\b")),
    JSON.stringify(f("./a")),
    JSON.stringify(f("a\u0001b")),
    JSON.stringify(f("index.html")),
    JSON.stringify(m).replace('"v":1', '"v":1,"v":1'),
    JSON.stringify(m) + " x",
    "[".repeat(5000),
    "",
    "﻿" + JSON.stringify(m),
    JSON.stringify(m).replace('"hostId"', '"host\\uD800Id"'),
  ];
  const out = swift([
    ...texts.map((t) => ({ op: "parse", b64: Buffer.from(t, "utf8").toString("base64") })),
    { op: "parse", b64: Buffer.from([0x7b, 0xc3, 0x7d]).toString("base64") },
    { op: "parse", b64: Buffer.alloc((1 << 20) + 1, 0x20).toString("base64") },
  ]);
  out.forEach((r, i) => assert.equal(r.code, "BAD_MANIFEST", `case ${i}: ${texts[i] ?? "bytes"}`.slice(0, 120)));
  assert.equal(one({ op: "parse", b64: Buffer.from(JSON.stringify({ ...m, extra: [true, null, { a: "\\u00e9" }] })).toString("base64") }).ok, true, "unknown fields are allowed");
});

// ── writeFile containment ──────────────────────────────────────────────
test("writeFile stays inside the .part directory whatever path the network sends", { skip }, () => {
  const root = mkdtempSync(join(work, "part-"));
  const outside = mkdtempSync(join(work, "outside-"));
  mkdirSync(join(root, "linked-parent"));
  rmSync(join(root, "linked-parent"), { recursive: true });
  symlinkSync(outside, join(root, "linked-parent"));
  symlinkSync(join(outside, "target.txt"), join(root, "linked-file.txt"));
  writeFileSync(join(root, "plain"), "x");
  const data = Buffer.from("payload").toString("base64");
  const paths = ["../x", "a/../../x", "/etc/x", "a//b", "a\\..\\b", "linked-parent/x", "linked-file.txt", "plain/inside", ".", "",
    // a "/" followed by a combining mark is ONE Swift Character: a grapheme split would miss these
    "../\u0301x", "a/../\u0301../x", "./\u0301x", "a/\u0301/../../x", "a//../x", "a/./b", "a/", "/", "a\u0000b", "..\\x"];
  const out = swift([
    ...paths.map((path) => ({ op: "write", root, path, dataB64: data })),
    { op: "write", root, path: "assets/deep/app.js", dataB64: data },
    { op: "write", root: join(work, "no-such-part"), path: "index.html", dataB64: data },
  ]);
  paths.forEach((p, i) => assert.equal(out[i].code, "FILES", `path ${JSON.stringify(p)}`));
  assert.equal(out[paths.length].ok, true);
  assert.equal(rd(join(root, "assets/deep/app.js"), "utf8"), "payload");
  assert.equal(out[paths.length + 1].code, "FILES");
  assert.deepEqual(spawnSync("ls", ["-A", outside], { encoding: "utf8" }).stdout, "", "nothing landed outside");
});

// ── the pin store and the alert's words ────────────────────────────────
test("the pin store reads back, and anything malformed reads as one unreadable row", { skip }, () => {
  const good = `[{"hostId":"${HOST}","key":"${KEY}","gen":3}]`;
  const out = swift([good, "", "[]", "{}", "[1]", `[{"hostId":"BAD","key":"k","gen":0}]`, `[{"hostId":"${HOST}","key":"k","gen":-1}]`, `[{"hostId":"${HOST}","key":"k","gen":1.5}]`]
    .map((json) => ({ op: "parsePins", json })));
  assert.deepEqual(out[0].rows, [{ hostId: HOST, key: KEY, gen: 3 }]);
  assert.deepEqual(out[1].rows, []);
  assert.deepEqual(out[2].rows, []);
  for (const r of out.slice(3)) assert.deepEqual(r.rows, [{ hostId: "", key: "", gen: 0 }]);
  const ops = one({ op: "pinOps", pinsJson: "{bad", hostId: HOST, key: KEY, gen: 5 });
  assert.equal(ops.json, `[{"hostId":"${HOST}","key":"${KEY}","gen":5}]`, "accepting drops the unreadable row");
  assert.equal(ops.high, 5);
  const lower = one({ op: "pinOps", pins: [{ hostId: HOST, key: KEY, gen: 9 }], hostId: HOST, key: KEY, gen: 4 });
  assert.equal(lower.high, 9, "the high-water mark never goes down");
  const changed = one({ op: "pinOps", pins: [{ hostId: HOST, key: OTHER, gen: 9 }], hostId: HOST, key: KEY, gen: 0 });
  assert.equal(changed.json, `[{"hostId":"${HOST}","key":"${KEY}","gen":0}]`, "a new key for a desktop replaces its row and its gen");
});

test("the desktop's name in the alert is printable text only, at most 60 characters", { skip }, () => {
  const out = swift([
    { op: "safeName", name: "Desk‮top\u0007\n", hostId: HOST },
    { op: "safeName", name: "x".repeat(80), hostId: HOST },
    { op: "safeName", name: " ​ ", hostId: HOST },
    { op: "safeName", hostId: HOST },
    { op: "pinWords", ask: "first", name: "Mac", key: KEY },
    { op: "pinWords", ask: "changed", name: "Mac", key: KEY },
  ]);
  assert.equal(out[0].value, "Desktop");
  assert.equal(out[1].value, "x".repeat(60));
  assert.equal(out[2].value, HOST);
  assert.equal(out[3].value, HOST);
  const print = createHash("sha256").update(Buffer.from(KEY, "base64")).digest("hex").match(/.{4}/g).join(" ");
  assert.equal(out[4].value[0], "Let this desktop update the app?");
  assert.ok(out[4].value[1].endsWith(`Key fingerprint:\n${print}`));
  assert.deepEqual(out[4].value.slice(2), ["Allow", "Not now"]);
  assert.deepEqual(out[5].value.slice(2), ["Allow new key", "Keep old key"]);
});

// ── the wiring no compiler checks ──────────────────────────────────────
test("the launch check runs before Capacitor picks the start directory, and every door re-verifies", () => {
  const vc = readFileSync(VC, "utf8");
  const src = readFileSync(SWIFT, "utf8");
  assert.match(vc, /override func instanceDescriptor\(\) -> InstanceDescriptor \{\s*#if DEBUG \|\| WP_OTA\s*let verified = ShellUpdateBoot\.launchCheck\(\)\s*return ShellUpdateBoot\.settle\(super\.instanceDescriptor\(\), verified: verified\)\s*#else\s*let d = super\.instanceDescriptor\(\)\s*d\.appLocation = InstanceDescriptor\(\)\.appLocation/);
  // A store build (no DEBUG, no WP_OTA) compiles none of the OTA code and registers no plugin.
  assert.match(src, /^#if DEBUG \|\| WP_OTA$/m);
  assert.match(vc, /#if DEBUG \|\| WP_OTA\s*bridge\?\.registerPluginInstance\(ShellUpdatePlugin\(\)\)\s*#endif/);
  assert.doesNotMatch(readFileSync(join(ROOT, "packages/app/scripts/ios-testflight.sh"), "utf8"), /^[^#]*WP_OTA/m);
  assert.match(readFileSync(join(ROOT, "packages/app/scripts/ios-adhoc.sh"), "utf8"), /SWIFT_ACTIVE_COMPILATION_CONDITIONS='\$\(inherited\) WP_OTA'/);
  const web = readFileSync(join(ROOT, "packages/web/src/webUpdate.ts"), "utf8");
  const needed = web.match(/type UpdatePlugin = Record<([^>]+),/)[1].match(/"(\w+)"/g).map((s) => s.slice(1, -1));
  for (const m of [...needed, "pinUpdateKey", "forgetUpdateKey"]) {
    assert.match(src, new RegExp(`CAPPluginMethod\\(name: "${m}"`), `${m} is registered`);
    assert.match(src, new RegExp(`@objc func ${m}\\(`), `${m} is implemented`);
  }
  assert.match(src, /DIALOG_TAP_GUARD: TimeInterval = 0\.7/);
  assert.match(src, /allow\.isEnabled = false/);
  const take = src.match(/private func take\(_ call: CAPPluginCall\) -> URL\? \{([\s\S]*?)\n    \}\n/)[1];
  assert.ok(take.indexOf("ShellUpdatePins.recheck") < take.indexOf("setStoredPath"), "stage/applyNow verify before persisting");
  assert.ok(take.indexOf("ShellUpdatePins.recheck") < take.indexOf("clearBad"), "force clears the mark only after the re-verify");
  assert.match(src, /@objc func stage[\s\S]*?take\(call\)/);
  assert.match(src, /@objc func applyNow[\s\S]*?take\(call\)/);
  assert.match(src, /static let UNVERIFIED_REASON = "it is not signed by a desktop this phone trusts"/);
  const trust = readFileSync(join(ROOT, "packages/web/src/updateTrust.ts"), "utf8");
  assert.match(trust, /NATIVE_UNVERIFIED_REASON = "it is not signed by a desktop this phone trusts"/);
});

test("the bridge takes plugin calls from the main frame only, and the shell reports it wants a pin", () => {
  const vc = readFileSync(VC, "utf8");
  assert.match(vc, /override func capacitorDidLoad\(\) \{\s*gateBridgeToMainFrame\(\)/);
  assert.match(vc, /ucc\.removeScriptMessageHandler\(forName: "bridge"\)\s*ucc\.add\(MainFrameGate\(handler\), name: "bridge"\)/);
  assert.match(vc, /guard message\.frameInfo\.isMainFrame else \{ return \}\s*inner\.userContentController/);
  assert.match(readFileSync(SWIFT, "utf8"), /"requiresPin": true/);
});
