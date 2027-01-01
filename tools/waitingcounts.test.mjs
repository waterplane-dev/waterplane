/**
 * Every number about waiting work outside the Backlog comes from its one reading (`waitingWork.ts` `useWaitingList` /
 * `waitingListNow`, cut by `core/waitingCounts.ts`), and every way in leads to it. A second count could contradict the
 * list it opens; a tap on an old id would open a screen nobody else leads to. `core/waitingCounts.test.mjs` compares
 * the numbers themselves. `node --test tools/waitingcounts.test.mjs`
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "packages/web/src");
/** The Backlog itself, and the four old screens with what only they draw. */
const INSIDE = /^(waiting|features\/(waiting|backlog|schedule)|activity|demo)\/|^(backlogFilter|clockCuts|activityRows|automationLines)\.ts$/;

function files(dir, skip = () => false) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name) && !/node_modules/.test(e.parentPath))
    .map((e) => join(e.parentPath, e.name))
    .map((p) => ({ rel: relative(dir, p), text: readFileSync(p, "utf8") }))
    .filter((f) => !skip(f.rel));
}
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")).replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
const outside = files(SRC, (rel) => INSIDE.test(rel)).map((f) => ({ ...f, text: code(f.text) }));
const extensions = files(join(ROOT, "packages/extensions")).filter((f) => /^[^/]+\/web\//.test(f.rel)).map((f) => ({ ...f, text: code(f.text) }));
const hits = (list, re) => list.flatMap((f) => f.text.split("\n").flatMap((l, i) => (re.test(l) ? [`${f.rel}:${i + 1}  ${l.trim().slice(0, 140)}`] : [])));

test("nothing opens an old tab by its id: openWaiting, or one of its older names", () => {
  assert.ok(outside.length > 300, "could not read the phone app's files: did they move?");
  const bad = hits([...outside, ...extensions], /\b(setOverlay|nav\.open)\(\s*["'](activity|queue|backlog|schedule)["']/);
  assert.deepEqual(bad, [], "use openWaiting (waitingWork.ts)");
});

test("no count over the phone's queue, the desktop's work or the schedules outside the one reading", () => {
  /** Each is a fact about sending, not a number of the Backlog. */
  const FINE = {
    "core/queue/useQueue.ts": "how much is on its way, settings included: the connection chip's own number",
    "features/cliRestart/actions.ts": "whether a restart waits for this session's messages: a yes or no, never shown",
  };
  const counted = /\b(intents|outbox|entries|backlogItems|bl\.items|backlog\.items|schedules)\b[^;\n]*\.filter\([^;\n]*\b(status|state)\b[^;\n]*\)\.length/;
  const old = /\b(scheduleHorizon|horizonOf|bucketCounts)\(/;
  const bad = [...hits(outside, counted), ...hits(outside, old)].filter((h) => !FINE[h.split(":")[0]]);
  assert.deepEqual(bad, [], "cut it out of useWaitingList() (core/waitingCounts.ts)");
  for (const f of Object.keys(FINE)) assert.ok(hits(outside.filter((x) => x.rel === f), counted).length, `${f} counts nothing any more: drop its line here`);
});

test("who shows a number reads the one reading", () => {
  const READERS = [
    "core/launcher/useLauncherModel.ts", "core/compose/ComposeBar.tsx", "core/queue/QueueBars.tsx", "core/settings/SettingsGroups.tsx",
    "features/tools/ToolSheets.tsx",
  ];
  for (const rel of READERS) assert.match(outside.find((f) => f.rel === rel)?.text ?? "", /useWaitingList\(\)|useNotDelivered\(\)/, rel);
  for (const rel of ["core/launcher/LauncherScreen.tsx", "core/launcher/LauncherHead.tsx", "core/launcher/RepoGroup.tsx", "core/launcher/AgentsView.tsx", "core/launcher/RescuedMark.tsx"]) {
    const text = outside.find((f) => f.rel === rel)?.text ?? "";
    assert.ok(/\b(workTotals|openPerRepo|rescuedPerRepo|work)\b/.test(text), `${rel}: takes the launcher model's reading`);
    assert.ok(!/from "[^"]*(activityRows|features\/(backlog|schedule)\/(store|logic))"/.test(text), `${rel}: counts by itself`);
  }
});

test("one reading is handed over, once", () => {
  const registers = outside.filter((f) => /registerWaitingReading\(\{/.test(f.text)).map((f) => f.rel);
  assert.deepEqual(registers, [], "features/waiting/index.ts hands it over");
  assert.match(readFileSync(new URL("../packages/web/src/features/waiting/index.ts", import.meta.url), "utf8"), /registerWaitingReading\(\{/);
  assert.deepEqual(outside.filter((f) => /\bwaitingItems\(/.test(f.text)).map((f) => f.rel), [], "only features/waiting builds the list");
});
