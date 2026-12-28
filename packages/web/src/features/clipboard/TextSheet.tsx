/**
 * The `text` sheet: the terminal's — or the conversation's — text, to copy,
 * quote or follow a link out of.
 */
import { TITLE } from "../../sheetNames";
import { useRef } from "react";
import { ExternalLink, Quote, RotateCw } from "lucide-react";
import { findUrlsInText } from "@waterplane/shared";
import { useCore, useStore } from "../../sdk";
import { SheetHead } from "../../Sheet";
import { TextDumpLines, type TextDumpHandle } from "./TextDumpLines";
import { quoteBlock } from "./logic";
import { dump } from "./store";
import { openLink, openTextDump } from "./actions";
import { Button, CopyButton, Row, Hint } from "../../kit";
import { CopyRefButton } from "./CopyRefButton";
import { SetNote } from "../../SettingsKit";

/** App's header-button size. */
const ICON = 16;

export function TextSheet() {
  const core = useCore();
  const { text: textDump } = useStore(dump);
  const textRef = useRef<TextDumpHandle>(null);
  const getSel = (): string => textRef.current?.pick().text ?? textDump;
  const quote = () => {
    const block = quoteBlock(getSel());
    if (!block) return;
    core.compose.insert(block);
    core.nav.close("text");
  };
  // Every link on the screen, put back together. A terminal GRID has no soft
  // wrap, so a long URL is N separate rows with nothing marking them as one
  // string — which is why hand-selecting one out of the box below never
  // worked, and why this list is not a convenience but the only way to get
  // at them (`@waterplane/shared`'s `findUrls`).
  const links = findUrlsInText(textDump);
  return (
    <div className="sheet">
      <SheetHead title={TITLE.text} onClose={() => core.nav.close("text")}>
        <Button onClick={() => void openTextDump()} title="re-pull"><RotateCw size={ICON} /></Button>
      </SheetHead>
      <Hint>Tick lines (or select text), then copy or quote. Nothing ticked or selected ⇒ acts on the entire dump.</Hint>
      {links.length > 0 && (
        <div className="form">
          <SetNote>{links.length} link{links.length > 1 ? "s" : ""} on screen — rejoined across the rows the terminal broke them into.</SetNote>
          <div className="link-list">
            {links.map((l) => (
              <Row key={l.url}>
                {/* raw: a <button> that is itself the part (RowTitle/RowSub are span/div) */}
                <button className="row-title link-row" title={l.url} onClick={() => openLink(l.url)}>
                  <ExternalLink size={ICON} /> <span className="link-url">{l.url}</span>
                </button>
                <CopyButton title="copy link" text={l.url} icon={ICON} onTap={() => core.say.track("action:link.copy")} />
              </Row>
            ))}
          </div>
        </div>
      )}
      <TextDumpLines ref={textRef} text={textDump} />
      <div className="sheet-actions">
        <CopyButton text={getSel} label="copy" refused="the clipboard refused it here — select the text and copy by hand" />
        <CopyRefButton picked={() => { const p = textRef.current?.pick(); return p && p.what !== "all" ? p.text : undefined; }} />
        <Button onClick={quote}><Quote size={16} /> quote in compose</Button>
        <div className="spacer" />
        <button className="send" onClick={() => core.nav.close("text")}>done</button>
      </div>
    </div>
  );
}
