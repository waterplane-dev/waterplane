/**
 * The start page's box: say what should be done, and the box says where it goes. Words, pictures and files are typed,
 * spoken, pasted or picked with the message box's own buttons (`ComposeTools`); the words themselves fill in
 * the repo, the session and the time (`shared/routewords.ts`), every one of them a chip a tap changes; nothing starts
 * without a tap on the button, which names what it does. Empty, it is only the box and its buttons.
 */
import { useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronsUpDown, Loader2, X } from "lucide-react";
import { repoShown } from "@waterplane/shared";
import { SnippetPicker } from "../../SnippetPicker";
import { PromptComposer } from "../../PromptComposer";
import { pickForStart } from "../../features/images";
import { useSnippetView } from "../../features/snippets";
import { Button } from "../../kit/Button";
import { Hint } from "../../kit/Hint";
import { useStore } from "../../sdk";
import { joinSnippets } from "../../snippetPicks";
import { track } from "../../usage";
import { LossLine } from "../compose/LossLine";
import { ComposeTools, keepFocus } from "../compose/ComposeTools";
import { composeKeyAction } from "../compose/composeShortcut";
import { attach } from "../compose/useFileDrop";
import { fireAcksStore } from "../queue/fireFate.ts";
import type { StartDeps } from "./types";
import { HeldThumbs } from "./HeldThumbs";
import { StartChooser } from "./StartChooser";
import { glyphOf } from "./startGlyph.ts";
import { undoStart } from "./startActions.ts";
import { pickRepos } from "./startLogic.ts";
import { setStartChoices, setStartReceipt, startChoices, starting, startReceipt, startUndoing } from "./startStore.ts";
import { UNDO_ASKED, UNDO_SILENT, receiptWords, undoSteps } from "./startUndo.ts";
import { useStartBox, type StartBoxState } from "./useStartBox";

/** Put the caret in the box, from anywhere (the logo, a shortcut, an empty list's button). */
export function focusStartBox(): void { document.querySelector<HTMLTextAreaElement>(".start-box .promptc-area")?.focus(); }

export function StartBox({ deps }: { deps: StartDeps }) {
  const s = useStartBox(deps, focusStartBox);
  const snippets = useSnippetView();
  const [snip, setSnip] = useState(false);
  const { dragOver, dropProps } = s.dropProps;
  const box = useRef<HTMLElement>(null);
  // The box is as tall as its words, up to the stylesheet's cap, on mount too: it has no grabber.
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLTextAreaElement>(".promptc-area");
    if (!el) return;
    el.style.height = "auto"; // shrink back first, else it can only ever grow
    if (el.scrollHeight) el.style.height = `${el.scrollHeight}px`; // 0: not laid out, the rows stand
  }, [s.text]);
  return (
    <section ref={box} className={`start-box${s.empty ? "" : " filled"}${dragOver ? " drop-over" : ""}`} aria-label="Start something new" {...dropProps}
      onKeyDown={(e) => {
        // Return makes a new line here: the button may just have changed what it does. Ctrl/Cmd+Return is a decision.
        if (composeKeyAction(e.nativeEvent, false) === "mod" && (e.target as HTMLElement).classList.contains("promptc-area")) { e.preventDefault(); s.go(); }
      }}>
      <LossLine />
      <PromptComposer inline rows={2} placeholder={s.at ? `What should be done in ${s.at}?` : "What should be done?"} prompts={[s.text]} onChange={(l) => s.type(l[0] ?? "")}>
        <HeldThumbs />
      </PromptComposer>
      {!s.empty && <Answers s={s} />}
      {snip && (
        <SnippetPicker list={snippets.list} starter={snippets.starter} keepFocus={keepFocus}
          emptyText="No snippets yet — tap “manage” to add one."
          onManage={() => { setSnip(false); deps.setOverlay("snippets"); }} onClose={() => setSnip(false)}
          onInsert={(picked) => {
            track("action:snippet.insert");
            s.type((s.text && !/\s$/.test(s.text) ? `${s.text}\n` : s.text) + joinSnippets(picked));
            setSnip(false); focusStartBox();
          }} />
      )}
      <ComposeTools history={s.history} clear={s.clear} voice={s.voice} snippets={{ open: snip, toggle: () => setSnip((v) => !v) }}
        onPhoto={() => pickForStart("image")} onAttach={() => pickForStart("file")} onWindow={(shot) => attach([shot], "window", "start")}
        titles={{
          photo: "Add a picture: mark it up, then it waits here until you start",
          window: "Picture of a window or screen on this computer: opens in the annotator, then waits here until you start",
          attach: "Add a file of any kind (PDF, doc, zip, audio…): it waits here until you start",
        }} />
      {!s.empty && <Go s={s} />}
      {s.empty && <Receipt deps={deps} />}
      {s.choosing && <StartChooser what={s.choosing} s={s} deps={deps} />}
    </section>
  );
}

