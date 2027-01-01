/**
 * Web module state lives in `createStore` (`sdk/store.ts`), and the number of
 * hand-rolled stores only goes down.
 *
 * State somebody watches is a `createStore` with one writer; a snapshot built
 * from several fields is a `createView`. This ratchet counts, as TEXT (no
 * build, no import), per file in `packages/web/src` and `packages/extensions/<id>/web`:
 * top-level `let`s, module-level listener `Set`s and own `useSyncExternalStore`
 * calls. A file not on a list, or a count above its number, fails; a count
 * below fails too, so the number is lowered in the same commit that migrates
 * one. Raising a number is a decision, never a way to pass.
 *
 * A moved file keeps its numbers: its row moves with it (new key, same count).
 * Why: docs/notes/web-architecture.md#state-stores-with-one-writer
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { classify, parseAllowlist } from "../scripts/release/public-lib.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const WEB_SRC = join(ROOT, "packages", "web", "src");
const EXT_DIR = join(ROOT, "packages", "extensions");

// Keys: a path under packages/web/src, or `packages/extensions/<id>/web/...` from the repo root.

/** Top-level `let`/`var` per file. A latch, timer, memo or private state may stay one; state somebody watches may not. Lower, never raise. */
const MAX_LETS = {
  "AskText.tsx": 1,
  "Confirm.tsx": 3,
  "FanoutSheet.tsx": 2,
  "MdTable.tsx": 1,
  "UpdateBanner.tsx": 1,
  "ZoomableImage.tsx": 1,
  "agentCount.ts": 2,
  "artifactMarks.ts": 1,
  "backStep.ts": 13,
  "besideRoom.ts": 1,
  "boot/brandMigrate.ts": 1,
  "core/api.ts": 1,
  "core/extensionPoints.ts": 10,
  "core/launcher/PlainFolders.tsx": 1,
  "core/compose/fillAway.ts": 1, // a latch nobody watches: read once, when the person is back
  "core/pluginCalls.ts": 1,
  "core/queue/relayOwner.ts": 9,
  "core/queue/store.ts": 1,
  "core/readerPoints.ts": 1, // the registry's binding, as sdk/approvalLines.ts
  "core/route/landRoute.ts": 1,
  "core/sessions/tabsSyncSaver.ts": 1,
  "core/settings/SettingsSheet.tsx": 1,
  "core/streamRouter.ts": 2,
  "core/term/screenSweep.ts": 1,
  "dateFmt.ts": 1,
  "demo/host/ledger.ts": 1,
  "demo/mode.ts": 2,
  "demo/transport.ts": 1,
  "deviceToken.ts": 2,
  "dictateQueue.ts": 6, // +1 2026-12-04: the armed-send seam the compose bar binds (`bindArmedSend`), a latch
  "download.ts": 1,
  "features/appLock/actions.ts": 1,
  "features/appLock/lockActions.ts": 2,
  "features/appLock/tokenSealActions.ts": 3,
  "features/appLock/wakeActions.ts": 1,
  "features/cliRestart/actions.ts": 1,
  "features/codeFolder/actions.ts": 2,
  "features/hosts/actions.ts": 1,
  "features/images/actions.ts": 2,
  "features/images/viewerActions.ts": 1,
  "features/repoSync/actions.ts": 1,
  "features/search/actions.ts": 1,
  "features/tokens/actions.ts": 1,
  "fileMtime.ts": 1,
  "format.ts": 2,
  "gitLanding.ts": 1,
  "hints.ts": 4,
  "hostBoot.ts": 1,
  "hostUrl.ts": 8,
  "idb.ts": 2,
  "kit/Receipt.tsx": 1,
  "kit/receiptStore.ts": 3,
  "lanLink.ts": 5,
  "link/hostRestart.ts": 2,
  "link/linkBus.ts": 1,
  "link/linkDoc.ts": 1,
  "link/linkLog.ts": 3,
  "link/linkMeters.ts": 2,
  "link/linkOps.ts": 1,
  "link/linkPulse.ts": 6,
  "link/linkSeriesStore.ts": 6,
  "link/linkStalls.ts": 7,
  "link/linkStatus.ts": 2,
  "link/linkStore.ts": 4,
  "link/linkSync.ts": 1,
  "localRt.ts": 12,
  "nativeInstall.ts": 2,
  "nativeKeystore.ts": 2, // latch: the one no-sheet reading of the lock words was asked for (the words themselves are a store); the machine report's source, bound once (nobody watches it)
  "newSheetTab.ts": 1,
  "offlineCache.ts": 2,
  "outbox.ts": 3,
  "packages/extensions/android-apps/web/appRun.ts": 3, // memo and timer: the last records and installer facts the boot half was told (nobody watches them), the one-second look while something is under way
  "packages/extensions/android-apps/web/facts.ts": 1, // latch: the read under way
  "packages/extensions/android-apps/web/installLog.ts": 3, // + latch: the log read under way
  "packages/extensions/android-apps/web/installedNow.ts": 1, // timer: many records change at once, the phone is asked once
  "packages/extensions/android-apps/web/state.ts": 1,
  "packages/extensions/android-apps/web/view.ts": 1, // latch: the page's one Back step
  "packages/extensions/desktop/web/player.ts": 1,
  "packages/extensions/desktop/web/state.ts": 2,
  "packages/extensions/links/web/state.ts": 2,
  "packages/extensions/ocr/web/assets.ts": 2,
  "persist.ts": 1,
  "pqKem.ts": 1,
  "randId.ts": 1,
  "repoColors.ts": 1,
  "routing.ts": 1,
  "scrollKeep.ts": 2,
  "sdk/appPairs.ts": 1, // one link and its timer, held until a feature has registered; nobody watches them
  "sdk/demoPlugin.ts": 1,
  "sdk/extensions.ts": 2,
  "sdk/install.ts": 2,
  "sdk/ledgers.ts": 1,
  "sdk/secretFillers.ts": 1,
  "sdk/approvalLines.ts": 1, // the registry's binding, set once by core/extensionPoints.ts (nobody watches it), as secretFillers
  "sessionTabs.ts": 6,
  "settings.ts": 3,
  "setupRemedy.ts": 1,
  "shellLink.ts": 6,
  "shellShare.ts": 1,
  "slotAskStore.ts": 4,
  "stow.ts": 3,
  "syncState.ts": 1,
  "theme.ts": 1,
  "themeOverlay.ts": 2,
  "thumbCache.ts": 2,
  "toast.ts": 6,
  "toolbar.ts": 1,
  "usage.ts": 3,
  "useInstallCaps.ts": 1,
  "useVoice.ts": 2,
  "ws.ts": 2,
};

