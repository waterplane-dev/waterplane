/**
 * Files into the session from a DESKTOP: Cmd/Ctrl+V of a screenshot or a copied
 * file, and a drag from the file manager onto the compose box. Both take the
 * paperclip's route (`files.attachFiles` — pictures through the annotator, the
 * rest uploaded with their paths in the box); where a paste applies is
 * `pasteRoute`'s (features/images).
 *
 * Mounted by the box itself, so it lives exactly as long as that box is drawn:
 * the compose bar's (files go to its session) and the start page's (no repo is
 * known yet, so files are HELD there, `filesForStart`). With both on screen the
 * paste goes to the one it was pasted into, else the session (`pasteBox`). A file dropped NEXT TO the box is swallowed rather than left to
 * the browser, whose default is to navigate the tab to the file — the whole
 * app gone for a missed drop target.
 */
import { useEffect, useState, type DragEvent } from "react";
import { alreadyMarking, annotatorBusy, appendToBatch, filesForStart, pasteBox, pasteRoute } from "../../features/images";
import { isAnnotatable } from "../../media";
import { pastedFiles } from "./pasteImages";
import { core } from "../../sdk";

/** The files a paste or a drop carries — a copied screenshot arrives as a
 *  `file` item (`image/png`), a file copied or dragged from Finder likewise. */
function filesOf(dt: DataTransfer | null): File[] {
  if (!dt) return [];
  const out: File[] = [];
  for (const it of Array.from(dt.items ?? [])) {
    if (it.kind !== "file") continue;
    const f = it.getAsFile();
    if (f) out.push(f);
  }
  return out.length ? out : Array.from(dt.files ?? []);
}

const carriesFiles = (dt: DataTransfer | null) => !!dt && Array.from(dt.types ?? []).includes("Files");

export type FileBox = "session" | "start";
/** The boxes on screen now, by who mounted this hook. */
const mounted: FileBox[] = [];

/** Route `files` into the box they were given to, or say why not. Also a
 *  "pick a window" (`windowShot.ts`): a picked window IS a paste. */
export function attach(files: File[], how: "paste" | "drop" | "window", to: FileBox = "session"): void {
  const c = core();
  const repoId = c.world.activeRepo?.id;
  if (!repoId && to === "session") { c.say.toast("No repo for this session — files have nowhere to go"); return; }
  if (annotatorBusy()) {
    // Asked every time: the person may have meant this picture INSTEAD, and
    // the one on the annotator is the last copy of its marks — so it is never
    // replaced, and nothing is added without a yes.
    // …unless it is the picture already there: a repeat paste is said, not asked.
    void alreadyMarking(files).then((dup) => {
      if (dup) { c.say.track(`action:attach.${how}.repeat`); c.say.toast("That picture is already open for marking — not added twice"); return; }
      askAppend(files, how);
    });
    return;
  }
  c.say.track(`action:attach.${how}`);
  if (to === "start") filesForStart(files);
  else if (repoId) c.files.attachFiles(files, repoId);
}

function askAppend(files: File[], how: "paste" | "drop" | "window"): void {
  const c = core();
  const n = files.filter(isAnnotatable).length;
  const what = n === files.length ? (n === 1 ? "this picture" : `these ${n} pictures`) : files.length === 1 ? "this file" : `these ${files.length} files`;
  void c.say.confirm({
    title: `Append ${what}?`,
    lines: [n ? "Pictures are marked next, after the one on screen — its marks stay." : "Uploaded into the inbox, its path added to the message."],
    confirmLabel: "Append", cancelLabel: "Leave it", tone: "info",
  }).then((yes) => { if (yes) { c.say.track(`action:attach.${how}.append`); appendToBatch(files); } });
}

export function useFileDrop(to: FileBox = "session"): {
  dragOver: boolean;
  dropProps: { onDragOver(e: DragEvent): void; onDragLeave(e: DragEvent): void; onDrop(e: DragEvent): void };
} {
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    mounted.push(to);
    const onPaste = (e: ClipboardEvent) => {
      const files = pastedFiles(filesOf(e.clipboardData), e.clipboardData?.getData("text/plain") ?? "", isAnnotatable);
      const t = e.target as HTMLElement | null;
      const c = core();
      const inStart = !!t?.closest?.(".start-box"), inCompose = !!t?.closest?.(".compose, .ann-prompt");
      if (pasteBox({ inStart, inCompose, session: mounted.includes("session") }) !== to) return;
      const route = pasteRoute({
        files: files.length,
        editable: !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)),
        inCompose: inCompose || inStart,
        sheet: c.nav.overlay != null,
        annotating: annotatorBusy(),
        repoId: to === "start" ? "start" : c.world.activeRepo?.id ?? null,
        handled: e.defaultPrevented,
      });
      if (route === "ignore") return;
      e.preventDefault();
      attach(files, "paste", to);
    };
    // Outside the box: refuse the drop (cursor says so) and never navigate.
    const swallow = (e: globalThis.DragEvent) => { if (carriesFiles(e.dataTransfer)) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "none"; } };
    document.addEventListener("paste", onPaste);
    document.addEventListener("dragover", swallow);
    document.addEventListener("drop", swallow);
    return () => {
      mounted.splice(mounted.indexOf(to), 1);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("dragover", swallow);
      document.removeEventListener("drop", swallow);
    };
  }, [to]);

  return {
    dragOver,
    dropProps: {
      onDragOver(e) {
        if (!carriesFiles(e.dataTransfer)) return;
        e.preventDefault(); e.stopPropagation();
        e.dataTransfer.dropEffect = "copy";
        setDragOver(true);
      },
      onDragLeave(e) {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
      },
      onDrop(e) {
        if (!carriesFiles(e.dataTransfer)) return;
        e.preventDefault(); e.stopPropagation();
        setDragOver(false);
        const files = filesOf(e.dataTransfer);
        if (files.length) attach(files, "drop", to);
      },
    },
  };
}
