// Read aloud's downloads: a file is installed only when its size and sha256 are the pinned ones, whatever the
// server does; the program is the one expected member of its archive or nothing; the disk margin is said in numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, linkSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { D, fileServer, load, programArchive, scratch, sha256, tarOf, wait } from "./lib.mjs";

const { diskRefusal, downloadVerified, folderBytes, hasFile, layoutOf, pinnedName, programDir, programPath, sweepTmp, sweepUnpinned, unpackProgram, KEEP_FREE_BYTES } = await load("host/files");
const { Programs } = await load("host/proc");

const BYTES = Buffer.alloc(200_000, "sound");
const pinned = (srv, over = {}) => ({ file: "f.bin", url: `${srv.base}/f.bin`, bytes: BYTES.length, sha256: sha256(BYTES), ...over });

test("a verified download lands under its name, private, with nothing left in tmp", async (t) => {
  const dir = scratch(t), srv = await fileServer(t, { "f.bin": BYTES }), l = layoutOf(join(dir, "data")), seen = [];
  await downloadVerified({ file: pinned(srv), dest: join(l.voices, "v"), tmp: l.tmp, onProgress: (n) => seen.push(n) });
  assert.deepEqual(readFileSync(join(l.voices, "v")), BYTES);
  assert.equal(seen.at(-1), BYTES.length); assert.deepEqual([...seen].sort((a, b) => a - b), seen);
  assert.deepEqual(readdirSync(l.tmp), []);
  for (const d of [l.voices, l.tmp]) assert.equal(statSync(d).mode & 0o777, 0o700, d);
  assert.equal(statSync(join(l.voices, "v")).mode & 0o777, 0o600);
});

test("too long, too short, other bytes, a refusal, a cut line and no server: a sentence, and nothing installed", async (t) => {
  const dir = scratch(t), l = layoutOf(dir), dest = join(l.voices, "v");
  const srv = await fileServer(t, {
    "f.bin": BYTES,
    "cut": (_q, res) => { res.writeHead(200, { "content-length": BYTES.length }); res.write(BYTES.subarray(0, 1000)); setTimeout(() => res.destroy(), 20); },
  });
  const cases = [
    [pinned(srv, { bytes: 100 }), /larger than it should be/],
    [pinned(srv, { bytes: 200_001 }), /is 200000 bytes and should be 200001/],
    [pinned(srv, { sha256: "0".repeat(64) }), /did not match its published checksum/],
    [pinned(srv, { url: `${srv.base}/none` }), /answered 404/],
    [pinned(srv, { url: `${srv.base}/cut` }), /was cut off/],
    [pinned(srv, { url: "http://127.0.0.1:1/f.bin" }), /could not reach 127\.0\.0\.1:1/],
  ];
  for (const [file, words] of cases) {
    await assert.rejects(downloadVerified({ file, dest, tmp: l.tmp }), words);
    assert.equal(existsSync(dest), false, String(words)); assert.deepEqual(readdirSync(l.tmp), [], String(words));
  }
});

test("a download that stalls, runs past its limit or is stopped ends by itself", async (t) => {
  const dir = scratch(t), l = layoutOf(dir), dest = join(l.voices, "v");
  const srv = await fileServer(t, {
    "stall": (_q, res) => { res.writeHead(200); res.write(BYTES.subarray(0, 500)); },
    "drip": (_q, res) => { res.writeHead(200); const i = setInterval(() => res.write("x"), 20); res.on("close", () => clearInterval(i)); },
  });
  const get = (name, o) => downloadVerified({ file: pinned(srv, { url: `${srv.base}/${name}` }), dest, tmp: l.tmp, ...o });
  await assert.rejects(get("stall", { idleMs: 100 }), /stalled: nothing arrived for 1 seconds/);
  await assert.rejects(get("drip", { idleMs: 5000, deadlineMs: 200 }), /took longer than 1 seconds/);
  const ac = new AbortController(); setTimeout(() => ac.abort(), 50);
  await assert.rejects(get("drip", { signal: ac.signal }), /was stopped/);
  await assert.rejects(get("drip", { signal: AbortSignal.abort() }), /was stopped/);
  assert.deepEqual(readdirSync(l.tmp), []); assert.equal(existsSync(dest), false);
});

test("the disk margin: both numbers in the sentence, and room exactly to the margin is enough", () => {
  assert.equal(diskRefusal(KEEP_FREE_BYTES + 233e6, 233e6), null);
  assert.match(diskRefusal(KEEP_FREE_BYTES + 233e6 - 1, 233e6), /needs 233 MB plus 2\.1 GB kept free, but only 2\.4 GB is free/);
});