// A private extension's rows stand in ITS `publictree.json` (`lets`, paths relative to it), so this public file does not name its files.
for (const id of readdirSync(EXT_DIR)) {
  const f = join(EXT_DIR, id, "publictree.json");
  if (!existsSync(f)) continue;
  for (const [rel, n] of Object.entries(JSON.parse(readFileSync(f, "utf8")).lets ?? {})) MAX_LETS[`packages/extensions/${id}/${rel}`] = n;
}

/** Module-level listener collections per file (hand-rolled subscribe). Ends at the event-only files. */
const MAX_LISTENER_SETS = {
  "AskText.tsx": 1,
  "Confirm.tsx": 2,
  "MdTable.tsx": 1,
  "agentCount.ts": 1,
  "backStep.ts": 1,
  "core/launcher/PlainFolders.tsx": 1,
  "core/queue/relayOwner.ts": 1,
  "core/session/modeSwitch.ts": 1,
  "dateFmt.ts": 1,
  "dictateLang.ts": 1,
  "dictateQueue.ts": 1,
  "hints.ts": 2,
  "kit/receiptStore.ts": 1,
  "localRt.ts": 1,
  "repoColors.ts": 1,
  "sessionTabs.ts": 1,
  "shellLink.ts": 2,
  "shellShare.ts": 1,
  "slotAskStore.ts": 1,
  "slowJobs.ts": 1,
  "stow.ts": 1,
  "syncState.ts": 1,
  "theme.ts": 1,
  "themeOverlay.ts": 1,
  "toast.ts": 2,
  "usage.ts": 1,
  "useVoice.ts": 1,
};

/** `useSyncExternalStore(` calls per file outside sdk/store.ts. */
const MAX_OWN_USES = {
  "MdTable.tsx": 1,
  "NetPulseBar.tsx": 2,
  "Stowable.tsx": 2,
  "core/prefStore.ts": 1,
  "core/route/useRoute.ts": 1,
  "core/session/modeSwitch.ts": 1,
  "gitLanding.ts": 2,
  "kit/offlineGate.tsx": 1,
  "sdk/extensions.ts": 2,
  "sdk/install.ts": 1,
  "slowJobs.ts": 1,
  "useInstallCaps.ts": 1,
  "useRemoteResource.ts": 1,
};