/** The sentence, the repos it is between, and what is decided so far. */
function Answers({ s }: { s: StartBoxState }) {
  const { note, chips } = s;
  return (
    <div className="start-answers">
      {note && <Hint tone={note.tone === "warn" ? "warn" : undefined} className="start-note" role="status">{note.text}</Hint>}
      <div className="start-chips">
        {note?.repos && s.top.map((r) => (
          <button key={r.id} className="start-chip" onPointerDown={keepFocus}
            onClick={() => { track("action:start.repo"); setStartChoices(pickRepos(startChoices.get(), [r.id], s.facts)); }}>
            <span>{repoShown(r)}</span></button>
        ))}
        {note?.repos && <button className="start-chip" onClick={() => s.choose("repo")}><span>other</span><ChevronDown size={14} aria-hidden /></button>}
        {chips.map((c) => (
          <button key={c.kind} className={`start-chip${c.by === "words" ? " filled" : ""}${c.wrap ? " wrap" : ""}`} onClick={() => s.choose(c.kind)}
            title={c.by === "words" ? `${c.label}: filled in from your words. Tap to change it` : `${c.label}. Tap to change it`}>
            <span>{c.label}</span><ChevronDown size={14} aria-hidden /></button>
        ))}
      </div>
    </div>
  );
}

function Go({ s }: { s: StartBoxState }) {
  const busy = useStore(starting), Icon = glyphOf(s.plan);
  return (
    <div className="start-go send-split">
      <button className={`send${s.plan.do === "pick" || s.plan.do === "wait" ? " asks" : ""}`} onPointerDown={keepFocus} onClick={s.go}>
        {busy ? <Loader2 size={16} className="spin" aria-hidden /> : <Icon size={16} aria-hidden />}<span>{s.label}</span></button>
      <button className="send send-mode" onPointerDown={keepFocus} aria-haspopup="dialog" aria-label="more ways to start"
        title="More ways to start: when it's free, the backlog, or the full sheet" onClick={() => s.choose("ways")}><ChevronsUpDown size={14} aria-hidden /></button>
    </div>
  );
}

/** What the last start did, in the empty box's place until something is typed or it is closed. */
function Receipt({ deps }: { deps: StartDeps }) {
  const r = useStore(startReceipt), fires = useStore(fireAcksStore), asked = useStore(startUndoing);
  if (!r) return null;
  const undoing = asked.find((u) => u.sent === r.sent);
  const undo = (!undoing || undoing.silent) && r.sent && undoSteps(r.sent.rows, deps.queue.entries, fires, deps.intents);
  return (
    <div className="start-receipt" role="status">
      <Check size={16} aria-hidden />
      <span className="grow">{undoing ? (undoing.silent ? UNDO_SILENT : UNDO_ASKED) : receiptWords(r, deps.queue.entries)}</span>
      {r.open && <button className="link-btn" onClick={r.open}>open</button>}
      {undo && <button className="link-btn" onClick={() => undoStart(deps)}>Undo</button>}
      <Button className="start-x" aria-label="Close this line" title="Close this line" onClick={() => setStartReceipt(null)}><X size={14} /></Button>
    </div>
  );
}
