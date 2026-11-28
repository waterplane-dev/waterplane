/** The pad's cap checks (`outboxPad.ts`): refuse in words, never shed. node --test packages/web/src/core/queue/outboxPad.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import { PAD_BYTES, PAD_CAP, padFullText, serializePad } from "@waterplane/shared";
import { padAddVerdict, padRemoveRefusal, padUpdateVerdict } from "./outboxPad.ts";

const note = (id, text = "words") => ({ id, ts: 1, text });
const doc = (notes) => ({ notes, tombs: [] });
const fullOf = (d) => padFullText(d.notes.length, Math.round(serializePad(d).length / 1024));

test("a new note lands newest first and lifts its own tombstone", () => {
  const d = { notes: [note("a")], tombs: [{ id: "b", ts: 1 }] };
  const v = padAddVerdict(d, note("b"));
  assert.equal(v.ok, true);
  assert.deepEqual(v.next.notes.map((n) => n.id), ["b", "a"]);
  assert.deepEqual(v.next.tombs, []);
  assert.deepEqual(d.notes.map((n) => n.id), ["a"], "the stored doc is untouched");
});

test("at PAD_CAP a NEW note is refused with the full sentence, and nothing is dropped", () => {
  const d = doc(Array.from({ length: PAD_CAP }, (_, i) => note(`n${i}`, "x")));
  const v = padAddVerdict(d, note("new"));
  assert.deepEqual(v, { ok: false, refusal: fullOf(d) });
  assert.equal(d.notes.length, PAD_CAP);
});

test("at PAD_CAP an add of a note ALREADY on the pad is an upsert, not refused", () => {
  const d = doc(Array.from({ length: PAD_CAP }, (_, i) => note(`n${i}`, "x")));
  const v = padAddVerdict(d, note("n5", "edited"));
  assert.equal(v.ok, true);
  assert.equal(v.next.notes.length, PAD_CAP);
  assert.equal(v.next.notes.find((n) => n.id === "n5").text, "edited");
});

test("a note that would push the pad past PAD_BYTES is refused (add and update), sentence counts the doc BEFORE", () => {
  const d = doc([note("a", "small")]);
  const huge = note("b", "x".repeat(PAD_BYTES));
  assert.deepEqual(padAddVerdict(d, huge), { ok: false, refusal: fullOf(d) });
  assert.deepEqual(padUpdateVerdict(d, { ...huge, id: "a" }), { ok: false, refusal: fullOf(d) });
});

test("an update is never refused for the count: a shrinking edit at the cap lands", () => {
  const d = doc(Array.from({ length: PAD_CAP }, (_, i) => note(`n${i}`, "long words here")));
  const v = padUpdateVerdict(d, note("n0", "short"));
  assert.equal(v.ok, true);
  assert.equal(v.next.notes.length, PAD_CAP);
});

test("a refused delete is said as still on the pad, with the count", () => {
  assert.equal(padRemoveRefusal(1), "this phone's storage refused to delete the note — it is still on the pad; free some space, then delete it");
  assert.equal(padRemoveRefusal(3), "this phone's storage refused to delete 3 notes — they are still on the pad; free some space, then delete them");
});

test("every caller of the one pad delete says a refusal (none drops the return)", async () => {
  const { readFileSync } = await import("node:fs");
  const at = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
  // Each call site reads the answer; the SDK binding in App says it for the features.
  assert.match(at("../../PadSheet.tsx"), /const why = id !== "new" \? removePadNotes\(\[id\]\) : null;\n\s*if \(why\) \{ setRefused\(why\); return; \}/);
  assert.match(at("../../PadSheet.tsx"), /const why = removePadNotes\(\[id\]\);\n\s*if \(why\) showToast\(why\);/);
  assert.match(at("../send/useSend.tsx"), /const no = removePadNotes\(\[seed\.padId\]\); if \(no\) showToast\(`sent — but \$\{no\}`\);/);
  assert.match(at("../send/SendSheetEntry.tsx"), /const kept = sendSeed\.padId \? removePadNotes\(\[sendSeed\.padId\]\) : null;[\s\S]*showToast\(kept \?\? /);
  assert.match(at("../../features/backlog/actions.ts"), /const refused = split\.clear\.length \? removePadNotes\(split\.clear\) : null;\n\s*const said = refused \?\? /);
  assert.match(at("../../App.tsx"), /removePadNotes: \(ids\) => \{ const no = removePadNotes\(ids\); if \(no\) showToast\(no\); \}/);
  // The feature's receipt goes BEFORE the delete, so a refusal said by the binding is the last word.
  const file = at("../../features/pad/actions.ts");
  assert.ok(file.indexOf("c.say.toast(padFiledToast(") < file.indexOf("c.compose.removePadNotes([d.id]);"));
});
