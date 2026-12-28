// Journey `read-aloud`: an answer is heard from its beginning to its end by nobody tapping again. What only a browser
// can say: a real sound element plays clip after clip, the bar and the reader's mark go along, and a reading that is
// stopped leaves neither behind; and the way from "no voice yet" back to the answer. The rules behind it are unit
// tests (`../web/*.test.mjs`).
import assert from "node:assert/strict";
import { HEADPHONES, opened } from "../../../../scripts/ui/backlands/readaloud.mjs";
import { until } from "../../../../scripts/ui/faults.mjs";

export const id = "read-aloud";
export const title = "An answer is read out loud, sentence by sentence, and the reader shows where it is";
export const requirements = ["R-voice-008", "R-voice-012"];
export const swBlockedVariant = false;
export const media = null;

const LINE = ".rap-line", MARK = ".tr-body [data-rmark]";

export async function run(j) {
  const { page } = j;
  const says = (words) => until(async () => (await page.locator(LINE).textContent().catch(() => ""))?.startsWith(words), `the bar to say "${words}"`);
  const player = () => page.locator(".rap-now").click();

  await j.step("the headphones on a short answer: its own words, with no summary made first", async () => {
    await opened("demoReadAloud")(j);
    await HEADPHONES(page);
    await says("Done. An overdue task");
    assert.match(await page.locator(MARK).innerText(), /^Done\. An overdue task/);
  });
  await j.step("the next sentence comes by itself, and at the end the mark is gone and every key stands where it stood", async () => {
    const at = () => page.locator(".rap-bar > .key:not(.rap-next)").evaluateAll((all) => all.map((k) => Math.round(k.getBoundingClientRect().left)));
    await says("I changed");
    const playing = await at();
    assert.equal(playing.length, 3, "back, pause and stop");
    await says("finished");
    assert.deepEqual([await at(), await page.locator(".rap-bar button.rap-next").count()], [playing, 0]);
    assert.equal(await page.locator(MARK).count(), 0);
  });
  await j.step("in the player a tap on a sentence goes there, and Summary says that it is one", async () => {
    await player();
    await page.locator(".rap-s").last().click();
    await until(async () => /^I changed/.test(await page.locator(".rap-s.on").innerText()), "the tapped sentence to be marked");
    await page.getByRole("tab", { name: "Summary", exact: true }).click();
    await page.locator(".rap-s.on", { hasText: "Here is the answer in short." }).waitFor();
    await page.locator(".sheet-head button.back:visible").last().click();
    await says("Summary: Here is the answer in short.");
  });
  await j.step("stopped: no bar, no mark", async () => {
    await page.getByRole("button", { name: "stop reading aloud", exact: true }).click();
    await page.locator(".rap-bar").waitFor({ state: "detached" });
    assert.equal(await page.locator(MARK).count(), 0);
  });
  await j.step("no voice yet: the set-up that a tap on listen led to ends at that answer, on a tap", async () => {
    await opened("demoReadAloud=setup")(j);
    await HEADPHONES(page);
    await page.getByRole("button", { name: /^set up the voice/ }).click();
    const listen = page.getByRole("button", { name: "listen to that answer", exact: true });
    await listen.waitFor();
    assert.equal(await page.locator(".rap-bar").count(), 0, "nothing starts by itself");
    await listen.click();
    await says("Done. An overdue task");
    assert.equal(await listen.count(), 0, "the voice screen is closed");
  });
}
