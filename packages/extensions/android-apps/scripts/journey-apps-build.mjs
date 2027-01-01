// Journey `apps-build`: "Build a new version" on an app's page (R-apk-040): the desktop builds while the page says how far it is,
// a failed build says so with the way to its output, a good one reaches the phone, and the build's own row leads back to the app.
import assert from "node:assert/strict";
import { LS } from "../../../../scripts/lib-brand.mjs";
import { emit, openLauncher, seedBuilds, snapshot, until } from "../../../../scripts/ui/faults.mjs";
import { FAKE_PHONE } from "./journey-apps-one-list.mjs";

export const id = "apps-build";
export const title = "An app's page builds a new version, says how it goes, and hands it to the phone";
export const requirements = ["R-apk-040"];
export const swBlockedVariant = false;
export const viewport = { width: 390, height: 844 };
export const media = null;

const DIR = "~/dev/todo-garden";
const MIN = 60_000;

export async function run(j) {
  const { page } = j;
  page.setDefaultTimeout(8000);
  const broke = [];
  page.on("pageerror", (e) => broke.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && /failed|RangeError/.test(m.text())) broke.push(m.text().slice(0, 300)); });
  await j.context.addInitScript(FAKE_PHONE, [LS, false]);
  const shot = async (n) => { if (process.env.WP_SHOT) await page.screenshot({ path: `${process.env.WP_SHOT}-${n}.png` }); };
  const sheet = page.locator(".sheet").last();
  /** The run the last tap started, off the fake desktop. */
  const seen = new Set();
  const lastRun = async () => {
    const run = await until(async () => (await snapshot(page)).state.model.builds.runs.find((r) => r.status === "running" && !seen.has(r.runId)), "the build to start");
    seen.add(run.runId);
    return run;
  };
  const LIST = [{ id: "apk", name: "Debug APK", cmd: "make apk" }];
  /** The run is over: kept by the desktop (a sheet opened later asks for the list again), and said now. */
  const end = async (run, over) => {
    const ended = { ...run, finishedAt: run.startedAt + 2 * MIN, ...over };
    const { runs } = (await snapshot(page)).state.model.builds;
    await seedBuilds(page, { repoDir: DIR, list: LIST, runs: runs.map((r) => (r.runId === ended.runId ? ended : r)) });
    await emit(page, { t: "build.run", run: ended });
  };

  await j.step("one tap builds: the page says so, how long it usually takes, and that it can be left", async () => {
    await openLauncher(j);
    const done = (n, took) => ({ runId: `old-${n}`, repoDir: DIR, buildId: "apk", name: "Debug APK", cmd: "make apk", cwd: DIR, status: "done", exitCode: 0, startedAt: Date.now() - n * 60 * MIN, finishedAt: Date.now() - n * 60 * MIN + took });
    await seedBuilds(page, { repoDir: DIR, list: LIST, runs: [done(5, 3 * MIN), done(9, 3 * MIN)] });
    await page.getByRole("button", { name: "menu", exact: true }).first().click();
    await page.getByRole("button", { name: /Android apps/ }).first().click();
    await sheet.getByRole("button", { name: /^Todo Garden/ }).click();
    await sheet.getByRole("button", { name: "Build a new version" }).click();
    await sheet.getByRole("heading", { name: "Building on the desktop…" }).waitFor();
    await sheet.getByText(/You can leave this page/).waitFor();
    assert.equal(await sheet.getByRole("button", { name: "Build a new version" }).count(), 0, "one build at a time");
    await shot("building");
  });

  await j.step("a build that failed says so, with the way to its output", async () => {
    await end(await lastRun(), { status: "failed", exitCode: 1 });
    await sheet.getByText("The build failed.").waitFor();
    await shot("failed");
    await sheet.getByRole("button", { name: "See why" }).click();
    await page.getByRole("heading", { name: /todo-garden/ }).or(page.locator(".build-runs")).first().waitFor();
    await page.goBack();
    await sheet.getByText("The build failed.").waitFor();
    await sheet.getByRole("button", { name: "OK", exact: true }).click();
    assert.equal(await sheet.getByText("The build failed.").count(), 0);
  });

  await j.step("a good build comes to the phone and waits as the newest", async () => {
    await sheet.getByRole("button", { name: "Build a new version" }).click();
    await sheet.getByRole("heading", { name: "Building on the desktop…" }).waitFor();
    const run = await lastRun();
    await end(run, { status: "done", exitCode: 0, artifacts: [{ repoId: "r1", relPath: ".claude/outbox/todo-garden-debug-0.4.3.apk", name: "todo-garden-debug-0.4.3.apk", size: 8_500_000, mtime: run.startedAt + 2 * MIN }] });
    await sheet.getByRole("heading", { name: /^The build from .* is ready$/ }).waitFor();
    await shot("built");
    await sheet.getByRole("button", { name: "Update", exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => globalThis.asked), [], "the switch is off: the new build waits for a tap");
    assert.deepEqual(broke, [], "a step that starts the download must not start itself again");
  });

  await j.step("from a page to its builds and on to the app again: every Back is one step, and the first page's arrow still leads to the list", async () => {
    await sheet.getByRole("button", { name: "Build a new version" }).click();
    await end(await lastRun(), { status: "failed", exitCode: 1 });
    await sheet.getByRole("button", { name: "See why" }).click();
    const line = page.locator(".aa-run").first();
    /** The good run, opened: the sheet comes up on the failed one, which covers the list until it is closed. */
    const goodRun = async () => {
      const good = page.getByRole("button", { name: /^Debug APK done .*1 artifact/ });
      if (!(await good.isVisible())) await page.getByRole("button", { name: /^Debug APK failed/ }).first().click();
      await good.click();
      await line.waitFor();
    };
    await page.getByRole("button", { name: /^Debug APK failed/ }).first().waitFor();
    await goodRun();
    await line.getByRole("button", { name: /^Update Todo Garden/ }).waitFor();
    await shot("run");
    const [button, screen] = [await line.getByRole("button").first().boundingBox(), page.viewportSize()];
    assert.ok(button.x >= 12 && button.x + button.width <= screen.width - 12, `the button keeps the page's margins: ${JSON.stringify(button)}`);
    await line.getByRole("button", { name: /^Update Todo Garden/ }).click();
    await line.getByText(/Downloading|Installing/).waitFor();
    await shot("run-busy");
    const own = page.getByRole("switch", { name: /Updates by itself/ });
    for (const leave of [() => page.goBack(), () => sheet.getByRole("button", { name: "back", exact: true }).click()]) {
      await line.getByRole("button").first().click();
      await own.waitFor();
      await leave();
      await page.getByRole("button", { name: /^Debug APK failed/ }).first().waitFor();
      assert.equal(await own.count(), 0, "one step back is the builds");
      await goodRun();
    }
    await page.goBack();
    await own.waitFor();
    await sheet.getByRole("button", { name: "back", exact: true }).click();
    await sheet.getByRole("button", { name: /^Todo Garden/ }).waitFor();
    assert.equal(await own.count(), 0, "the first page's own arrow leads to the list");
    await page.goBack();
    await until(async () => (await page.locator(".sheet").count()) === 0, "and one Back from the list leaves it");
  });

  await j.step("the finished build's line opens the app from home too", async () => {
    await page.getByRole("button", { name: "Build todo-garden", exact: true }).first().click();
    await page.getByRole("button", { name: /^Debug APK done .*1 artifact/ }).click();
    const line = page.locator(".aa-run").first();
    await line.getByRole("button").first().click();
    await sheet.getByRole("switch", { name: /Updates by itself/ }).waitFor();
    await sheet.getByRole("button", { name: "back", exact: true }).click();
    await page.getByRole("button", { name: /^Debug APK done .*1 artifact/ }).waitFor();
    assert.equal(await page.getByRole("switch", { name: /Updates by itself/ }).count(), 0, "one tap on the arrow leaves the app's page");
    await page.goBack();
    await until(async () => (await page.locator(".sheet").count()) === 0, "one press more leaves the builds");
  });
}
