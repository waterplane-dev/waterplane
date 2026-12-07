import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  AUTO_WARNING, TILE_AUTO_MS, actionConfirmWords, ageWords, chooseErrorWords, errorWords, failRead, landAnswer, landChoose, markedChoice, needsFirstRead, parseAuto,
  shouldPoll, shownAt, startChoose, startRead, toneClass, usedByNames, withAuto,
} from "./tileLogic.ts";

const ago = (t, now) => `${Math.round((now - t) / 1000)}s ago`;
const good = { ok: true, at: 1000, lines: [{ text: "Running", tone: "ok" }], frame: { mime: "image/png", data: "QUJD", bytes: 3, capturedAt: 900 } };

test("R-plugins-048 polls only with the switch on, the page visible and a tile mounted", () => {
  assert.equal(TILE_AUTO_MS, 2000);
  assert.equal(shouldPoll({ auto: true, visible: true, mounted: 1 }), true);
  assert.equal(shouldPoll({ auto: false, visible: true, mounted: 1 }), false);
  assert.equal(shouldPoll({ auto: true, visible: false, mounted: 1 }), false);
  assert.equal(shouldPoll({ auto: true, visible: true, mounted: 0 }), false);
});

test("R-plugins-048 auto is off by default and an off switch leaves no key", () => {
  assert.deepEqual(parseAuto(undefined), {});
  assert.deepEqual(parseAuto([true]), {});
  assert.deepEqual(parseAuto({ a: true, b: "yes", c: false }), { a: true });
  const on = withAuto({}, "x", true);
  assert.deepEqual(on, { x: true });
  assert.deepEqual(withAuto(on, "x", false), {});
  assert.match(AUTO_WARNING, /mobile data/);
  assert.match(AUTO_WARNING, /battery/);
  assert.match(AUTO_WARNING, /CPU/);
});

test("first showing reads once per run and never over a read in flight", () => {
  assert.equal(needsFirstRead(false, undefined), true);
  assert.equal(needsFirstRead(true, undefined), false);
  assert.equal(needsFirstRead(false, startRead(undefined)), false);
});

test("R-plugins-050 an answer keeps only the latest picture, as an in-memory data URL", () => {
  const a = landAnswer(startRead(undefined), good);
  assert.equal(a.inflight, false);
  assert.equal(a.src, "data:image/png;base64,QUJD");
  assert.equal(shownAt(a), 900);
  const b = landAnswer(a, { ok: true, at: 2000, lines: [], frame: null, note: "No emulator is running" });
  assert.equal(b.src, null);
  assert.equal(b.note, "No emulator is running");
  assert.equal(shownAt(b), 2000);
});

test("a failed refresh keeps the picture and lines, says the error and the age of what stays", () => {
  const a = landAnswer(undefined, good);
  const f = failRead(startRead(a), "no emulator.");
  assert.equal(f.src, a.src);
  assert.deepEqual(f.lines, a.lines);
  assert.equal(f.inflight, false);
  assert.equal(errorWords(f, 15_000, ago), "Could not refresh: no emulator. Showing the picture from 14s ago.");
  assert.equal(errorWords(a, 15_000, ago), null);
  assert.match(errorWords(failRead(undefined, "x"), 1, ago), /^Could not read it: x/);
  assert.equal(ageWords(a, 12_900, ago), "12s ago");
  assert.equal(ageWords(failRead(undefined, "x"), 1, ago), "not read yet");
});

test("R-plugins-053 an answer's choices are kept only when there are two or more; chosen only as one of them", () => {
  const two = [{ id: "emulator-5554", label: "Pixel_7" }, { id: "emulator-5556", label: "Tablet" }];
  const a = landAnswer(undefined, { ...good, choices: two, chosen: "emulator-5556" });
  assert.deepEqual(a.choices, two);
  assert.equal(a.chosen, "emulator-5556");
  assert.equal(markedChoice(a), "emulator-5556");
  const stray = landAnswer(a, { ...good, choices: two, chosen: "emulator-9" });
  assert.equal(stray.chosen, null);
  const one = landAnswer(a, { ...good, choices: [two[0]], chosen: "emulator-5554" });
  assert.deepEqual(one.choices, [], "one is not a choice: no row");
  assert.equal(one.chosen, null);
  const older = landAnswer(a, good);
  assert.deepEqual(older.choices, [], "an older desktop sends none");
  const kept = failRead(a, "x");
  assert.deepEqual(kept.choices, two, "a failed refresh keeps the row");
});

test("R-plugins-053 a tap marks the pick at once; a refusal is a sentence until the next pick", () => {
  const a = landAnswer(undefined, { ...good, choices: [{ id: "a", label: "A" }, { id: "b", label: "B" }], chosen: "a" });
  const c = startChoose(a, "b");
  assert.equal(markedChoice(c), "b");
  const bad = landChoose(c, "B no longer offers that choice");
  assert.equal(markedChoice(bad), "a", "a refused pick falls back to what is shown");
  assert.equal(chooseErrorWords(bad), "Could not switch: B no longer offers that choice");
  assert.equal(chooseErrorWords(landAnswer(bad, { ...good, choices: a.choices, chosen: "a" })), "Could not switch: B no longer offers that choice", "a refresh keeps it");
  assert.equal(chooseErrorWords(startChoose(bad, "b")), null);
  assert.equal(chooseErrorWords(landChoose(c, null)), null);
});

