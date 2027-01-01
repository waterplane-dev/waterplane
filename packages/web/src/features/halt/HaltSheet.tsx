/**
 * What a halt would end, before it ends it (`halt.preview`), and the one tap
 * that does it. The tap is in the fixed footer and waits for nothing: without
 * the list the sheet says so and the button is the same.
 */
import { useEffect, useState } from "react";
import { OctagonX } from "lucide-react";
import type { HaltPreview } from "@waterplane/shared";
import { core, useStore } from "../../sdk";
import { Sheet } from "../../Sheet";
import { Button, Hint, Row, RowSub, RowTitle } from "../../kit";
import { baseName, repoAccentStyle } from "../../format";
import { shownRepo } from "../../sessionTabs";
import { haltNow, liftHalt } from "./actions";
import { TITLE } from "../../sheetNames";
import { HALT_CONFIRM_LINES, HALT_LATCH_LINE, PREVIEW_MISSING_WORDS, PREVIEW_WAIT_MS, previewHeadWords, staysWords, stateWords, uncommittedWords, underWords } from "./logic";
import { previewStore, useHalt } from "./store";

function PreviewList({ list }: { list: HaltPreview }) {
  return (
    <>
      <Hint>{previewHeadWords(list)}</Hint>
      {list.unread && <Hint tone="warn">tmux did not answer: sessions running in the background may be missing from this list. They are still stopped.</Hint>}
      <div>
        {list.sessions.map((s) => {
          const repo = baseName(s.cwd);
          return (
            <Row key={s.id} kind="wrap" style={repoAccentStyle(repo)}>
              <Row kind="grow">
                <RowTitle>{s.tabTitle ?? s.title}</RowTitle>
                <RowSub>{shownRepo(repo)} · {stateWords(s)}</RowSub>
                <RowSub>{uncommittedWords(s)}</RowSub>
                {underWords(s).map((line) => <RowSub key={line} className="dim">{line}</RowSub>)}
              </Row>
            </Row>
          );
        })}
      </div>
      <Hint>Keeps running:</Hint>
      {staysWords(list).map((line) => <Hint key={line}>{line}</Hint>)}
    </>
  );
}

export function HaltSheet() {
  const halted = useHalt().on;
  const { list, unsent } = useStore(previewStore);
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLate(true), PREVIEW_WAIT_MS);
    return () => clearTimeout(t);
  }, []);
  const missing = unsent || late;
  return (
    <Sheet title={TITLE.halt} icon={<OctagonX size={16} aria-hidden />} onClose={() => core().nav.close("halt")}
      footer={halted ? <Button type="button" onClick={liftHalt}>Lift halt</Button> : <Button variant="danger" type="button" onClick={haltNow}>Halt all AI</Button>}>
      <div className="sheet-scroll">
        {halted ? <Hint>AI is halted on this desktop. Lifting the halt lets automatic work start again; stopped sessions stay closed.</Hint>
          : list ? <PreviewList list={list} />
            : <Hint tone={missing ? "warn" : undefined}>{missing ? PREVIEW_MISSING_WORDS : "Asking the desktop what would stop…"}</Hint>}
        {/* With the list on screen, only what it does not already show: the hold. */}
        {!halted && (list ? [HALT_LATCH_LINE] : HALT_CONFIRM_LINES).map((line) => <Hint key={line}>{line}</Hint>)}
      </div>
    </Sheet>
  );
}
