// Journey `apps-one-list`: the Android apps list, one app's page, its switch and its one button (R-apk-037..039, R-ui-149). The
// phone's installer is faked: it writes down what it was asked to install. Two apps are on this phone, one with a newer build here.
import assert from "node:assert/strict";
import { LS } from "../../../../scripts/lib-brand.mjs";

export const id = "apps-one-list";
export const title = "Android apps: what needs you on top with one button, one page per app, one switch";
export const requirements = ["R-apk-037", "R-apk-038", "R-apk-039", "R-apk-040", "R-apk-041", "R-ui-149"];
export const viewport = { width: 390, height: 844 };
export const media = null;

/** The Android shell's installer, faked in the page. `only`: a word the address must hold, for a page that other checks share. */
export const FAKE_PHONE = ([ls, slow, only]) => {
  if (only && !location.search.includes(only)) return;
  const H = 3_600_000, now = Date.now(), self = "app.this-one";
  const rec = (n, repo, repoId, file, pkg, label, version, ago, over = {}) => ({
    item: { id: n, name: file, repoId, repoName: repo, repoDir: `~/dev/${repo}`, relPath: `.claude/outbox/${file}`, size: 8_400_000, mtime: now - ago, ts: now - ago, source: "build" },
    state: "done", received: 8_400_000, attempts: 1, updatedAt: now - ago, nativePath: `/x/${file}`, pkg, pkgLabel: label, pkgVersion: version, ...over,
  });
  const put = (key, value) => { if (localStorage.getItem(ls + key) === null) localStorage.setItem(ls + key, JSON.stringify(value)); };
  const list = [
    rec("garden-1", "todo-garden", "r1", "todo-garden-debug-0.4.1.apk", "app.todogarden.debug", "Todo Garden", "0.4.1", 26 * H, { install: "installed", installedAt: now - 25 * H, evicted: true, cleanedAt: now - 25 * H }),
    rec("garden-2", "todo-garden", "r1", "todo-garden-debug-0.4.2.apk", "app.todogarden.debug", "Todo Garden", "0.4.2", 1 * H),
    rec("paint-1", "photo-shelf", "r9", "photo-shelf-debug.apk", "app.photoshelf", "Photo Shelf", "2.0", 50 * H, { install: "installed", installedAt: now - 49 * H, installAuto: true, evicted: true, cleanedAt: now - 49 * H }),
  ];
  put("pull.state", Object.fromEntries(list.map((r) => [r.item.id, r])));
  put("installAllow", ["app.photoshelf"]);
  globalThis.asked = [];
  const by = { installer: self, updateOwner: self };
  globalThis.Capacitor = {
    isNativePlatform: () => true, getPlatform: () => "android",
    Plugins: { ShellInstall: {
      status: async () => ({ supported: true, canInstall: true, silent: true, allow: [], cleanAfterInstall: false, distribution: "dev", self }),
      setAllow: async () => undefined, setCleanAfterInstall: async (o) => { globalThis.cleaned = o.on; }, openSettings: async () => undefined,
      install: async (o) => { globalThis.asked.push(o.id); if (slow) await new Promise(() => undefined); },
      sources: async () => ({ self, sources: { "app.todogarden.debug": by, "app.photoshelf": by } }),
    } },
  };
};

