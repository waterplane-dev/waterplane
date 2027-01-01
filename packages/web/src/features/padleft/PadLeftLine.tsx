/** The launcher's standing line while notes of the pad are still on this phone. It goes by itself with the last of them. */
import { ChevronRight, NotebookPen } from "lucide-react";
import { useStore } from "../../sdk";
import { Row, RowSub, RowTitle } from "../../kit";
import { openPadLeft } from "./actions";
import { leftWords } from "./logic";
import { padLeft } from "./store";

export function PadLeftLine() {
  const left = useStore(padLeft);
  if (!left.notes.length && left.unread === null) return null;
  const { title, sub } = leftWords(left);
  return (
    <Row as="button" title="read them and copy them" onClick={openPadLeft}>
      <NotebookPen size={16} />
      <span className="padleft-line"><RowTitle>{title}</RowTitle>{sub && <RowSub>{sub}</RowSub>}</span>
      <ChevronRight size={16} />
    </Row>
  );
}