/** Pack, "download" and unpack; answers the layout and the program's pin. */
async function unpack(dir, archiveOf) {
  const l = layoutOf(join(dir, "data")), stem = "pocket-tts-1.0-test", bytes = archiveOf(stem);
  mkdirSync(l.tmp, { recursive: true });
  const archive = join(dir, "a.tar.gz"); writeFileSync(archive, bytes);
  const file = { file: `${stem}.tar.gz`, url: "http://127.0.0.1/", bytes: bytes.length, sha256: sha256(bytes) };
  await unpackProgram(new Programs(), archive, file, l);
  return { l, file };
}

test("only the program comes out of its archive, executable, in a folder named after the pin", async (t) => {
  const dir = scratch(t);
  const { l, file } = await unpack(dir, (stem) => programArchive(dir, stem, { record: join(dir, "r") }));
  assert.deepEqual(readdirSync(programDir(l, file)), ["pocket-tts"], "the LICENSE beside it stays in the archive");
  assert.equal(statSync(programPath(l, file)).mode & 0o777, 0o755);
  assert.match(programDir(l, file), new RegExp(`pocket-tts-1\\.0-test\\.${file.sha256.slice(0, 8)}$`));
  assert.deepEqual(readdirSync(l.tmp), []);
});

test("a link, a folder, an empty file or no program at all in the archive: refused, nothing installed", async (t) => {
  const dir = scratch(t);
  const makers = {
    symlink: (at) => symlinkSync("/bin/sh", join(at, "pocket-tts")),
    hardlink: (at) => { writeFileSync(join(at, "a-first"), "x"); linkSync(join(at, "a-first"), join(at, "pocket-tts")); },
    folder: (at) => { mkdirSync(join(at, "pocket-tts")); writeFileSync(join(at, "pocket-tts", "evil"), "x"); },
    empty: (at) => writeFileSync(join(at, "pocket-tts"), ""),
    none: (at) => writeFileSync(join(at, "README"), "x"),
  };
  for (const [name, make] of Object.entries(makers)) {
    if (name === "hardlink") {
      // tar may store either name first; when the program is the first one it is an ordinary file.
      await unpack(join(dir, name), (stem) => { mkdirSync(join(dir, name), { recursive: true }); return tarOf(join(dir, name), stem, make); }).catch((e) => assert.match(e.message, /does not hold what it should/));
      continue;
    }
    mkdirSync(join(dir, name), { recursive: true });
    await assert.rejects(unpack(join(dir, name), (stem) => tarOf(join(dir, name), stem, make)), /does not hold what it should/, name);
    assert.equal(existsSync(join(dir, name, "data/program")), false, name);
    assert.deepEqual(readdirSync(join(dir, name, "data/tmp")), [], name);
  }
});

test("start empties tmp; an older release's files go, the pinned ones stay", async (t) => {
  const dir = scratch(t), l = layoutOf(dir);
  await sweepTmp(l); // no folder yet: nothing to do, nothing made
  assert.equal(existsSync(l.tmp), false);
  for (const d of [l.tmp, join(l.tmp, "x.unpack"), l.model, l.voices, join(l.program, "old")]) mkdirSync(d, { recursive: true });
  for (const f of [join(l.tmp, "1.part"), join(l.tmp, "x.unpack/y"), join(l.model, "old.bin"), join(l.voices, "keep"), join(l.program, "old/pocket-tts")]) writeFileSync(f, "12345");
  assert.equal(await folderBytes(dir), 25);
  await sweepTmp(l); assert.deepEqual(readdirSync(l.tmp), []);
  await sweepUnpinned(l, new Set([join(l.voices, "keep")]));
  assert.deepEqual([readdirSync(l.model), readdirSync(l.voices), readdirSync(l.program)], [[], ["keep"], []]);
  assert.equal(await hasFile(join(l.voices, "keep"), 5), true); assert.equal(await hasFile(join(l.voices, "keep"), 6), false);
  symlinkSync(join(l.voices, "keep"), join(l.voices, "link")); assert.equal(await hasFile(join(l.voices, "link"), 5), false, "a link is never an installed file");
});

test("a new pin of the same size is another name", () => {
  const f = { file: "alba.safetensors", url: "", bytes: 5, sha256: "4206b719aa" };
  assert.equal(pinnedName(f), "alba.4206b719.safetensors");
  assert.notEqual(pinnedName(f), pinnedName({ ...f, sha256: "ffff0000aa" }));
});

test("a program that ignores everything is ended by its time limit, and killAll ends what runs", async (t) => {
  const programs = new Programs(), o = { env: { PATH: "/usr/bin:/bin" }, cwd: scratch(t), timeoutMs: 60_000 };
  assert.equal((await programs.run("/bin/sleep", ["30"], { ...o, timeoutMs: 100 })).ended, "time");
  const long = programs.run("/bin/sleep", ["30"], o); await wait(50); programs.killAll();
  assert.equal((await long).signal, "SIGKILL");
  assert.equal((await programs.run(join(o.cwd, "none"), [], o)).spawnError, "ENOENT");
  assert.equal((await programs.run("/bin/sleep", ["30"], { ...o, signal: AbortSignal.abort() })).ended, "stopped");
  assert.ok(D);
});
