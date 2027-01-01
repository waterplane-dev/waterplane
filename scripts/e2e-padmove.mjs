// `POST /api/pad/move` through a live host (`host/padmove.ts`, R-queue-030): the retired prompt pad's
// notes become backlog rows once, whoever asks and however often. Invented notes, a root of its own.
//
// Asserts:
//   1. two clients asking at the same moment for the same pad get the same answer
//   2. every note is exactly ONE row: held, its words whole, with the note's date; a chain keeps its steps
//   3. a note without a repo is in a workspace's backlog; one whose repo is gone too, naming its old folder
//   4. asked again, and again after a host RESTART: the same answer, no new row, none after a row was deleted
//   5. an edited note is a new row
//   6. nothing starts, with the global auto switch ON
//   7. a browser page of another origin is refused, and so is a body without notes
import "./lib-tmuxiso.mjs"; // tmux in a socket dir of its own, killed on exit
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { bootHost, readIntents } from "./lib-e2e.mjs";
import { watchdog } from "./lib-watchdog.mjs";
import { E, SLUG, STATE as STATE_NAME, rootEnv } from "./lib-brand.mjs";

let failed = false;
const check = (c, l) => { console.log(`${c ? "PASS" : "FAIL"}: ${l}`); if (!c) failed = true; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ROOT = realpathSync(mkdtempSync(join(tmpdir(), `${SLUG}-padmove-`)));
const REPO = join(ROOT, "alpha");
mkdirSync(REPO);
execFileSync("git", ["init", "-q", REPO]);
const env = { ...rootEnv(ROOT), [E.WORKSPACE_DIR]: join(ROOT, "Workspace") }; // one root for both boots
const STATE = join(ROOT, STATE_NAME);
let h = await bootHost({ tag: "padmove", quiet: true, env });
const dog = watchdog(async () => { console.log("FAIL: e2e-padmove hung"); await h.stop(); process.exit(1); }, 90_000);

const SEP14 = Date.UTC(2026, 8, 14);
const long = `  first line\n${"word ".repeat(4000)}last  `;
const notes = [
  { id: "n1", text: long, cwd: REPO, ts: SEP14 },
  { id: "n2", text: "step one", steps: ["step two", "step three"], cwd: REPO, ts: SEP14 + 1 },
  { id: "n3", text: "belongs nowhere", ts: SEP14 + 2 },
  { id: "n4", text: "its repo is gone", cwd: join(ROOT, "deleted"), ts: SEP14 + 3 },
];
const move = async (list, headers = {}) => {
  const r = await fetch(`${h.base}/api/pad/move`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ notes: list }) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const rows = () => readIntents(join(STATE, "intents.json")).filter((r) => String(r.id).startsWith("pad-"));
/** Waiting, in the store's two words for it: never fired, no session. */
const waits = (r) => (r.state === "queued" || r.state === "blocked") && !r.sessionId && !r.startedAt;
const byId = (a) => Object.fromEntries((a.json?.moved ?? []).map((m) => [m.id, m]));

try {
  const ws = new WebSocket(`ws://127.0.0.1:${h.port}/ws`);
  await new Promise((r, j) => { ws.once("open", r); ws.once("error", j); });
  ws.send(JSON.stringify({ t: "hello", protocol: 1 }));
  ws.send(JSON.stringify({ t: "backlog.setAuto", enabled: true }));
  await sleep(200);

  const [one, two] = await Promise.all([move(notes), move([...notes].reverse())]);
  check(one.status === 200 && one.json.moved.length === 4 && one.json.refused.length === 0, `all four notes are named (${one.status} ${JSON.stringify(one.json?.refused)})`);
  check(JSON.stringify(byId(one)["n1"]) === JSON.stringify(byId(two)["n1"]) && notes.every((n) => byId(one)[n.id].itemId === byId(two)[n.id].itemId), "two clients at once get the same rows");
  check(rows().length === 4, `one row per note (${rows().length})`);

  const row = (id) => rows().find((r) => r.id === byId(one)[id].itemId);
  check(row("n1").payload.steps[0] === long, "the words are whole, spaces and all");
  check(JSON.stringify(row("n2").payload.steps) === JSON.stringify(["step one", "step two", "step three"]), "the chain keeps its steps");
  check(rows().every((r) => r.manual === true && waits(r) && !r.rescued && r.origin.startsWith("pad:")), "every row is held, marked as the pad's, and no alarm");
  check(row("n1").origin === `pad:${SEP14}`, "with the note's own date");
  check(row("n1").cwd === REPO, "a note with a repo is in it");
  check(row("n4").origin === `pad:${SEP14 + 3}:${join(ROOT, "deleted")}` && row("n3").origin === `pad:${SEP14 + 2}`, "a note that ended elsewhere names the folder it was written for");
  check(row("n3").cwd === join(ROOT, "Workspace") && row("n4").cwd === row("n3").cwd, `the other two are in the workspace (${row("n3").cwd})`);

  const again = await move(notes);
  check(JSON.stringify(byId(again)) === JSON.stringify(byId(one)) && rows().length === 4, "asked again: the same answer, no new row");

  ws.send(JSON.stringify({ t: "backlog.remove", id: byId(one)["n3"].itemId }));
  await sleep(300);
  check(rows().length === 3, "the person deletes one of the rows");
  ws.close();
  await h.stop();
  h = await bootHost({ tag: "padmove", quiet: true, env });
  const later = await move(notes);
  check(JSON.stringify(byId(later)) === JSON.stringify(byId(one)), "after a restart: still the same answer");
  check(rows().length === 3, "and the deleted row does not come back");

  const edited = await move([{ ...notes[2], text: "belongs nowhere, reworked", ts: SEP14 + 9 }]);
  check(edited.json.moved.length === 1 && rows().length === 4, "an edited note is a row of its own");
  await sleep(2500); // past a tick of the store, with auto on
  check(rows().every(waits), "nothing was started");
  const lines = readFileSync(join(STATE, "pad-archive.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  check(lines.length === 5 && lines.some((l) => l.note.text === long), "the raw notes are kept once each beside the store");

  check((await move(notes, { origin: "https://evil.example" })).status === 403, "a page of another origin is refused");
  check((await move("no list")).status === 409, "a body without notes is refused in words");
} catch (e) {
  check(false, `threw: ${e?.stack ?? e}`);
} finally {
  clearTimeout(dog);
  await h.stop();
}
process.exit(failed ? 1 : 0);
