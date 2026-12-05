/**
 * `update` snapshots the host's stores before it switches versions, and
 * `--rollback` / `--restore-state` put them back (`cli/statesnap.ts`). Plus the
 * two sentences that used to assume a git checkout and now say what to do in a
 * release install too.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BRAND } from "@waterplane/shared";

process.env[`${BRAND.envPrefix}ROOT`] ??= mkdtempSync(join(tmpdir(), "wp-snap-root-"));
const { isNeverRestored, isSnapshotFile, newerSchemaNote, readSnapshot, restoreState, scrubSnapshot, snapshotState } = await import("../dist/cli/statesnap.js");

function fixture() {
  const base = mkdtempSync(join(tmpdir(), "wp-snap-"));
  const state = join(base, "state");
  mkdirSync(join(state, "screenlogs"), { recursive: true });
  writeFileSync(join(state, "intents.json"), JSON.stringify({ schema: 3, intents: [{ id: "a" }] }));
  writeFileSync(join(state, "auth.json"), "{}", { mode: 0o600 });
  writeFileSync(join(state, "devs.json"), "{}", { mode: 0o600 });
  writeFileSync(join(state, "intents-archive.jsonl"), "{}\n");
  writeFileSync(join(state, "acks.json.corrupt-2026"), "evidence");
  writeFileSync(join(state, ".intents.json.123.tmp"), "half");
  writeFileSync(join(state, "screenlogs", "big.log"), "x".repeat(1000));
  symlinkSync(join(state, "intents.json"), join(state, "link.json"));
  return { base, state, snap: join(base, "data", "state-snapshots", "0.1.0") };
}

test("which files a snapshot carries: the stores, never evidence, tmp files or dot-files", () => {
  assert.equal(isSnapshotFile("intents.json"), true);
  assert.equal(isSnapshotFile("intents-archive.jsonl"), true);
  assert.equal(isSnapshotFile("intents.json.bak"), true);
  assert.equal(isSnapshotFile("auth.json.corrupt-2026-10-05T10-00-00-000Z"), false);
  assert.equal(isSnapshotFile(".intents.json.1.tmp"), false);
  assert.equal(isSnapshotFile("screen.log"), false);
});

test("snapshot copies the stores (keeping a secret's mode), then a rollback restores them and keeps the newer state", () => {
  const { state, snap } = fixture();
  const meta = snapshotState(state, snap, { from: "0.1.0", to: "0.2.0" });
  assert.deepEqual(meta.files, ["devs.json"]);
  assert.equal(statSync(join(snap, "devs.json")).mode & 0o777, 0o600);
  assert.equal(readSnapshot(snap)?.from, "0.1.0");
  // The newer host converts a store and writes one of its own.
  writeFileSync(join(state, "intents.json"), JSON.stringify({ schema: 4, intents: [] }));
  writeFileSync(join(state, "newstore.json"), "{}");
  const r = restoreState(state, snap);
  assert.deepEqual(r.restored.sort(), ["devs.json"]);
  assert.equal(JSON.parse(readFileSync(join(state, "intents.json"), "utf8")).schema, 4, "queued work is never put back");
  assert.equal(existsSync(join(state, "newstore.json")), false);
  assert.ok(r.keptIn, "what was replaced is kept, never deleted");
  assert.ok(readdirSync(r.keptIn).includes("newstore.json"));
  assert.equal(readFileSync(join(state, "acks.json.corrupt-2026"), "utf8"), "evidence", "evidence is not touched");
  assert.ok(existsSync(join(state, "screenlogs", "big.log")));
});

test("a rollback never puts back sign-ins, keys, acks or queued work, even from an old snapshot that carries them", () => {
  const { base, state, snap } = fixture();
  for (const n of ["auth.json", "devices.json", "update-key.json", "lan-tls.json", "acks.json", "intents.json", "sent.json", "deliveries.json", "auth.json.bak"]) assert.equal(isNeverRestored(n), true, n);
  assert.equal(isNeverRestored("settings.json"), false);
  // A snapshot written before the list existed: it holds the week-old auth.json.
  mkdirSync(snap, { recursive: true });
  writeFileSync(join(snap, "auth.json"), '{"old":true}');
  writeFileSync(join(snap, "devices.json"), '{"old":true}');
  writeFileSync(join(snap, "snapshot.json"), JSON.stringify({ from: "0.1.0", to: "0.2.0", at: 1, stateDir: state, files: ["auth.json", "devices.json"] }));
  writeFileSync(join(state, "auth.json"), '{"rotated":true}');
  const r = restoreState(state, snap);
  assert.deepEqual(r.restored, []);
  assert.equal(readFileSync(join(state, "auth.json"), "utf8"), '{"rotated":true}', "today's sign-ins stay");
  assert.equal(r.at, 1);
  void base;
});

test("peers, the kids' PIN, push, follow-up launches, the halt and ask rules are never put back either", () => {
  const { state, snap } = fixture();
  const names = ["peers.json", "passive-pin.json", "push-subs.json", "vapid.json", "followup-launched.json", "halt.json", "askrules.json"];
  for (const n of names) { assert.equal(isNeverRestored(n), true, n); writeFileSync(join(state, n), '{"now":true}'); }
  const meta = snapshotState(state, snap, { from: "0.1.0", to: "0.2.0" });
  for (const n of names) assert.equal(meta.files.includes(n), false, `${n} is not snapshotted`);
  // An older snapshot that carries a stale PIN and no halt.
  writeFileSync(join(snap, "passive-pin.json"), '{"old":true}');
  writeFileSync(join(snap, "snapshot.json"), JSON.stringify({ ...meta, files: [...meta.files, "passive-pin.json"] }));
  restoreState(state, snap);
  for (const n of names) assert.equal(readFileSync(join(state, n), "utf8"), '{"now":true}', `${n} stays as it is now`);
});

test("lan-browser.json (the LAN browser certificate and its pin) is never put back, and scrubSnapshot removes a stale copy", () => {
  const { state, snap } = fixture();
  assert.equal(isNeverRestored("lan-browser.json"), true);
  assert.equal(isNeverRestored("lan-browser.json.bak"), true);
  writeFileSync(join(state, "lan-browser.json"), '{"now":true}');
  const meta = snapshotState(state, snap, { from: "0.1.0", to: "0.2.0" });
  assert.equal(meta.files.includes("lan-browser.json"), false, "not snapshotted");
  writeFileSync(join(snap, "lan-browser.json"), '{"old":true}');
  writeFileSync(join(snap, "snapshot.json"), JSON.stringify({ ...meta, files: [...meta.files, "lan-browser.json"] }));
  const m = scrubSnapshot(snap);
  assert.equal(m.files.includes("lan-browser.json"), false);
  assert.equal(readdirSync(snap).includes("lan-browser.json"), false, "the stale copy is removed from the snapshot");
  assert.equal(readFileSync(join(state, "lan-browser.json"), "utf8"), '{"now":true}');
  restoreState(state, snap);
  assert.equal(readFileSync(join(state, "lan-browser.json"), "utf8"), '{"now":true}', "a restore leaves today's certificate");
});

test("scrubSnapshot takes the never-restore stores out of an existing snapshot, so the older version's own restore cannot bring them back", () => {
  const { state, snap } = fixture();
  mkdirSync(snap, { recursive: true });
  for (const n of ["auth.json", "devices.json", "update-key.json", "acks.json", "halt.json"]) writeFileSync(join(snap, n), '{"old":true}');
  writeFileSync(join(snap, "intents.json"), JSON.stringify({ schema: 3, intents: [] }));
  writeFileSync(join(snap, "settings.json"), '{"keep":true}');
  writeFileSync(join(snap, "snapshot.json"), JSON.stringify({ from: "0.1.0", to: "0.2.0", at: 5, stateDir: state, files: ["acks.json", "auth.json", "devices.json", "halt.json", "intents.json", "settings.json", "update-key.json"] }));
  const m = scrubSnapshot(snap);
  assert.deepEqual(m.files, ["settings.json"]);
  assert.deepEqual(m.schemas, { "intents.json": 3 }, "the schema the older host wrote is kept");
  assert.deepEqual(readdirSync(snap).sort(), ["settings.json", "snapshot.json"]);
  assert.deepEqual(readSnapshot(snap).files, ["settings.json"]);
  assert.equal(scrubSnapshot(join(state, "nope")), null);
  // Idempotent, and a second pass changes nothing.
  assert.deepEqual(scrubSnapshot(snap).files, ["settings.json"]);
});

test("a rollback over a store the newer host converted keeps it and says it is read-only for the older version", () => {
  const { state, snap } = fixture();
  const meta = snapshotState(state, snap, { from: "0.1.0", to: "0.2.0" });
  assert.deepEqual(meta.schemas, { "intents.json": 3 });
  writeFileSync(join(state, "intents.json"), JSON.stringify({ schema: 4, intents: [] }));
  const r = restoreState(state, snap);
  assert.deepEqual(r.newerSchema, [{ name: "intents.json", now: 4, then: 3 }]);
  assert.match(newerSchemaNote(r), /intents\.json \(format 4, this version knows 3\).*read-only/);
  // Same schema as the snapshot: nothing to say.
  writeFileSync(join(state, "intents.json"), JSON.stringify({ schema: 3, intents: [] }));
  assert.deepEqual(restoreState(state, snap).newerSchema, []);
  assert.equal(newerSchemaNote({ newerSchema: [] }), "");
});

test("a second snapshot of the same version replaces the first, and a missing state dir is an empty snapshot", () => {
  const { base, state, snap } = fixture();
  snapshotState(state, snap, { from: "0.1.0", to: "0.2.0" });
  const empty = snapshotState(join(base, "nope"), snap, { from: "0.1.0", to: "0.3.0" });
  assert.deepEqual(empty.files, []);
  assert.equal(readSnapshot(snap)?.to, "0.3.0");
  assert.deepEqual(readdirSync(snap), ["snapshot.json"]);
});

test("restore without a snapshot refuses rather than guessing", () => {
  const { base, state } = fixture();
  assert.throws(() => restoreState(state, join(base, "none")), /no state snapshot/);
  assert.ok(existsSync(join(state, "intents.json")), "nothing was moved");
});

test("the state-move refusal says what to do in a checkout AND in a release install", async () => {
  const { stateMoveRefusedSentence } = await import("../dist/branddirs.js");
  const s = stateMoveRefusedSentence("/old", "/new", "http://127.0.0.1:8770");
  assert.match(s, /npm run restart/);
  assert.match(s, /git checkout/);
  assert.match(s, /release install/);
  assert.match(s, new RegExp(`${BRAND.slug} service status`));
});

test("a dist without build-id.txt says what to do in a checkout AND in a release install", async () => {
  const { NO_BUILD_ID_REASON } = await import("../dist/webbundle.js");
  assert.match(NO_BUILD_ID_REASON, /npm run build/);
  assert.match(NO_BUILD_ID_REASON, /git checkout/);
  assert.match(NO_BUILD_ID_REASON, /release install/);
});
