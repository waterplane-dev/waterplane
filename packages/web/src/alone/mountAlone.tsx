/**
 * One extension's manifest alone on a page: which desktop, then the one WebSocket (`ws.ts`, the app's own class and its one
 * instance), the manifest's `boot` and pushes, its FIRST sheet drawn for good, and the layers a sheet needs (toast, confirm,
 * hint, Back). For an app that must hold no more of waterplane than one extension's screens.
 *
 * The registry (`features/registry.ts`) is never imported, nor `App.tsx`: `createFeatureRunner` takes the two manifests given
 * to it, the extension's and the password gate's. What is left out at build time: `standins/table.mjs`.
 */
import "../hostBoot"; // first: finishes a desktop switch before anything reads storage
import { StrictMode, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { PROTOCOL_VERSION, type HostMessage } from "@waterplane/shared";
import { api } from "../api";
import { holdBack, useBackStep } from "../backStep.ts";
import { bindCore, core } from "../core/api.ts";
import { createFeatureRunner } from "../core/featureRun.ts";
import { pluginCalls } from "../core/pluginCalls.ts";
import { useBootBack } from "../core/route/bootBack.ts";
import { streamRouter } from "../core/streamRouter.ts";
import { askConfirm, ConfirmHost } from "../Confirm";
import { AuthGate, authGate, useAuthGate } from "../core/authGate.ts";
import { HintLayer } from "../HintLayer";
import { installHints } from "../hints";
import { hostBase, hostConfigured, installHostRouting, requestHostSetup } from "../hostUrl.ts";
import { Button } from "../kit/Button";
import { primeLockNouns } from "../nativeKeystore.ts";
import { useConnStatus } from "../sdk/connStatus.ts";
import type { FeatureManifest } from "../sdk/types.ts";
import { SetLine } from "../SettingsKit";
import { installTheme } from "../theme";
import { showToast } from "../toast.ts";
import { ToastLayer } from "../ToastLayer";
import { installUiScale } from "../uiScale";
import { makeConnection, type HostConnection } from "../ws.ts";
import { Under } from "./Under.tsx";
import { coreAlone, ELSEWHERE, sessionsAfter, type AloneTakes, type AloneWorld } from "./coreAlone.ts";
import { hush, neverReload, type Quiet } from "./quiet.ts";
import type { Offered } from "./offered.ts";
import { typerOn, type TypeOnce } from "./typeOnce.ts";
import { WhichDesktop } from "./WhichDesktop.tsx";
import "../styles.css";

export interface AloneOptions {
  /** One sentence under the address: what this page vouches for and what it only passes on. */
  note?: string;
  /** What the extension does here itself where the main app would (`coreAlone.ts`). */
  takes?: AloneTakes;
  /** While it holds true, the page says nothing round the sheet: a toast waits, and the connection line names no address. The sheet sees to itself. */
  quiet?: Quiet;
  /** The desktop's address as another app of this phone hands it over, for the first screen's field. Never connected to by itself. */
  offered?: Offered;
}

const NEWER = "The desktop is newer than this app. If something is missing here, update this app.";
const OLDER = "The desktop is older than this app. If something is missing here, update the desktop.";

function start(manifest: FeatureManifest, sheet: string, takes?: AloneTakes): HostConnection {
  let world: AloneWorld = { sessions: [], repos: [], reposAt: 0 };
  // A failed read keeps the last list; `reposAt` says how old it is.
  const refreshRepos = (): void => { void api.repos().then((repos) => { world = { ...world, repos, reposAt: Date.now() }; }, () => {}); };
  const conn = makeConnection();
  bindCore(coreAlone({ conn, sheet, world: () => world, refreshRepos, toast: showToast, confirm: askConfirm, takes }));
  const run = createFeatureRunner([authGate, manifest], core);
  let saidVersion = false; // once a page, not on every reconnect
  conn.on((msg: HostMessage) => {
    const sessions = sessionsAfter(world.sessions, msg);
    if (sessions) world = { ...world, sessions };
    if (msg.t === "welcome") {
      refreshRepos();
      if (msg.protocol !== PROTOCOL_VERSION && !saidVersion) { saidVersion = true; showToast(msg.protocol > PROTOCOL_VERSION ? NEWER : OLDER); }
    }
    pluginCalls().onFrame(msg);
    streamRouter().onText(msg);
    run.dispatch(msg);
  });
  conn.onBinary((frame) => { streamRouter().onBinary(frame); });
  run.boot();
  return conn;
}

function useStill(quiet?: Quiet): boolean {
  const [still, setStill] = useState(!!quiet?.get());
  useEffect(() => quiet?.subscribe(() => setStill(quiet.get())), [quiet]);
  return still;
}

const SIGN_IN_AFTER = "The desktop asks this phone to sign in. That comes after this step; to sign in now, stop here first.";
/** Not connected, and to what: with the way to another address, since nothing else on this page leads there. */
function LinkLine({ still, gated }: { still: boolean; gated: boolean }) {
  const open = useConnStatus() === "open";
  if (gated) return <SetLine role="status" style={{ padding: "8px var(--gutter)" }}><span>{SIGN_IN_AFTER}</span></SetLine>;
  if (open) return null;
  return (
    <SetLine role="status" style={{ padding: "8px var(--gutter)", flexWrap: "wrap", gap: 8 }}>
      <span>No connection to {(!still && hostBase()) || "the desktop"} yet.</span>
      <Button onClick={requestHostSetup}>Change the address</Button>
    </SetLine>
  );
}

function Page({ conn, sheet, note, quiet, offered }: { conn: HostConnection | null; sheet: () => ReactNode; note?: string; quiet?: Quiet; offered?: Offered }) {
  const gated = useAuthGate(), still = useStill(quiet), gate = !!gated && !still; // while the sheet asks for silence no desktop puts its gate over it
  const [asking, setAsking] = useState(!conn);
  useBootBack(true);
  useBackStep(asking && !!conn, () => setAsking(false)); // over a page that has a desktop, Back is Cancel
  useEffect(() => {
    const open = (): void => setAsking(true);
    window.addEventListener("app:host-setup", open); // `requestHostSetup`: the line above and the gate's "pair with code"
    return () => window.removeEventListener("app:host-setup", open);
  }, []);
  useEffect(() => { if (!gate || asking) return; holdBack(true); return () => holdBack(false); }, [gate, asking]); // under the gate Back would walk the sheet, unseen
  const which = <WhichDesktop note={note} offered={offered} asksCode={!!gated} onCancel={conn ? () => setAsking(false) : undefined} />;
  if (!conn) return which;
  return (
    <Under over={asking ? which : gate ? <AuthGate reconnect={() => conn.reconnect()} unlockSeal={async () => ELSEWHERE} /> : null}>
      <LinkLine still={still} gated={!!gated && still} />{sheet()}
    </Under>
  );
}

/** → what the page may do beside its extension's own calls; null while it has no desktop. */
export function mountAlone(manifest: FeatureManifest, { note, takes, quiet, offered }: AloneOptions = {}): { typeOnce: TypeOnce } | null {
  const def = manifest.sheets?.[0];
  if (!def) throw new Error(`${manifest.id} has no sheet to show`);
  installTheme();
  installUiScale();
  installHostRouting(); // before any request: `/api` goes to the desktop, with this phone's sign-in
  primeLockNouns();
  installHints();
  neverReload();
  if (quiet) hush(quiet);
  const conn = hostConfigured() ? start(manifest, def.id, takes) : null;
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Page conn={conn} sheet={() => def.render(core())} note={note} quiet={quiet} offered={offered} />
      <HintLayer /><ToastLayer /><ConfirmHost />
    </StrictMode>,
  );
  return conn && { typeOnce: typerOn(conn) };
}
