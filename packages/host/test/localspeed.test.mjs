/** A local model's speed off the runner's log (`localspeed.ts`): real ollama lines of 2026-12-31. R-local-models-009. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { SpeedLog, blobOf, createSpeedReader } = await import("../dist/localspeed.js");
const { parseRunnerLog } = await import("../dist/localusage.js");

const A = "8088c24b807ccac3dbf05b0f8a92e6588ecc818a5fb29a942658308c5d8c0097";
const B = "b559938ab7a0392fc9ea9675b82280f2a15669ec3e0e0fc491c9cb0a7681cf94";
const start = (sha) => `time=2026-12-31T17:37:42.846+01:00 level=INFO source=llama_server.go:580 msg="starting llama-server" cmd="/Applications/Ollama.app/Contents/Resources/llama-server --model /u/.ollama/models/blobs/sha256-${sha} --port 59477"`;
const READ = "slot print_timing: id  0 | task 16 | prompt processing, n_tokens =  10752, progress = 0.70, t =  20.00 s / 537.72 tokens per second";
const WRITE = "slot print_timing: id  0 | task 52035 | n_gen =    404, tg =  44.59 t/s, tg_3s =  44.23 t/s";
const PEVAL = "slot print_timing: id  0 | task 52035 | prompt eval time =      27.36 ms /     1 tokens (   27.36 ms per token,    36.55 tokens per second)";
const EVAL = "slot print_timing: id  0 | task 52035 |        eval time =   10641.63 ms /   474 tokens (   22.50 ms per token,    44.45 tokens per second)";
const TOTAL = "slot print_timing: id  0 | task 52035 |       total time =   10668.99 ms /   475 tokens";
const RELEASE = "slot      release: id  0 | task 52035 | stop processing: n_tokens = 43279, truncated = 0";
const PS = '[GIN] 2026/12/31 - 18:02:10 | 200 | 34.833µs |       127.0.0.1 | GET      "/api/ps"';
const POST = '[GIN] 2026/12/31 - 18:02:11 | 200 |   10.73s |       127.0.0.1 | POST     "/v1/messages?beta=true"';
const fold = (...ls) => { const s = new SpeedLog(); ls.forEach((l) => s.line(l)); return s; };

test("R-local-models-009 reading, then writing, then the last answer with when it ended", () => {
  assert.deepEqual(fold(READ).reading(), { phase: "reading", tokPerSec: 537.72, pct: 70 });
  assert.deepEqual(fold(WRITE).reading(), { phase: "writing", tokPerSec: 44.23 });
  const done = fold(WRITE, PEVAL, EVAL, TOTAL, RELEASE, PS, POST).reading();
  assert.equal(done.phase, "done");
  assert.ok(Math.abs(done.tokPerSec - 44.54) < 0.01);
  assert.equal(done.at, new Date(2026, 11, 31, 18, 2, 11).getTime(), "the POST that closed it, not a poll of /api/ps");
});

test("a cancelled request leaves no live speed; a new server start forgets the old model's", () => {
  assert.equal(fold(READ, "srv          stop: cancel task, id_task = 16").reading(), null);
  assert.equal(fold(EVAL, POST, start(A)).reading(), null);
  assert.equal(fold(EVAL.replace("474", "  3")).reading(), null, "three tokens are no speed");
});

test("the speed goes to one model only, by its own file; two resident ⇒ absent, also after one has gone", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "waterplane-speed-")), "server.log");
  writeFileSync(file, [start(A), WRITE, ""].join("\n"));
  const read = createSpeedReader({ file: () => file, blob: async (n) => ({ a: A, b: B })[n] ?? null });
  const m = (name) => ({ name, size: 1, vram: 1 });
  assert.equal((await read([m("a")]))[0].speed.tokPerSec, 44.23);
  assert.equal((await read([m("b")]))[0].speed, undefined, "the lines are a's");
  assert.ok((await read([m("a"), m("b")])).every((x) => !x.speed));
  assert.equal((await read([m("a")]))[0].speed, undefined, "what was logged while two were loaded is nobody's");
  appendFileSync(file, WRITE.replace("44.23", "41.00") + "\n" + WRITE.replace("44.23", "9.99"));
  assert.equal((await read([m("a")]))[0].speed.tokPerSec, 41, "a line still being written waits");
  assert.deepEqual(await createSpeedReader({ file: () => file + ".none" })([m("a")]), [m("a")], "no log: absent, no throw");
});

test("a server start far behind the tail is still found, and a log without one names nobody", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "waterplane-speed-")), "server.log");
  const filler = (PS + "\n").repeat(Math.ceil((3 * 1024 * 1024) / PS.length));
  writeFileSync(file, start(B) + "\n" + start(A) + "\n" + filler + WRITE + "\n");
  const blob = async (n) => ({ a: A, b: B })[n] ?? null, m = (name) => ({ name, size: 1, vram: 1 });
  assert.equal((await createSpeedReader({ file: () => file, blob })([m("a")]))[0].speed.tokPerSec, 44.23);
  assert.equal((await createSpeedReader({ file: () => file, blob })([m("b")]))[0].speed, undefined);
  writeFileSync(file, filler + WRITE + "\n");
  assert.equal((await createSpeedReader({ file: () => file, blob })([m("a")]))[0].speed, undefined);
});

test("blobOf reads the model file, never an adapter or a comment", () => {
  assert.equal(blobOf({ modelfile: `# FROM x\nFROM /u/blobs/sha256-${A}\nPARAMETER x 1` }), A);
  assert.equal(blobOf({ modelfile: "FROM qwen" }), null);
  assert.equal(blobOf(null), null);
});

test("the ledger moves on past a cancelled request, and still counts the next one", () => {
  const np = (t) => `slot   operator(): id  0 | task ${t} | new prompt, n_ctx_slot = 262144, n_keep = 4, task.n_tokens = 33225`;
  const five = '[GIN] 2026/12/31 - 18:02:01 | 500 |    1.03s |       127.0.0.1 | POST     "/v1/messages?beta=true"';
  for (const stop of ["srv          stop: cancel task, id_task = 7", RELEASE.replace("52035", "7")]) {
    const buf = Buffer.from([np(7), stop, five, np(52035), PEVAL, EVAL, TOTAL, RELEASE, POST, ""].join("\n"));
    const { events, consumed } = parseRunnerLog(buf);
    assert.equal(consumed, buf.length);
    assert.deepEqual(events.map((e) => e.timing?.genTok), [474]);
  }
});
