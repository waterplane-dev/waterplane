// The iOS machine check against the Android one, on the same envelopes (ShellMachineCheckTest.java's
// cases and the collector's recorded vectors). Builds both as command-line programs in a scratch
// directory; needs swiftc (macOS) and a JDK. Run by hand after changing either side:
//   node packages/app/ios/test/machinecheck/parity.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const app = join(here, "../../..");
const javaDir = join(app, "android/app/src/main/java/dev/waterplane/app");
const scratch = mkdtempSync(join(tmpdir(), "machinecheck-"));
const run = (cmd, args, input) => execFileSync(cmd, args, { input, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "inherit"] });
run("swiftc", ["-o", join(scratch, "swift"), join(app, "ios/App/App/ShellMachineCheck.swift"), join(here, "main.swift")]);
run("javac", ["-d", scratch, join(javaDir, "ShellMachineCheck.java"), join(javaDir, "ShellBundleVerify.java"), join(here, "Harness.java")]);

const NOW = 1_797_838_200;
const keypair = () => generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const key = keypair(), otherKey = keypair();
const spkiOf = (k) => k.publicKey.export({ type: "spki", format: "der" }).toString("base64");
const spki = spkiOf(key);
const envelope = (payload, k = key, more = {}) => {
  const bytes = Buffer.from(payload);
  return JSON.stringify({ alg: "ECDSA-P256-SHA256", format: "wp-integrity-envelope/1", keyFingerprint: "x",
    payload: bytes.toString("base64"), sig: sign("sha256", bytes, k.privateKey).toString("base64"), ...more }) + "\n";
};
const report = (counter, timeUnix, changes = 0, failed = 0, more = {}) => JSON.stringify({
  checksFailed: Array.from({ length: failed }, (_, i) => ({ check: `c${i}`, reason: "r" })), counter,
  diff: { changes: Array.from({ length: changes }, (_, i) => ({ id: `x${i}`, change: "added" })), summary: "s" },
  format: "wp-integrity-report/1", timeUnix, ...more });
const machine = (counter, time, hostId, hostName, changes = 0) => report(counter, time, changes, 0, { hostId, hostName });

const enc = (s) => (s == null ? "-" : Buffer.from(String(s)).toString("base64") || "-");
const line = (op, ...a) => [op, ...a.map(enc)].join(" ");
const decode = (l) => l.split(" ").map((f) => (f.startsWith("=") ? Buffer.from(f.slice(1), "base64").toString() : null));
const answers = (cmd, args, lines) => run(cmd, args, lines.join("\n") + "\n").split("\n").slice(0, lines.length);

// ── the cases both sides answer ──
const cases = [];
const check = (env, o = {}) => cases.push(line("check", env, "spki" in o ? o.spki : spki, o.highest ?? 0, o.now ?? NOW, o.host));
const both = (env, o) => { check(env, o); cases.push(line("claimed", env), line("signed", env, spki)); };

// An extension's recorded vectors, found as the Java test finds them.
const extensions = join(app, "../extensions");
const vectorsFile = readdirSync(extensions).map((x) => join(extensions, x, "collector/fixtures/vectors.json")).find((f) => existsSync(f));
if (vectorsFile) {
  const v = JSON.parse(readFileSync(vectorsFile, "utf8"));
  for (const x of v.vectors) { check(x.envelope, { spki: v.spki }); check(x.envelope); }
} else console.log("no recorded vectors in this checkout");

const good = envelope(report(7, NOW - 180));
both(good, { highest: 6 });
for (const [c, t, ch, f] of [[7, 20, 2, 1], [7, 20, 0, 2], [7, 20, 1, 0], [1, 900, 0, 0], [1, 2400, 0, 0], [1, -3600, 0, 0], [1, -300, 0, 0], [1, 7200, 2, 0], [1, 200000, 1, 0]])
  both(envelope(report(c, NOW - t, ch, f)));
for (const highest of [6, 7, 8]) { both(good, { highest }); check(envelope(report(7, NOW - 2400, 2)), { highest }); }
check(envelope(report(1, NOW), otherKey));
check(good, { spki: null });
check(good, { spki: "" });
check(good, { spki: "AAAA" });
for (const s of [null, "  ", "{", "[]", "not json", '{"format":"wp-integrity-envelope/1"}',
  '{"alg":"ECDSA-P256-SHA256","format":"wp-integrity-envelope/1","payload":"!!","sig":"AA=="}',
  '{"alg":"ECDSA-P256-SHA256","format":"wp-integrity-envelope/1","payload":"====","sig":""}']) both(s);
