/** Downloads' first page: what comes by itself (one line), what is coming now, the files on this phone. */
import type { ComponentType } from "react";
import { ChevronRight, CloudDownload, RotateCw, Trash2 } from "lucide-react";
import { pulls, type PullRecord } from "../../pull";
import { nativePullSupported } from "../../nativePull";
import { hostBase } from "../../hostUrl";
import { deleteAllLines } from "../../downloadState";
import { askConfirm } from "../../Confirm";
import { showToast } from "../../toast";
import { track } from "../../usage";
import { SheetHead } from "../../Sheet";
import { TITLE } from "../../sheetNames";
import { useTick } from "../../PullSheet";
import { Empty } from "../../Empty";
import { Hint, Row, RowTitle } from "../../kit";
import { ComingRow, FileRow, type RowCtx } from "./DownloadRow";
import type { Sections } from "./sectionsLogic";

export function MainPage({ sections, ctx, byItself, onByItself, AppsLine, online, onDismissAll, onClose }: {
  sections: Sections<PullRecord>;
  ctx: RowCtx;
  /** The state on the "What comes by itself" row (`byItselfWords`). */
  byItself: string;
  onByItself: () => void;
  AppsLine?: ComponentType;
  online: boolean;
  /** Drop exactly these on the desktop, with one toast (`done`). False = the link is down, nothing was sent. */
  onDismissAll: (ids: string[], done: string) => boolean;
  onClose: () => void;
}) {
  const { coming, files, cleared } = sections;
  useTick(coming.length > 0);
  const idle = pulls.whyIdle();
  const stuck = coming.some((r) => r.state === "paused" || r.state === "failed" || (r.state === "queued" && !!r.nextRetryAt));
  // Background Fetch in a browser, the shell's pull service in the app; where neither exists, a transfer
  // only runs while the app is open, and that is said rather than promised otherwise.
  const bgCapable = (typeof navigator !== "undefined" && "serviceWorker" in navigator
    && "BackgroundFetchManager" in self && !hostBase()) || nativePullSupported();

  // "delete all" under one heading: exactly the rows that section drew when it was tapped. The desktop is told
  // FIRST: a row it still lists comes back as a fresh download at the next start.
  const deleteAll = async (rows: PullRecord[]) => {
    const n = `${rows.length} downloads`;
    if (!await askConfirm({ title: `Delete ${n}?`, lines: deleteAllLines(rows), confirmLabel: `delete ${rows.length}` })) return;
    track("action:pull.deleteall");
    const fromHost = rows.filter((r) => !r.local).map((r) => r.item.id);
    if (fromHost.length && !onDismissAll(fromHost, `deleted ${n}`)) return;
    for (const r of rows) void pulls.remove(r.item.id);
    if (!fromHost.length) showToast(`deleted ${n}`);
  };
  // From two rows up: one row's own delete is the same tap.
  const deleteAllButton = (rows: PullRecord[]) => rows.length > 1 && (
    <button className="link-btn danger" data-hint="pull.deleteall" onClick={() => { void deleteAll(rows); }}>
      <Trash2 size={12} /> delete all
    </button>
  );

  return (
    <div className="sheet">
      <SheetHead title={<><CloudDownload size={16} /> {TITLE.pull.replace(/ - repo$/, "")}</>} onClose={onClose} />
      <div className="sheet-scroll dl-page">
        <div className="dl-item">
          <div className="dl-line">
            <Row as="button" onClick={() => { track("action:pull.byitself"); onByItself(); }}>
              <RowTitle>What comes by itself</RowTitle>
              <span className="dl-val">{byItself}</span>
              <ChevronRight size={16} className="dl-chev" />
            </Row>
          </div>
        </div>
        {AppsLine && <AppsLine />}
        {!online && <Hint>Offline right now — queued files start when the link is back.</Hint>}

        {coming.length > 0 && (
          <>
            <div className="section section-head">
              <span>Coming now · {coming.length}</span>
              <span className="head-acts">
                {stuck && (
                  <button className="link-btn" onClick={() => { pulls.resumeAll(); track("action:pull.resumeall"); }}>
                    <RotateCw size={12} /> resume all
                  </button>
                )}
                {deleteAllButton(coming)}
              </span>
            </div>
            {!bgCapable && coming.some((r) => r.state === "downloading") && (
              <Hint>This browser downloads only while the app is open.</Hint>
            )}
            {idle && <Hint tone="warn">{idle}</Hint>}
            {coming.map((r) => <ComingRow key={r.item.id} rec={r} ctx={ctx} />)}
          </>
        )}

        {files.length > 0 && (
          <>
            <div className="section section-head">
              <span>Files on this phone · {files.length}</span>
              <span className="head-acts">{deleteAllButton(files)}</span>
            </div>
            {files.map((r) => <FileRow key={r.item.id} rec={r} ctx={ctx} />)}
          </>
        )}

        {cleared.length > 0 && (
          <details className="dl-fold">
            <summary>Cleared from this phone · {cleared.length}</summary>
            <div className="dl-fold-acts">{deleteAllButton(cleared)}</div>
            {cleared.map((r) => <FileRow key={r.item.id} rec={r} ctx={ctx} />)}
          </details>
        )}

        {coming.length + files.length + cleared.length === 0 && (
          <Empty>No downloads yet. A file you download on this phone shows here.</Empty>
        )}
      </div>
    </div>
  );
}
