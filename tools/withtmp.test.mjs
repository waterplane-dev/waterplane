// scripts/with-tmp.mjs (and scripts/lib-testhang.mjs, the last test): the per-run TMPDIR that every test run is given. Pinned because its whole job is
// "nothing accumulates" (67k leftovers, 26 GB, once failed a push) and a failure of that job is silent.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const WRAP = resolve(dirname(fileURLToPath(import.meta.url)), "..", "scripts", "with-tmp.mjs");

function run(base, script, extra = {}) {
  return spawnSync(process.execPath, [WRAP, process.execPath, "-e", script], {
    env: { ...process.env, WP_TMP_BASE: base, WP_TMP_SWEPT: "", ...extra },
    encoding: "utf8",
  });
}
function withBase(fn) {
  const base = mkdtempSync(join(tmpdir(), "wp-withtmp-"));
  try { return fn(base); } finally {
    try { chmodSync(join(base, "x"), 0o700); } catch { /* none */ }
    rmSync(base, { recursive: true, force: true });
  }
}

test("the run's dir is gone afterwards, whatever the command left in it", () => withBase((base) => {
  const r = run(base, `const d=process.env.TMPDIR;require("fs").mkdirSync(d+"/waterplane-x-AbCdEf/a",{recursive:true});require("fs").writeFileSync(d+"/.node-1","x");process.stdout.write(d)`);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /wpt-/);
  assert.deepEqual(readdirSync(base), []);
  assert.match(r.stderr, /left in the run's temp dir/);
}));

test("a read-only tree inside the dir does not keep it alive", () => withBase((base) => {
  const r = run(base, `const fs=require("fs"),d=process.env.TMPDIR+"/ro/inner";fs.mkdirSync(d,{recursive:true});fs.writeFileSync(d+"/f","x");fs.chmodSync(d,0o555);fs.chmodSync(process.env.TMPDIR+"/ro",0o555)`);
  assert.equal(r.status, 0);
  assert.deepEqual(readdirSync(base), []);
  assert.doesNotMatch(r.stderr, /could not remove/);
}));

test("the exit code of the command is the exit code of the run, dir removed on failure too", () => withBase((base) => {
  const r = run(base, `process.exit(3)`);
  assert.equal(r.status, 3);
  assert.deepEqual(readdirSync(base), []);
}));

test("a dir of a killed wrapper is reaped; a live one, a pid-less one and a stranger's are not", () => withBase((base) => {
  const mk = (name, pid) => { mkdirSync(join(base, name)); if (pid != null) writeFileSync(join(base, name, ".pid"), String(pid)); };
  const gone = 2_000_000_000; // above any pid_max: certainly not running
  mk("wpt-dead", gone);
  mk("wpt-live", process.pid);
  mk("wpt-nopid", null);
  mk("keepme", gone);
  const r = run(base, "");
  assert.equal(r.status, 0);
  assert.deepEqual(readdirSync(base).sort(), ["keepme", "wpt-live", "wpt-nopid"]);
  assert.ok(existsSync(join(base, "keepme")));
}));

test("a test file that something keeps alive after its last test is a failure with a name, and no test is cut off or dropped", () => withBase((base) => {
  const write = (name, text) => { const f = join(base, name); writeFileSync(f, `import { test } from "node:test"; import { createServer } from "node:net"; const wait = (ms) => new Promise((r) => setTimeout(r, ms));\n${text}`); return f; };
  const files = [
    write("leaves.test.mjs", `test("fine", () => {}); test("leaves a server", () => { createServer().listen(0, "127.0.0.1"); });`),
    write("outoftime.test.mjs", `test("runs out of time", { timeout: 100 }, async () => { createServer().listen(0, "127.0.0.1"); await wait(1000); });`),
    write("slow.test.mjs", `test("first", () => {}); await wait(200); test("longer than the limit", async () => { await wait(4000); }); await wait(200); test("the last one", () => {});`),
    write("fakeclock.test.mjs", `import { mock } from "node:test"; mock.timers.enable({ apis: ["setTimeout"] }); test("a fake clock", () => {}); test("runs far ahead", () => { mock.timers.tick(1e6); mock.timers.reset(); });`),
  ];
  const env = { ...process.env, WP_TEST_HANG_MS: "3000" };
  delete env.NODE_TEST_CONTEXT; // or node takes this for one of its own files
  const r = spawnSync(process.execPath, ["--import", resolve(dirname(WRAP), "lib-testtmp.mjs"), "--test", "--test-reporter=spec", ...files], { env, encoding: "utf8", timeout: 60_000 });
  assert.equal(r.signal, null, "it ended by itself");
  assert.notEqual(r.status, 0);
  const all = r.stdout + r.stderr;
  for (const name of ["leaves", "outoftime"]) assert.match(all, new RegExp(`\\[testhang\\] ${name}\\.test\\.mjs: .*TCPServerWrap`));
  assert.match(all, /✖ \S*leaves\.test\.mjs/, "all its tests passed, and the file failed");
  assert.doesNotMatch(all, /\[testhang\] (slow|fakeclock)/);
  for (const name of ["fine", "leaves a server", "first", "longer than the limit", "the last one", "a fake clock", "runs far ahead"]) assert.match(all, new RegExp(`✔ ${name} `));
}));
