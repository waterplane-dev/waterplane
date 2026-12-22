import test from "node:test";
import assert from "node:assert/strict";
import { PICK_LINES_MAX, markUpWords, pickCaption, pickFacts, pickFileName, pickKey, whenFact } from "./tilePicksLogic.ts";

const t = new Date(2026, 11, 19, 11, 12, 4).getTime();
const entry = (more = {}) => ({ id: "1-abc", mime: "image/png", bytes: 1, capturedAt: t, lastSeenAt: t, ...more });
const live = (more = {}) => ({ kind: "live", src: "data:image/png;base64,AA==", capturedAt: t, shows: null, about: null, lines: [], ...more });

test("R-plugins-071 a past picture says which simulator, which device, when it was on screen and its label", () => {
  const w = pickFacts("Garmin simulator", { kind: "past", entry: entry({ lastSeenAt: t + 60_000, shows: "fenix 8 (47mm)", label: "step 3; settings" }) });
  assert.match(w, /^screen of Garmin simulator, fenix 8 47mm, on screen 2026-12-19 11:12:04 to 11:13:04 [+-]\d\d:\d\d, step 3, settings$/);
});

test("R-plugins-071 the tile's status lines go with a live picture, without the dim ones, cut when long", () => {
  const w = pickFacts("Android emulator", live({ shows: "Pixel 9", lines: [{ text: "Showing: dev.app\n(Main)" }, { text: "2 running", tone: "dim" }] }));
  assert.match(w, /^screen of Android emulator, Pixel 9, taken 2026-12-19 11:12:04 [+-]\d\d:\d\d, Showing: dev\.app Main$/);
  const long = pickFacts("X", live({ lines: [{ text: "a".repeat(500) }] }));
  assert.ok(long.endsWith("a…") && long.length < PICK_LINES_MAX + 80);
});

test("R-plugins-073 the app and the watch model go along, live and past, each said once", () => {
  const about = { app: "hangboard-app", device: "vívoactive 6" };
  const past = { kind: "past", entry: entry({ label: "sim_drive", about }) };
  assert.match(pickFacts("Garmin simulator", past), /^screen of Garmin simulator, app hangboard-app, device vívoactive 6, taken 2026-12-19 11:12:04 [+-]\d\d:\d\d, sim_drive$/);
  const now = live({ about, lines: [{ text: "vívoactive 6" }, { text: "Running: sim_drive" }] });
  assert.match(pickFacts("Garmin simulator", now), /^screen of Garmin simulator, app hangboard-app, device vívoactive 6, taken .*, Running: sim_drive$/);
  const avd = live({ shows: "Pixel_9", about: { app: "dev.app", device: "Pixel_9 · sdk_gphone64" } });
  assert.match(pickFacts("Android emulator", avd), /^screen of Android emulator, app dev\.app, device Pixel_9 · sdk_gphone64, taken /);
  assert.equal(pickCaption(past), "vívoactive 6");
  assert.equal(pickCaption(live({ shows: "Pixel 9" })), "Pixel 9");
});

test("R-plugins-071 a span over midnight names both days", () => {
  const late = new Date(2026, 11, 19, 23, 59, 50).getTime();
  assert.match(whenFact(late, late + 20_000), /^on screen 2026-12-19 23:59:50 to 2026-12-20 00:00:10 /);
});

test("R-plugins-071 one picture is selected once; another tile's or another reading's is another", () => {
  const p = { kind: "past", entry: entry() };
  assert.equal(pickKey("a", p), pickKey("a", { kind: "past", entry: entry({ lastSeenAt: t + 5000 }) }));
  assert.notEqual(pickKey("a", p), pickKey("b", p));
  assert.equal(pickKey("a", live()), pickKey("a", live({ capturedAt: t + 2000 })), "an unchanged live picture stays selected");
  assert.notEqual(pickKey("a", live()), pickKey("a", live({ src: "data:image/png;base64,AQ==" })));
});

test("R-plugins-071 file name and button words", () => {
  assert.equal(pickFileName("Garmin simulator", t, "image/png"), "garmin-simulator-20261219-111204.png");
  assert.equal(pickFileName("—", t, "image/jpeg"), "simulator-20261219-111204.jpg");
  assert.equal(markUpWords(0), "annotate this");
  assert.equal(markUpWords(3), "annotate 3 selected");
});
