/**
 * The download strips core draws outside the Downloads screen: the bar while files are coming
 * (`PullBar`) and a browser's one-time question (`PullBrowserAsk`). The screen is `features/pull/`.
 */
import { useEffect, useState } from "react";
import { Stowable, StowButton } from "./Stowable";
import { CloudDownload, CloudOff, Download, Loader, Pause, Smartphone, TriangleAlert, X } from "lucide-react";
import { BRAND } from "@waterplane/shared";
import { autoPull, pulls, setAutoPull, type PullRecord } from "./pull";
import { noApkHere } from "./pull/pullConsts";
import { browserPullAsk, pullGone, stripRows } from "./downloadState";
import { fmtRate, fmtSize } from "./format";
import { track } from "./usage";
import { Button } from "./kit";
import { isNativeShell } from "./hostUrl";
import { LS, lsGet, lsSet } from "./storage";
import { ConfirmButton } from "./Confirm";
import { showToast } from "./toast";

/** Repaint clock. Everything a status line says — percent, rate, ETA, "retry in 12s" — is a function of the
 *  current time, and the records only change when bytes land (which on a bad link is the thing that ISN'T
 *  happening). Without this a row freezes exactly when it is most important that it doesn't. */
export function useTick(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

/**
 * The strip shown alongside the send-queue bars while anything is coming DOWN.
 * Same visual language on purpose: both say "work is in flight that you did not
 * have to watch", and putting the incoming half somewhere else would mean
 * nobody sees it.
 */
export function PullBar({ records, onOpen, onRemove }: {
  records: PullRecord[]; onOpen: () => void;
  /** Drop these stopped rows — the strip's own way out, so a dead download
   *  is not a standing bar until someone finds the sheet's row. */
  onRemove?: (rows: PullRecord[]) => void;
}) {
  const active = stripRows(records, autoPull(), { noApk: noApkHere() });
  const now = useTick(active.length > 0);
  if (!active.length) return null;
  const running = active.find((r) => r.state === "downloading");
  const failed = active.filter((r) => r.state === "failed");
  const paused = active.filter((r) => r.state === "paused");
  // Everything left of the button describes the RUNNING file; the queue total is
  // its own clause. Gluing the two together ("emu-05-dialog.png · 0% · 21.2 MB
  // left") stated the whole queue's byte count as that file's size — the png is
  // 215 KB — and left the 0% pointing at a number it has nothing to do with.
  const queueLeft = active.reduce((n, r) => n + Math.max(0, (r.item.size || 0) - r.received), 0);
  const runTotal = running ? running.item.size || running.received : 0;
  const runLeft = running ? Math.max(0, runTotal - running.received) : 0;
  const pct = running && runTotal > 0 ? Math.floor((running.received / runTotal) * 100) : 0;
  // Read off the clock, exactly like the screen's row: a spinner over a stream
  // that has not moved in 12 s says the opposite of what is happening, and a
  // download parked at 0% is precisely when this strip is worth reading.
  const stalled = !!running && now - (running.lastProgressAt ?? running.updatedAt) > 12_000;
  const rest = active.length - (running ? 1 : 0);
  const queueTail = queueLeft > 0 ? ` · ${fmtSize(queueLeft)} left` : "";
  // What a fold is keyed on (`stow.ts`): one fact per file in the strip, and
  // one more per file that stopped — a new download or a failure is news and
  // brings the strip back; progress on a file already there is not.
  const stowKey = active.flatMap((r) => [r.item.id, r.state === "failed" ? `failed ${r.item.id}` : ""]).join("\n");
  return (
    /* `pull-strip` marks it as the INCOMING half of the strip: it is pure
       progress, carrying no verdict and no action but its own sheet, which is
       what lets typing room hide it while the send-queue bars — receipts, with
       Restore and Manage on them — stay.

       NOT `pull-bar`, which is the 3px progress bar on a row above (line ~429).
       It was, and the two rules are 1500 lines apart in one stylesheet: the
       marker silently picked up `display: block`, `height: 3px` and — the one
       that did the damage — `flex: 0 0 100%`. In the launcher's flex COLUMN a
       100% basis is 100% of the column's HEIGHT, and `flex-shrink: 0` means it
       does not give any of it back, so this strip claimed the whole screen and
       the repo list had nowhere to render. Reopening the app did not help: the
       download is still in the queue, so the strip is still mounted. */
    <Stowable slot="downloads" stowKey={stowKey} label="downloads" icon={CloudDownload}
      detail={running ? `${pct}%` : failed.length ? `${failed.length} stopped` : `${active.length}`}>
    <div className={`outbox-recover pull-strip ${failed.length || stalled ? "failed" : running ? "sending" : "queued"}`}>
      {running ? (stalled ? <CloudOff size={14} /> : <Loader size={14} className="spin" />) : failed.length ? <TriangleAlert size={14} /> : paused.length ? <Pause size={14} /> : <CloudDownload size={14} />}
      <span>
        {running
          // Numbers lead and the name trails: the strip is one ellipsised line
          // (`.pull-strip > span`), and a clipped file name loses nothing the
          // sheet does not name, where a clipped "74% · 2 MB left" lost the point.
          ? `${stalled ? `stalled at ${pct}%` : `${pct}%`}`
            + (runLeft > 0 ? ` · ${fmtSize(runLeft)} left` : "")
            + (!stalled && running.rate ? ` · ${fmtRate(running.rate)}` : "")
            + (rest > 0 ? ` · +${rest} more (${fmtSize(queueLeft)})` : "")
            + ` · ${running.item.name}`
          : failed.length
            ? failed.every(pullGone)
              ? `${failed.length} download${failed.length > 1 ? "s" : ""} no longer on the desktop`
              : `${failed.length} download${failed.length > 1 ? "s" : ""} stopped${queueTail}`
            : paused.length === active.length
              ? `${paused.length} download${paused.length > 1 ? "s" : ""} paused${queueTail}`
              : `${active.length} file${active.length > 1 ? "s" : ""} to download${queueTail}`}
      </span>
      {!running && failed.length > 0 && onRemove && (failed.some((r) => r.received > 0)
        ? <ConfirmButton className="key" title="remove the stopped downloads, and the bytes they kept"
            confirmTitle="tap again to drop them and their kept bytes" onConfirm={() => onRemove(failed)}>
            <X size={14} /> remove
          </ConfirmButton>
        : <Button title="remove the stopped downloads from the queue"
            onClick={() => onRemove(failed)}><X size={14} /> remove</Button>)}
      <Button onClick={onOpen}><Download size={14} /> Downloads</Button>
      <StowButton />
    </div>
    </Stowable>
  );
}

const onAndroid = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

/**
 * The one-time question a browser tab asks when it starts fetching on its own:
 * is the app on this phone too? Each WebView keeps its own auto-download
 * switch, so a browser and the APK side by side both fetch every build — and
 * the browser cannot see the APK, so it asks (`browserPullAsk`). Rendered under
 * the download strip, where the doubled transfer is already on screen.
 *
 * *app only* turns auto-download off HERE and pauses the automatic transfer
 * already running here (the switch alone would let it finish). Either answer
 * is final, and both toasts name where the switch lives.
 */
export function PullBrowserAsk({ records }: { records: PullRecord[] }) {
  const [answered, setAnswered] = useState(() => lsGet(LS.pullBrowserAsk) === "1");
  if (!browserPullAsk({ native: isNativeShell(), android: onAndroid(), auto: autoPull(), answered, records })) return null;
  const answer = (appOnly: boolean) => {
    lsSet(LS.pullBrowserAsk, "1");
    setAnswered(true);
    if (!appOnly) {
      track("action:pull.browserask.keep");
      showToast("Auto-download stays on in this browser. Downloads › What comes by itself has the switch.");
      return;
    }
    track("action:pull.browserask.apponly");
    const running = records.filter((r) => !r.local && r.state === "downloading");
    setAutoPull(false);
    for (const r of running) pulls.pause(r.item.id);
    showToast(`Auto-download is off in this browser${running.length ? ` and ${running.length === 1 && running[0] ? running[0].item.name : `${running.length} downloads`} paused here` : ""} — the app fetches them. Downloads › What comes by itself turns it back on.`);
  };
  return (
    <div className="outbox-recover ask">
      <Smartphone size={14} />
      <span>Auto-download in this browser too? If the {BRAND.displayName} app is on this device, it already fetches these — keep both on and every file downloads twice.</span>
      <Button onClick={() => answer(true)}
        title="turn auto-download off in this browser only — the app keeps fetching">
        <Smartphone size={14} /> off — app has it
      </Button>
      <Button onClick={() => answer(false)}
        title="keep auto-download on in this browser">
        <Download size={14} /> keep on — no app
      </Button>
    </div>
  );
}
