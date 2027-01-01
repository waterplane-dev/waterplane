/**
 * One download as a flat row: name, one line, one action. A tap opens it in place with the rest
 * (what made it, where it went, install, delete).
 */
import { useState } from "react";
import { ChevronDown, ChevronRight, Loader, PackageCheck, PackagePlus, Pause, Play, RotateCw, Save, Settings, Trash2, X } from "lucide-react";
import type { RepoTarget } from "@waterplane/shared";
import { pulls, type PullRecord } from "../../pull";
import { saveNow, useSaving } from "../../download";
import { checkedLine, downloadAction, pullGone } from "../../downloadState";
import { installOffer, installStatusText, installVerbText, repeatedVersionText, tapOnlyRow, type InstallCaps } from "../../installPolicy";
import { nativeInstall, openInstallSettings } from "../../nativeInstall";
import { dateTimeText, dayTimeText } from "../../dateFmt";
import { fmtSize } from "../../format";
import { useTick } from "../../PullSheet";
import { track } from "../../usage";
import { showToast } from "../../toast";
import { ConfirmButton } from "../../Confirm";
import { Button, Row, RowTitle, RowSub, useBusy } from "../../kit";
import { progress, statusLine } from "./statusLogic";

export interface RowCtx {
  repos: RepoTarget[];
  caps: InstallCaps;
  /** Every row's app identity, for `repeatedVersionText`. */
  siblings: readonly { name: string; pkg?: string; pkgVersion?: string; mtime?: number }[];
  onDismiss: (id: string) => void;
  /** This phone's switch, off: offered on a row nobody here asked for. Absent = it is off already. */
  onAutoOff?: () => void;
}

/** The distance beside the stamp, only while it says something the stamp does not. */
function fmtAgo(ms: number): string {
  const min = Math.floor((Date.now() - ms) / 60000);
  if (min < 0 || min >= 1440) return "";
  return min < 1 ? " · just now" : min < 60 ? ` · ${min}m ago` : ` · ${Math.floor(min / 60)}h ago`;
}

function installRow(r: PullRecord) {
  return {
    name: r.item.name, state: r.state, evicted: r.evicted, pkg: r.pkg, pkgLabel: r.pkgLabel, pkgVersion: r.pkgVersion,
    install: r.install, installError: r.installError, tapOnly: tapOnlyRow(r),
  };
}

/** The row without its queue entry: the desktop is told too, unless this phone asked for it itself. */
function drop(r: PullRecord, onDismiss: (id: string) => void): void {
  void pulls.remove(r.item.id);
  if (!r.local) onDismiss(r.item.id);
}

