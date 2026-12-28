/**
 * What the demo's desktop writes about the one long answer of the scenario `read-aloud`: its summary and its
 * rewording, as a model would. Every other answer in the demo is summed up by its own first sentence. The clips
 * that speak these words are made by `../../scripts/demo-voice.mjs`; a changed word needs a new clip.
 */
const LONG = "The sync is slow because the tablet sends every photo again";

const GIST = "The tablet was sending all 412 photos again at every start, because its clock is three minutes behind and they looked new. That is fixed: in the emulator the second start takes two seconds. It is not tested on a real tablet yet, and the first start after the update takes about forty seconds.";

const REWORDED = `The sync was slow because the tablet sent every photo again each time it started. The server was never the problem.

The app used to compare the date of each photo with the server's. The tablet's clock is three minutes behind, so all 412 photos looked new, and it sent 1.3 gigabytes one photo at a time. In the test that took eleven minutes.

Now the app compares a checksum instead of the date. In the emulator the second start sends nothing, and the list is there after two seconds. It has not been tested on a real tablet yet.

One thing to know: the first start after the update reads every photo once. That takes about forty seconds, and the app shows how far it is.

The question to you is whether to build the APK, so that you can try it on the tablet.`;

/** The model's words for `text`, or null when the demo has none for it. */
export const demoWords = (mode: "gist" | "reworded", text: string): string | null =>
  text.trimStart().startsWith(LONG) ? (mode === "gist" ? GIST : REWORDED) : null;

/** The file name a sentence's clip goes by (FNV-1a). */
export function clipName(say: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < say.length; i++) h = Math.imul(h ^ say.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}
