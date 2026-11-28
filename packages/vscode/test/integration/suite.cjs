// Runs INSIDE a real VS Code's extension host, against the extension unpacked from the .vsix
// (`run.mjs` launches it). It drives the extension only through VS Code's public API and checks
// what that API can see: activation, the commands, the panel tab, and the files the corpus
// scan and the health measure write into this extension's global storage. What the API cannot see
// — whether a webview rendered — it asks `run.mjs` to read over DevTools (`webviews.mjs`). A
// failed check rejects `run()`, which makes VS Code exit non-zero.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

const ID = "waterplane-dev.waterplane";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(what, ok, ms = 30_000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await ok();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out after ${ms / 1000}s waiting for ${what}`);
    await sleep(250);
  }
}

const panelTab = () => vscode.window.tabGroups.all.flatMap((g) => g.tabs)
  .find((t) => t.input instanceof vscode.TabInputWebview && t.input.viewType.endsWith("waterplane"));

/** Ask run.mjs to look inside the open webviews; resolves to its `{ ok, why }`. */
async function probe(name, modes) {
  const sig = process.env.WP_IT_SIG;
  fs.writeFileSync(path.join(sig, `${name}.req`), Array.isArray(modes) ? modes.join(",") : JSON.stringify(modes));
  const f = path.join(sig, `${name}.json`);
  await until("the webview probe", () => fs.existsSync(f), 40_000);
  return JSON.parse(fs.readFileSync(f, "utf8"));
}

async function run() {
  const out = process.env.WP_IT_OUT;
  const storage = process.env.WP_IT_STORAGE;
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const checks = [];
  const check = async (name, fn) => {
    const t0 = Date.now();
    try { await fn(); checks.push({ name, ok: true, ms: Date.now() - t0 }); }
    catch (e) { checks.push({ name, ok: false, ms: Date.now() - t0, why: String(e?.message ?? e) }); }
  };

  await check("a workspace folder is open", () => assert.ok(folder, "no workspace folder"));

  await check("the extension is installed and activates", async () => {
    const ext = vscode.extensions.getExtension(ID);
    assert.ok(ext, `${ID} not found`);
    await ext.activate();
    assert.equal(ext.isActive, true);
  });

  await check("the commands are registered", async () => {
    const all = new Set(await vscode.commands.getCommands(true));
    for (const c of ["open", "rescan", "copyPrompt", "healthRefresh", "openApp", "openAppInBrowser", "reloadApp"]) assert.ok(all.has(`waterplane.${c}`), `waterplane.${c} missing`);
  });

  await check("waterplane.open shows the panel", async () => {
    await vscode.commands.executeCommand("waterplane.open");
    await until("the panel tab", panelTab, 15_000);
  });

  await check("opening the panel with no live session shows All sessions", async () => {
    // Both fixture conversations are hours old here (run.mjs), so nothing is live.
    const v = await probe("default-all", { tab: "all", needles: ["All sessions", "Re-read every log now"] });
    assert.ok(v.ok, v.why);
  });

  await check("the panel renders with no error, and the tree is its navigation", async () => {
    await vscode.commands.executeCommand("workbench.view.extension.waterplane");
    const v = await probe("render", ["panel"]);
    assert.ok(v.ok, v.why);
    const all = new Set(await vscode.commands.getCommands(true));
    for (const c of ["show", "pickSession", "pickFolder"]) assert.ok(all.has(`waterplane.${c}`), `waterplane.${c} missing`);
  });

  await check("the Session view follows the newest conversation and titles itself with its last prompt", async () => {
    await vscode.commands.executeCommand("waterplane.show", "session");
    const v = await probe("sessions-panel", { tab: "session", needles: ["Following the newest session.", process.env.WP_IT_SECOND] });
    assert.ok(v.ok, v.why);
  });

  await check("picking the older session in the tree drills the panel into it, and following the newest is one tap away", async () => {
    await vscode.commands.executeCommand("waterplane.pickSession", process.env.WP_IT_CONV);
    const v = await probe("sessions-pick", { tab: "session", needles: ["Pinned to this session.", "Follow the newest", "Explain the build"] });
    assert.ok(v.ok, v.why);
    await vscode.commands.executeCommand("waterplane.pickSession", null);
  });

  await check("waterplane.rescan reads the logs into the token store", async () => {
    await vscode.commands.executeCommand("waterplane.rescan");
    const f = path.join(storage, "tokenstore.v5.json");
    await until(`${f}`, () => fs.existsSync(f) && fs.statSync(f).size > 0, 60_000);
    const store = JSON.parse(fs.readFileSync(f, "utf8"));
    assert.ok(JSON.stringify(store).includes(process.env.WP_IT_CONV), "the fixture conversation is not in the store");
  });

  await check("All sessions: one span filter over Totals, the costliest list and Over time, the phone's layout", async () => {
    await vscode.commands.executeCommand("waterplane.show", "all");
    const v = await probe("all-spans", { tab: "all", needles: ["30 days", "90 days", "All time", "TOTALS", "Costliest conversations", "OVER TIME", "The last 30 calendar days"] });
    assert.ok(v.ok, v.why);
  });

  await check("the Health view shows the series the desktop app left in the folder, without measuring", async () => {
    await vscode.commands.executeCommand("waterplane.show", "health");
    // The source sentence lives behind the status line's `?`, as on the phone.
    const v = await probe("health-repo", { tab: "health", click: 'button[aria-label="what this series means"]', needles: [
      "Read from this folder's .waterplane/repohealth.jsonl", "measured by the waterplane desktop app", "The extension never writes it.",
    ] });
    assert.ok(v.ok, v.why);
    const own = path.join(storage, "health");
    const files = fs.existsSync(own) ? fs.readdirSync(own, { recursive: true }).filter((n) => String(n).endsWith(".jsonl")) : [];
    assert.deepEqual(files, [], "reading measured something into the extension's storage");
  });

  await check("waterplane.healthRefresh measures the folder's git history", async () => {
    // With the desktop app's series in the folder, a refresh only reads it again (one source,
    // `chooseSource`). Take it away so the extension has to measure its own series.
    fs.rmSync(path.join(folder, ".waterplane", "repohealth.jsonl"), { force: true });
    await vscode.commands.executeCommand("waterplane.healthRefresh");
    const dir = path.join(storage, "health");
    const series = () => {
      if (!fs.existsSync(dir)) return null;
      for (const d of fs.readdirSync(dir)) {
        const f = path.join(dir, d, "repohealth.jsonl");
        if (fs.existsSync(f) && fs.readFileSync(f, "utf8").trim()) return f;
      }
      return null;
    };
    const f = await until("a repohealth.jsonl row", series, 120_000);
    const rows = fs.readFileSync(f, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.ok(rows.length >= 1, "no rows");
  });

  // Near the end: opening an editor takes the panel out of view, and the webview probes need it showing.
  await check("CLAUDE.md carries a CodeLens with its every-request weight, and it opens Always-on", async () => {
    const uri = vscode.Uri.file(path.join(folder, "CLAUDE.md"));
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri));
    const lens = await until("the CLAUDE.md lens", async () => {
      const l = await vscode.commands.executeCommand("vscode.executeCodeLensProvider", uri);
      return l?.find((x) => /tokens every request/.test(x.command?.title ?? ""));
    }, 20_000);
    assert.match(lens.command.title, /^~\d+(\.\d)?k? tokens every request · Claude Code/);
    assert.deepEqual(lens.command.arguments, ["always-on"]);
  });

  await check("a .claude/rules file carries the lens too", async () => {
    const uri = vscode.Uri.file(path.join(folder, ".claude", "rules", "style.md"));
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri));
    const lens = await until("the rules lens", async () => {
      const l = await vscode.commands.executeCommand("vscode.executeCodeLensProvider", uri);
      return l?.find((x) => /tokens every request/.test(x.command?.title ?? ""));
    }, 20_000);
    assert.match(lens.command.title, /^~\d+ tokens every request · Claude Code$/);
  });

  await check("closing the panel leaves the extension alive", async () => {
    const t = panelTab();
    if (t) await vscode.window.tabGroups.close(t);
    await until("the panel to close", () => !panelTab(), 10_000);
    await vscode.commands.executeCommand("waterplane.open");
    await until("the panel tab again", panelTab, 15_000);
  });

  await check("the app tab opens once, also with no desktop running, and reloads in place", async () => {
    const appTabs = () => vscode.window.tabGroups.all.flatMap((g) => g.tabs)
      .filter((t) => t.input instanceof vscode.TabInputWebview && t.input.viewType.endsWith("waterplane.app"));
    // A port nothing listens on: this run never contacts, or frames, the person's own desktop.
    const cfg = vscode.workspace.getConfiguration("waterplane");
    await cfg.update("desktopUrl", "http://127.0.0.1:9", vscode.ConfigurationTarget.Global);
    try {
      // Off by default: the command opens nothing (R-integrations-011).
      await vscode.commands.executeCommand("waterplane.openApp");
      await new Promise((r) => setTimeout(r, 500));
      assert.equal(appTabs().length, 0, "the app tab opened with waterplane.appTab off");
      await cfg.update("appTab", true, vscode.ConfigurationTarget.Global);
      await vscode.commands.executeCommand("waterplane.openApp");
      await until("the app tab", () => appTabs().length === 1, 15_000);
      await vscode.commands.executeCommand("waterplane.openApp");
      await vscode.commands.executeCommand("waterplane.reloadApp");
      assert.equal(appTabs().length, 1, "a second run opened a second tab");
      await vscode.window.tabGroups.close(appTabs()[0]);
      await until("the app tab to close", () => appTabs().length === 0, 10_000);
      await vscode.commands.executeCommand("waterplane.reloadApp"); // with no tab: nothing to do, nothing thrown
      assert.equal(appTabs().length, 0);
    } finally {
      await cfg.update("desktopUrl", undefined, vscode.ConfigurationTarget.Global);
      await cfg.update("appTab", undefined, vscode.ConfigurationTarget.Global);
    }
  });

  if (out) fs.writeFileSync(out, JSON.stringify({ vscode: vscode.version, checks }, null, 2));
  const bad = checks.filter((c) => !c.ok);
  if (bad.length) throw new Error(bad.map((c) => `${c.name}: ${c.why}`).join("\n"));
}

module.exports = { run };