/** A download still on its way: status, bar, and the one action that fits. */
export function ComingRow({ rec, ctx }: { rec: PullRecord; ctx: RowCtx }) {
  const { item, state, received } = rec;
  const [open, setOpen] = useState(false);
  const now = useTick(state === "downloading" || !!rec.nextRetryAt);
  const { total, pct, stalled } = progress(rec, now);
  const retry = () => { track("action:pull.retry"); pulls.retry(item.id); };
  // Only the transfer THIS page owns can be paused: a Background Fetch belongs to the browser.
  const action = state === "downloading"
    ? rec.engine !== "bgfetch" && (
      <Button data-hint="pull.pause" title="pause (keeps what has downloaded)"
        onClick={() => { track("action:pull.pause"); pulls.pause(item.id); }}><Pause size={15} /> Pause</Button>
    )
    : state === "paused" ? <Button data-hint="pull.retry" title="resume from where it stopped" onClick={retry}><Play size={15} /> Resume</Button>
      : pullGone(rec) ? <Button variant="danger" title="remove it from the queue" onClick={() => drop(rec, ctx.onDismiss)}><Trash2 size={15} /> Remove</Button>
        : state === "failed" ? <Button data-hint="pull.retry" title="try again from where it stopped" onClick={retry}><RotateCw size={15} /> Try again</Button>
          : <Button title="fetch it now" onClick={retry}><RotateCw size={15} /> {received > 0 ? "Resume" : "Download"}</Button>;
  return (
    <div className={`dl-item${open ? " open" : ""}`}>
      <div className="dl-line">
        <Row as="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          <RowTitle>{item.name}</RowTitle>
          <RowSub className={state === "failed" || stalled ? "warn" : undefined}>{statusLine(rec, now)}</RowSub>
          {total > 0 && (
            <span className="pull-bar"><span className={`pull-bar-fill ${state === "downloading" && !stalled ? "live" : ""}`} style={{ width: `${pct}%` }} /></span>
          )}
        </Row>
        {action}
      </div>
      {open && (
        <div className="dl-open">
          <About rec={rec} ctx={ctx} />
          {rec.error && <p className="dl-note">{rec.error}{rec.attempts > 1 ? ` · ${rec.attempts} tries` : ""}</p>}
          {(rec.wireBytes ?? 0) > received + 1024 && <p className="dl-note">{fmtSize(rec.wireBytes ?? 0)} pulled over the link so far</p>}
          <div className="dl-acts">
            <Button variant="danger" title="remove from the queue, and delete what was fetched"
              onClick={() => drop(rec, ctx.onDismiss)}><Trash2 size={15} /> remove</Button>
            {ctx.onAutoOff && !rec.local && (
              <Button data-hint="pull.auto" title="nothing comes to this phone by itself any more" onClick={ctx.onAutoOff}><X size={15} /> auto off here</Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Where a file came from and which build of it this is. */
function About({ rec, ctx }: { rec: PullRecord; ctx: RowCtx }) {
  const { item } = rec;
  // Resolved here as well as stored: a row made from a cold-tapped notification predates the repo listing.
  const repo = item.repoName || ctx.repos.find((r) => r.id === item.repoId)?.repoName || "";
  const repeat = repeatedVersionText({ ...installRow(rec), mtime: item.mtime }, ctx.siblings);
  const version = rec.pkgVersion ? `${rec.pkgLabel || rec.pkg || "version"} ${rec.pkgVersion}` : "";
  return (
    <>
      <p className="dl-note" title={item.relPath}>
        {[rec.local ? "you asked for it" : "came by itself", repo, version].filter(Boolean).join(" · ")}
      </p>
      {item.mtime ? (
        <p className="dl-note" title={item.ts ? `queued ${dateTimeText(item.ts)}` : undefined}>created {dayTimeText(item.mtime)}{fmtAgo(item.mtime)}</p>
      ) : null}
      {repeat && <p className="dl-note warn">{repeat}</p>}
    </>
  );
}

/** A finished download: one compact line, the rest on a tap. */
export function FileRow({ rec, ctx }: { rec: PullRecord; ctx: RowCtx }) {
  const { item, evicted } = rec;
  const [open, setOpen] = useState(false);
  const saving = useSaving(item.id);
  const [checking, check] = useBusy();
  const [checked, setChecked] = useState<string | null>(null);
  const row = installRow(rec);
  const offer = installOffer(row, ctx.caps);
  const installLine = installStatusText(row);
  const save = downloadAction(rec) === "save";
  const stamp = item.mtime || item.ts;
  // A trouble is said on the closed row: nothing else would send somebody to open it.
  const trouble = rec.install === "failed" ? installLine : rec.saveError ? statusLine(rec, Date.now()) : null;
  return (
    <div className={`dl-item${open ? " open" : ""}`}>
      <div className="dl-line">
        <Row as="button" aria-expanded={open} title={item.relPath} onClick={() => setOpen(!open)}>
          <RowTitle>{item.name}</RowTitle>
          <span className="dl-val">{fmtSize(item.size || rec.received)}{stamp ? ` · ${dayTimeText(stamp)}` : ""}</span>
          {open ? <ChevronDown size={16} className="dl-chev" /> : <ChevronRight size={16} className="dl-chev" />}
          {trouble && !open && <RowSub className="warn">{trouble}</RowSub>}
        </Row>
      </div>
      {open && (
        <div className="dl-open">
          <p className={`dl-note${rec.saveError ? " warn" : ""}`}>{checking !== null ? "checking…" : checked ?? statusLine(rec, Date.now())}</p>
          <About rec={rec} ctx={ctx} />
          {installLine && <p className={`dl-note${rec.install === "failed" ? " warn" : ""}`}>{installLine}</p>}
          {offer.reason && <p className="dl-note">{offer.reason}</p>}
          <div className="dl-acts">
            {offer.verb === "install" && (
              <Button variant="primary" title={`install ${item.name} on this phone`}
                onClick={() => {
                  track("action:pull.install");
                  void nativeInstall(item.id).catch((e: unknown) => showToast(e instanceof Error ? e.message : "could not start the install"));
                }}>
                {rec.install === "failed" ? <RotateCw size={15} />
                  : rec.install === "installed" ? <PackageCheck size={15} /> : <PackagePlus size={15} />}
                {" "}{installVerbText(rec.install, rec.installError)}
              </Button>
            )}
            {offer.settings && (
              <Button title="open the phone's install-unknown-apps setting"
                onClick={() => {
                  track("action:pull.installSettings");
                  void openInstallSettings().catch(() => showToast("this phone has no screen for that switch"));
                }}><Settings size={15} /> allow installs</Button>
            )}
            {evicted && (
              <Button title="download it again" onClick={() => { track("action:pull.retry"); pulls.retry(item.id); }}>
                <RotateCw size={15} /> fetch again
              </Button>
            )}
            {/* A file the folder says is there is not offered a second save (MediaStore would rename a copy):
                the button re-asks the folder where it is instead. */}
            {!evicted && (save ? (
              <Button title="put it where a file manager can see it" onClick={() => { track("action:pull.save"); void saveNow(item.id); }}>
                {saving ? <><Loader size={15} className="spin" /> saving…</> : <><Save size={15} /> save to device</>}
              </Button>
            ) : (
              <Button title="ask the phone's file folder whether it is there"
                onClick={() => {
                  track("action:pull.verify");
                  void check(async () => setChecked(checkedLine(await pulls.verifySaved(item.id), rec)));
                }}>check it is there</Button>
            ))}
            {evicted ? (
              <Button variant="danger" title="remove it from this list" onClick={() => drop(rec, ctx.onDismiss)}><Trash2 size={15} /> remove</Button>
            ) : (
              // The only copy of these bytes on this phone, and a re-fetch costs the whole file: so it arms.
              <ConfirmButton className="key danger" title="delete the downloaded file from this device"
                confirmTitle="tap again to delete these bytes"
                onConfirm={() => { drop(rec, ctx.onDismiss); showToast(`deleted ${item.name} from this device`); }}>
                <Trash2 size={15} /> delete
              </ConfirmButton>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
