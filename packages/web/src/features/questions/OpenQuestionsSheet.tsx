/**
 * The `questions` overlay: `QuestionsSheet.tsx` wired to the core — the prop
 * list `App.tsx`'s `overlayViews.questions` used to spell out.
 *
 * Its rows are `attentionCut`'s `wait` bucket over every session and the
 * launcher's visibility rule — the call the "N waiting" chip counts with — so
 * the chip's number and these cards are one array. "show all" widens to every
 * waiting session and the sheet says so ("n of N").
 */
import { useMemo, useState } from "react";
import { useCore, useQueueEntries } from "../../sdk";
import { QuestionsSheet } from "./QuestionsSheet";
import { SNAP_AT_KEY, loadSnap } from "../../localState";
import { attentionCut, cutWords } from "../../attention";
import { ackAsking } from "./actions";

export function OpenQuestionsSheet() {
  const c = useCore();
  const entries = useQueueEntries();
  // One copy per store change, not per render: the store's list is readonly
  // and the sheet's prop is not, and a fresh array every render defeats the
  // sheet's own memos.
  const outbox = useMemo(() => [...entries], [entries]);
  const sessions = c.world.sessions;
  const [showAll, setShowAll] = useState(false);
  const cut = attentionCut(sessions, "wait", c.world.backends, c.world.cwdVisible);
  const words = cutWords("wait", cut);
  const showingAll = showAll && words != null;
  return (
    <QuestionsSheet
      sessions={showingAll ? cut.all : cut.shown}
      cut={{ words, showingAll, total: cut.all.length, onToggleAll: () => setShowAll((v) => !v) }}
      outbox={outbox} online={c.conn.status === "open"}
      seenAt={loadSnap<number | null>(SNAP_AT_KEY, null)}
      // The same durable path the reader's card uses — there is deliberately
      // no second way to answer a question, so the fingerprint guard and the
      // lane rules can't drift between the two entry points.
      onAnswer={c.queue.answerPrompt}
      onOpen={(id) => { const s = sessions.find((x) => x.id === id); if (s) c.nav.attach(s); else c.nav.close("questions"); }}
      onAck={ackAsking}
      // Into the opened session's draft (`seedDraft`, an append), never sent:
      // the person edits it in the box and sends it there (R-input-022).
      onTakeSuggestion={(s, t) => { const live = sessions.find((x) => x.id === s.id); if (!live) { c.nav.close("questions"); return; } c.nav.attach(live); c.compose.seedDraft(live.id, t, { ownLine: true }); }}
      onSendSuggestion={(s, t) => c.queue.submitInput(s.id, s.cwd, t, "prompt")}
      onClose={() => c.nav.close("questions")}
    />
  );
}
