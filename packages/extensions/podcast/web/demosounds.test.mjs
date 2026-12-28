// The demo speaks with files made beforehand: a word changed in a chapter leaves it without its sound, and the demo would beep there.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { DEMO_CLIPS } from "./democlips.ts";
import { demoSounds, soundName } from "./demosounds.ts";

const DIR = new URL("../../../web/public/demo/voice-podcast/", import.meta.url);

test("every sound of the podcast demo has its file, and no file is left over (else run scripts/demo-voice.mjs)", () => {
  const sounds = demoSounds(), want = sounds.map(soundName);
  assert.equal(new Set(want).size, want.length, "two sounds share a name");
  assert.deepEqual(Object.keys(DEMO_CLIPS).sort(), [...want].sort());
  assert.deepEqual(fs.readdirSync(DIR).sort(), want.map((n) => `${n}.m4a`).sort());
  for (const s of sounds) {
    const { ms, starts } = DEMO_CLIPS[soundName(s)];
    assert.equal(starts.length, s.lines.length);
    assert.equal(starts[0], s.lead);
    assert.ok(starts.every((at, i) => i === 0 || at > starts[i - 1]) && ms > starts.at(-1), "each line begins after the one before it");
  }
  const bytes = fs.readdirSync(DIR).reduce((n, f) => n + fs.statSync(new URL(f, DIR)).size, 0);
  assert.ok(bytes < 1_000_000, `${bytes} bytes of demo voice`);
});
