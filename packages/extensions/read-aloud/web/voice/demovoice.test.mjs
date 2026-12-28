// The demo speaks with files made beforehand: a word changed in the answer, the summary or the way numbers are said
// leaves a sentence without its clip, and the demo would hum there.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { SYNC_ANSWER } from "../../../../web/src/demo/scenarios/read-aloud.ts";
import { DEMO_CLIPS } from "./democlips.ts";
import { demoSentences } from "./demosentences.mjs";
import { clipName, demoWords } from "./demowords.ts";

const DIR = new URL("../../../../web/public/demo/voice/", import.meta.url);

test("every sentence of the read-aloud demo has its clip, and no clip is left over (else run scripts/demo-voice.mjs)", () => {
  const want = demoSentences(SYNC_ANSWER).map(clipName).sort();
  assert.equal(new Set(want).size, want.length, "two sentences share a clip name");
  assert.deepEqual(Object.keys(DEMO_CLIPS).sort(), want);
  assert.deepEqual(fs.readdirSync(DIR).sort(), want.map((n) => `${n}.m4a`));
  const bytes = fs.readdirSync(DIR).reduce((n, f) => n + fs.statSync(new URL(f, DIR)).size, 0);
  assert.ok(bytes < 600_000, `${bytes} bytes of demo voice`);
});

test("the demo has a written summary for that answer only", () => {
  assert.ok(demoWords("gist", SYNC_ANSWER).split(/\s+/).length <= 75);
  assert.equal(demoWords("gist", "Done. All 4 pass."), null);
});