// Strictness: repeated keys (escaped too), trailing text, depth, number forms, encodings.
both(good.replace('{"alg"', '{"sig":"","alg"'));
both(good.replace('{"alg"', '{"\\u0061lg":1,"alg"'));
both(good.trim() + "x");
both("\u0001 " + good + " ");
both("\u00a0" + good);
both(good.replace('"x"', '"\\q"'));
both(good.replace('"x"', "[".repeat(15) + "]".repeat(15)));
both(good.replace('"x"', "[".repeat(17) + "]".repeat(17)));
const signed = (text) => both(envelope(text));
const base = `"counter":1,"format":"wp-integrity-report/1","timeUnix":${NOW}`;
for (const extra of ['"counter":2', '"co\\u0075nter":2', '"\u00e9":1,"e\u0301":2', '"a":01', '"a":+1', '"a":1.', '"a":-0', '"a":1e400', '"a":99999999999999999999', '"a":tru', '"a":"\\ud800"'])
  signed(`{${base},${extra}}`);
for (const n of ["-1", "1.0", "1e3", "-0", '"1"', "99999999999999999999", "null"]) signed(`{"counter":${n},"format":"wp-integrity-report/1","timeUnix":${NOW}}`);
signed("\ufeff{" + base + "}");
signed(Buffer.concat([Buffer.from(`{${base},"a":"`), Buffer.from([0xff]), Buffer.from('"}')]));
signed('{"format":"wp-integrity-report/2","counter":1,"timeUnix":1}');
signed("[1]");
for (const diff of ["null", "[]", "{}", '{"changes":null}', '{"changes":{}}']) signed(`{${base},"diff":${diff}}`);
// A trailing byte after the DER signature.
const e = JSON.parse(good);
both(JSON.stringify({ ...e, sig: Buffer.concat([Buffer.from(e.sig, "base64"), Buffer.from([0])]).toString("base64") }));
// A flipped payload byte.
const p = Buffer.from(e.payload, "base64"); p[p.length - 3] ^= 1;
both(JSON.stringify({ ...e, payload: p.toString("base64") }));
// What a report is not allowed to read as.
const shaped = (diffExtra, more) => signed(`{"counter":1,"diff":{"changes":[]${diffExtra}},"format":"wp-integrity-report/1",${more}"timeUnix":${NOW}}`);
shaped("", '"collector":{"platform":"wsl"},');
shaped("", '"collector":{"platform":"macos"},');
shaped("", '"baseline":{"firstRun":true},');
shaped("", '"baseline":{"createdAt":"t","updatedAt":"t","firstRun":false},');
shaped(',"newlyBaselined":["tcc.system"]', '"baseline":{"createdAt":"a","updatedAt":"b"},');
shaped(',"notCompared":["gone"]', '"checksFailed":[],');
shaped(',"notCompared":["c0","c0"]', '"checksFailed":[{"check":"c0"}],');
shaped(',"newlyBaselined":["tcc.system","btm"]', '"baseline":{"createdAt":"t","updatedAt":"t"},');
shaped(',"newlyBaselined":["tcc.system","btm"]', '"baseline":{"createdAt":"a","updatedAt":"b"},"checksFailed":[{"check":"c0"}],');
for (const t of ["true", "false", "null", "0", '""', "[]", '{"facts":12}', '"facts left out"'])
  for (const more of ["", '"baseline":{"firstRun":true},', '"collector":{"platform":"wsl"},', '"checksFailed":[{"check":"c0"}],']) shaped("", `${more}"truncated":${t},`);