test("tone classes use the existing tones", () => {
  assert.equal(toneClass(undefined), "tile-line");
  assert.equal(toneClass("warn"), "tile-line tile-warn");
});

test("R-plugins-054 an answer's usedBy is kept; an older desktop's answer and a refusal keep what was", () => {
  const a = landAnswer(undefined, { ...good, usedBy: [{ sessionId: "s1", title: "fix the tests" }, { sessionId: "", title: "x" }, { title: "no id" }, null] });
  assert.deepEqual(a.usedBy, [{ sessionId: "s1", title: "fix the tests" }], "an entry without an id and a title is dropped");
  assert.deepEqual(landAnswer(a, good).usedBy, [], "a newer answer naming nobody clears it");
  assert.deepEqual(failRead(a, "x").usedBy, a.usedBy, "a refusal keeps the last reading, as it keeps the picture");
});

test("R-plugins-054 the Used by names are this phone's tab names, else the desktop's", () => {
  const usedBy = [{ sessionId: "s1", title: "myapp" }, { sessionId: "s2", title: "release notes" }, { sessionId: "s3", title: " " }];
  const tabs = { s1: "fix the tests" };
  assert.deepEqual(usedByNames(usedBy, (id) => tabs[id] ?? null), [
    { sessionId: "s1", name: "fix the tests" },
    { sessionId: "s2", name: "release notes" },
  ]);
});

test("R-plugins-055 an armed action says the plugin's question and, with users, who is using it", () => {
  assert.equal(actionConfirmWords(" Shut down this emulator? ", []), "Shut down this emulator?");
  assert.equal(actionConfirmWords("Shut down this emulator?", ["fix the tests"]), "Shut down this emulator? In use by fix the tests.");
  assert.equal(actionConfirmWords("Close it?", ["a", "b"]), "Close it? In use by a, b.");
});

test("R-plugins-055 an action's confirm is drawn as the kit's two-tap (ConfirmButton) in Settings and the tile sheet, never window.confirm", () => {
  const src = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
  const kit = src("../../SettingsKit.tsx");
  const setAction = kit.slice(kit.indexOf("export function SetAction"), kit.indexOf("export function SetCustom"));
  assert.match(setAction, /<ConfirmButton[^>]*onConfirm=\{onClick\}/);
  for (const f of ["./PluginsSettings.tsx", "./TileSheet.tsx"]) {
    assert.match(src(f), /<SetAction [^>]*confirm=\{/, f);
    assert.doesNotMatch(src(f), /window\.confirm/, f);
  }
  assert.match(src("./TileSheet.tsx"), /actionConfirmWords\(/, "the sheet's armed sentence names who uses it");
});

test("R-plugins-063 a session's header tab finds the tile's repo and keeps two simulators apart", async () => {
  const { tileInitials, tileRepoPath } = await import("./tileLogic.ts");
  assert.equal(tileInitials("Garmin simulator"), "GS");
  assert.equal(tileInitials("Android emulator"), "AE");
  assert.notEqual(tileInitials("Garmin simulator"), tileInitials("Android emulator"));
  assert.equal(tileInitials("  "), "");
  const main = { id: "a", repoName: "garmin-monorepo", branch: "main", isPrimary: true, worktreePath: "/dev/g", outboxCount: 0 };
  const wt = { ...main, id: "b", branch: "fix", isPrimary: false, worktreePath: "/dev/g-wt/fix" };
  const twin = { ...main, id: "c", where: "other/", worktreePath: "/other/g" };
  assert.equal(tileRepoPath([main, wt], main), "/dev/g");
  assert.equal(tileRepoPath([twin, main, wt], wt), "/dev/g");
  assert.equal(tileRepoPath([wt], wt), null);
  assert.equal(tileRepoPath([main], null), null);
});

test("R-plugins-063 two simulators from one maker still get different marks", async () => {
  const { tileMarks } = await import("./tileLogic.ts");
  assert.deepEqual(tileMarks(["Garmin simulator", "Android emulator"]), ["GS", "AE"]);
  assert.deepEqual(tileMarks(["Garmin Edge simulator", "Garmin Fenix simulator"]), ["GE", "GF"]);
  assert.deepEqual(tileMarks(["Garmin simulator Edge", "Garmin simulator Fenix"]), ["Ed", "Fe"]);
  assert.deepEqual(tileMarks(["Sim", "Sim"]), ["S1", "S2"]);
  const m = tileMarks(["Garmin Edge simulator", "Garmin Fenix simulator", "Xcode simulator"]);
  assert.equal(new Set(m).size, 3);
});