function walk(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    if (n === "node_modules") continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) && !n.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const roots = [
  { dir: WEB_SRC, key: (p) => relative(WEB_SRC, p) },
  ...readdirSync(EXT_DIR)
    .map((id) => join(EXT_DIR, id, "web"))
    .filter((d) => existsSync(d))
    .map((dir) => ({ dir, key: (p) => relative(ROOT, p) })),
];
const FILES = roots.flatMap((r) => walk(r.dir).map((p) => ({ rel: r.key(p), text: readFileSync(p, "utf8") })));
const count = (text, re) => text.split("\n").filter((l) => re.test(l)).length;

const RULES = parseAllowlist(readFileSync(join(ROOT, "deploy/public-allowlist.txt"), "utf8"));
const isPrivate = (path) => classify(path, RULES).included === false;
const PUBLIC_TREE = isPrivate("scripts/release/train.sh") && !existsSync(join(ROOT, "scripts/release/train.sh"));
const MOVED = "if the file moved, its row moves with it: rename the key, keep the number";

function ratchet(max, re, what, fix, skip = () => false) {
  const seen = new Set();
  for (const { rel, text } of FILES) {
    if (skip(rel)) continue;
    const n = count(text, re);
    if (n === 0) continue;
    seen.add(rel);
    const m = max[rel];
    assert.ok(m !== undefined, `${rel} has ${n} ${what} and is not on the list: ${fix} (${MOVED})`);
    assert.ok(n <= m, `${rel} has ${n} ${what}, over ${m}: ${fix}`);
    assert.ok(n >= m, `${rel} has ${n} ${what}, under ${m}: lower the number in tools/webstores.test.mjs (a private extension: in its publictree.json)`);
  }
  for (const rel of Object.keys(max)) {
    // The public snapshot leaves out what the allow-list keeps private: absent there is not moved.
    if (PUBLIC_TREE && !existsSync(join(ROOT, rel)) && isPrivate(rel)) continue;
    assert.ok(seen.has(rel), `${rel} is on the list but has none: remove its row (${MOVED})`);
  }
}

test("top-level let counts per file only go down", () => {
  ratchet(
    MAX_LETS,
    /^(export )?(let|var) /,
    "top-level let(s)",
    "state somebody watches goes in createStore (sdk/store.ts); a latch, timer or memo may stay a let: raise the number as a decision",
  );
});

test("hand-rolled listener sets only go down", () => {
  ratchet(
    MAX_LISTENER_SETS,
    /^(export )?const \w+ = new Set<(\(|\w*(Listener|Handler|Watcher|Fn)\b)/,
    "module-level listener set(s)",
    "subscribers of a value are a createStore or createView (sdk/store.ts), not a Set of your own",
  );
});

test("own useSyncExternalStore calls only go down", () => {
  ratchet(
    MAX_OWN_USES,
    /useSyncExternalStore\(/,
    "useSyncExternalStore call(s)",
    "read a store with useStore / useStoreSelect (sdk/store.ts), not useSyncExternalStore of your own",
    (rel) => rel === "sdk/store.ts",
  );
});

test("no export let anywhere", () => {
  const bad = FILES.filter((f) => count(f.text, /^export (let|var) /) > 0).map((f) => f.rel);
  assert.deepEqual(bad, [], "an exported let is a store nobody can subscribe to: make it a createStore or createView and export a read function");
});

test("the queue's ref mirror cannot come back", () => {
  const bad = FILES.filter((f) => /\b(outboxRef|queueBlockedRef)\.current\s*=[^=]/.test(f.text)).map((f) => f.rel);
  assert.deepEqual(bad, [], "the outbox store is the truth: write it with writeOutbox, never assign a ref mirror");
});

test("createView and useStoreSelect stay in sdk/store.ts, off the sdk barrel", () => {
  const store = readFileSync(join(WEB_SRC, "sdk", "store.ts"), "utf8");
  assert.match(store, /export function createView\b/, "sdk/store.ts must export createView");
  assert.match(store, /export function useStoreSelect\b/, "sdk/store.ts must export useStoreSelect");
  const index = readFileSync(join(WEB_SRC, "sdk", "index.ts"), "utf8");
  assert.ok(!/\bcreateView\b|\buseStoreSelect\b/.test(index), "sdk/index.ts must not name createView or useStoreSelect: the extension surface stays put (decide it on purpose, with the api surface golden)");
});