signed(`{${base},"diff":{"changes":[{"id":"x"}],"newlyBaselined":["btm"]},"truncated":true}`);
// Machines and names.
const a = envelope(machine(3, NOW - 30, "aaaaaaaa-1111", "Mac A"));
for (const host of ["aaaaaaaa-1111", "bbbbbbbb-2222"]) both(a, { host });
for (const name of ["Mac\nA", "a\u2028b\u0085c\u00a0\u200bd", "  ", "x".repeat(31) + " yz", "Büro \ud83d\ude00"]) both(envelope(machine(3, NOW, "aaaaaaaa-1111", name)), { host: "aaaaaaaa-1111" });
both(envelope(machine(3, NOW, "short", "n")), { host: "short" });
// Pin notes.
const notes = (...kv) => cases.push(line("notes", NOW, ...kv));
notes("spki.a1=k", `first=${NOW - 7200}`);
notes("removed.a1=" + (NOW - 600), "removedName.a1=studio");
notes("removed.a1=" + (NOW - 8 * 86400));
notes("spki.a1=k", "spki.b2=k", "name.a1=studio", `replaced.a1=${NOW - 3 * 3600}`, `added=${NOW - 30}`);
notes("spki.a1=k", `replaced.a1=${NOW - 30}`);

const swift = answers(join(scratch, "swift"), [], cases);
const java = answers("java", ["-cp", scratch, "dev.waterplane.app.Harness"], cases);
let differ = 0;
cases.forEach((c, i) => {
  if (swift[i] === java[i]) return;
  differ++;
  console.log("differs:", JSON.stringify(decode(c)), "\n  swift", decode(swift[i] ?? ""), "\n  java ", decode(java[i] ?? ""));
});
const words = new Set(java.map((l, i) => (cases[i].startsWith("check") ? decode(l)[0] : null)).filter(Boolean));

// ── the pin store (Swift only) ──
const A = "aaaaaaaa-1111", B = "bbbbbbbb-2222";
const at = (n, id = A, k = key) => envelope(machine(n, NOW, id, id === A ? "Mac A" : "Mac B"), k);
const steps = [
  line("reset"),
  line("verify", at(5), NOW),                        // nothing pinned
  line("pin", spki, at(5), NOW),                     // the first pin
  line("verify", at(6), NOW),
  line("verify", at(5), NOW),                        // lower: replay
  line("pin", spki, at(9), NOW),                     // same key: only raises the counter
  line("verify", at(8), NOW),
  line("verify", at(1, B, otherKey), NOW),           // another machine, not pinned
  line("verify", null, NOW),
  line("pin", spkiOf(otherKey), at(1, B, otherKey), NOW),
  line("pin", spkiOf(otherKey), at(2, A, otherKey), NOW), // replaces A's key
  line("unpin", A, NOW),
  line("verify", at(3, A, otherKey), NOW),
  line("pin", spki, at(1), NOW),                     // again, after a removal
  line("pin", spki, at(1, B, otherKey), NOW),        // not signed by that key
];
const s = answers(join(scratch, "swift"), [], steps).map(decode);
rmSync(scratch, { recursive: true, force: true });
assert.equal(differ, 0, `${differ} of ${cases.length} cases differ`);
assert.equal(words.size, 10, `words reached: ${[...words]}`);
assert.equal(s[1][0], "unpinned");
assert.deepEqual(s[2].slice(0, 3), [A, "false", "false"]);
assert.match(s[2][3], /^Machine: Mac A\n\nFingerprint:\n/);
assert.ok(s[2][3].includes(createHash("sha256").update(Buffer.from(spki, "base64")).digest("hex").slice(0, 4)));
assert.deepEqual(s[3], ["unchanged", "Machine Mac A checked just now: unchanged\nWatcher key pinned just now", "true"]);
assert.equal(s[4][0], "replay");
assert.deepEqual(s[5].slice(0, 2), [A, "true"]);
assert.equal(s[6][0], "replay", "the second pin raised the counter to 9");
assert.equal(s[7][0], "otherMachine");
assert.equal(s[8][0], "noneGiven");
assert.deepEqual(s[9].slice(0, 3), [B, "false", "true"], "another machine asks for the passcode");
assert.match(s[9][3], /Keys are already pinned for: Mac A\./);
assert.deepEqual(s[10].slice(0, 3), [A, "false", "true"]);
assert.match(s[10][3], /This replaces the key pinned for this machine/);
assert.equal(s[12][0], "otherMachine");
assert.deepEqual(s[13].slice(0, 3), [A, "false", "true"], "after a removal");
assert.deepEqual(s[14], [null]);
console.log(`parity: ${cases.length} cases agree; pin store: ${steps.length} steps ok`);