export async function run(j) {
  const { page } = j;
  page.setDefaultTimeout(8000);
  await j.context.addInitScript(FAKE_PHONE, [LS, false]);
  const shot = async (n) => { if (process.env.WP_SHOT) await page.screenshot({ path: `${process.env.WP_SHOT}-${n}.png` }); };
  const sheet = page.locator(".sheet").last();
  const heads = () => sheet.locator("h2.aa-sec").allTextContents();
  const openList = async () => {
    await page.getByRole("button", { name: "menu", exact: true }).first().click({ timeout: 15_000 });
    await page.getByRole("button", { name: /Android apps/ }).first().click();
  };

  await j.step("what needs you is on top, with one sentence and one button", async () => {
    await page.goto(j.origin + "/?demo=numbers");
    await openList();
    await sheet.getByRole("button", { name: "Update Todo Garden" }).waitFor({ timeout: 10_000 });
    // The menu's line carried a 1: the tap opened exactly that one, and says what it hides.
    await sheet.getByText("1 of 4 apps needs you").waitFor();
    assert.deepEqual(await heads(), ["Needs you · 1"]);
    await sheet.getByRole("button", { name: "show all" }).click();
    await sheet.getByText("Not on this phone · 2").waitFor();
    assert.deepEqual(await heads(), ["Needs you · 1", "Up to date · 1", "Not on this phone · 2"]);
    await sheet.getByText("0.4.2 is ready · you have 0.4.1").waitFor();
    assert.equal(await page.evaluate(() => globalThis.cleaned), true, "installer files are always cleared (R-apk-041)");
    await shot("list");
  });

  await j.step("the one-time question is answered once and says what changed", async () => {
    await sheet.getByText("1 of your apps waits for a tap on every update.").waitFor();
    await sheet.getByRole("button", { name: "Yes", exact: true }).click();
    await sheet.getByText("Todo Garden now updates by itself. The update that waited starts now.").waitFor({ timeout: 10_000 });
    const allow = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), `${LS}installAllow`);
    assert.deepEqual([...allow].sort(), ["app.photoshelf", "app.todogarden.debug"]);
  });

  await j.step("switched on, the update that was waiting goes on, once, and its row stays where it was", async () => {
    await sheet.getByText("Installing…").waitFor();
    await page.waitForTimeout(1500);
    assert.deepEqual(await page.evaluate(() => globalThis.asked), ["garden-2"]);
    assert.deepEqual((await heads()).length, 3);
    await shot("installing");
  });

  await j.step("an app's page: how it stands, the switch, its versions; Back lands on the list", async () => {
    await sheet.getByRole("button", { name: /^Photo Shelf/ }).click();
    await sheet.getByRole("heading", { name: "2.0 is installed" }).waitFor();
    const sw = sheet.getByRole("switch", { name: /Updates by itself/ });
    assert.equal(await sw.getAttribute("aria-checked"), "true");
    await sw.click();
    await sheet.getByText("Off: a new version waits here for your tap").waitFor();
    assert.equal(await sw.getAttribute("aria-checked"), "false");
    await sheet.getByText("installed by itself", { exact: true }).waitFor();
    await shot("page");
    await page.goBack();
    await sheet.getByText("updates by tap · 2.0").waitFor();
    assert.equal(await sheet.getByText(/for a tap on every update/).count(), 0, "answered for: never asked again");
    await sheet.getByRole("button", { name: /^Todo Garden/ }).click();
    await sheet.getByText("Pixel 8 has 0.4.1").waitFor();
    await shot("page-busy");
    await sheet.getByRole("button", { name: "back" }).click();
  });

  await j.step("an app that was never built offers the build, and its page says how it goes (R-apk-040)", async () => {
    await sheet.getByRole("button", { name: /^trail-log/ }).click();
    await sheet.getByRole("heading", { name: "No build yet" }).waitFor();
    await shot("none");
    await sheet.getByRole("button", { name: "Build", exact: true }).click();
    // The demo has no desktop to build on, so the page says that nothing started (a build that runs: journey `apps-build`).
    await sheet.getByText(/^The desktop did not start the build: .*[^.]\.$/).waitFor();
    assert.equal(await page.getByText(/send stuck|Your words are kept/).count(), 0, "a button's refusal is no send of words that got stuck");
    await sheet.getByRole("button", { name: "Build", exact: true }).waitFor();
  });

  await j.step("a repo's menu opens in view, with its app beside Build", async () => {
    for (let n = 0; n < 6 && await page.locator(".sheet").count(); n++) { await page.goBack(); await page.waitForTimeout(250); }
    const group = page.locator(".repo-group").filter({ has: page.getByRole("button", { name: "Build todo-garden", exact: true }) }).first();
    await group.getByRole("button", { name: "More actions", exact: true }).first().click();
    const door = group.getByRole("button", { name: "Android app", exact: true });
    await door.waitFor();
    await page.waitForTimeout(900); // the page scrolls there
    await shot("menu");
    const [box, head] = [await door.boundingBox(), await group.getByRole("button", { name: "More actions", exact: true }).first().boundingBox()];
    assert.ok(box.y > 0 && box.y + box.height < 844, `on screen after one tap: ${JSON.stringify(box)}`);
    assert.ok(head.y >= 0, `with the repo's own header above it: ${JSON.stringify(head)}`);
    await door.click();
    await sheet.getByText("Pixel 8 has 0.4.1").waitFor();
  });
}
