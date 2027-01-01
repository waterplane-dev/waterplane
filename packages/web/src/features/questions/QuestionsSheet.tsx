import { CloudOff, HelpCircle, MessageCircleQuestion, Terminal as TerminalIcon, X } from "lucide-react";
import type { SessionInfo } from "@waterplane/shared";
import { promptFingerprint } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox";
import { track } from "../../usage";
import { ago } from "../../format";
import { PromptAnswer } from "../../PromptAnswer";
import { CliSuggestion } from "../../CliSuggestion";
import { SheetHead } from "../../Sheet";
import { SessionName } from "../../SessionName";
import { Empty } from "../../Empty";
import { Button, Hint, FilterBar } from "../../kit";
import { waitShapes } from "../../attention";

interface Props {
  /** EXACTLY the sessions to list — the `wait` bucket of `attentionCut`, the
   *  call the launcher's "N waiting" chip counts with. This sheet never decides
   *  membership; it only sorts what it was handed into its three card shapes. */
  sessions: SessionInfo[];
  /** "2 of 5 waiting — …" when the list hides some (`cutWords`), null when it
   *  hides nothing; `onToggleAll` widens to all N or narrows back. */
  cut: { words: string | null; showingAll: boolean; total: number; onToggleAll: () => void };
  /** The send queue, so an already-answered question says so instead of
   *  inviting a second tap that would queue a duplicate keystroke. */
  outbox: OutboxEntry[];
  /** True while the socket is up. Offline is the case this sheet exists for, so
   *  it is stated rather than implied. */
  online: boolean;
  /** When the session list last came from the host — how old what you are
   *  reading is. Null when it has never arrived on this device. */
  seenAt: number | null;
  /** Queue an answer (App's `answerPrompt` — durable, fingerprinted, armed). */
  /** `submitBox` marks a checkbox box's Submit ROW — the host has to place the
   *  cursor on it before the Return (App's `answerPrompt`). */
  /** `choice` names a `nav` box's option by index — that box has no digits, so
   *  the host walks its selection there instead of typing one. */
  onAnswer: (session: SessionInfo, data: string, label: string, submitBox?: boolean, choice?: number, text?: string) => void;
  /** Open that session's terminal, for a question the parser could not read. */
  onOpen: (sessionId: string) => void;
  /**
   * "I dealt with that elsewhere" — retire a prose question without answering
   * it (App's `ackAsking`). Live-only, deliberately: it is not durable and not
   * queued, because an acknowledgement delivered when the tunnel returns speaks
   * for a screen nobody is looking at any more.
   */
  onAck: (session: SessionInfo) => void;
  /** Send the CLI's own proposal (`SessionInfo.cliSuggestion`) as that
   *  session's next prompt — the durable compose path, queued offline. */
  /** Opens the session with the proposal in its message box, unsent (R-input-022). */
  onTakeSuggestion: (session: SessionInfo, text: string) => void;
  /** Queues the proposal as the session's next prompt, as it is. */
  onSendSuggestion: (session: SessionInfo, text: string) => void;
  onClose: () => void;
}

/** Which session a card belongs to: the title, which opens it, and the desktop's
 *  name for the conversation. Three sessions of one repo asking at once are the
 *  repo's name three times without that name (`SessionName.tsx`). */
function QuestionHead({ s, onOpen }: { s: SessionInfo; onOpen: (sessionId: string) => void }) {
  return (
    <div className="q-head">
      <button className="linkish" onClick={() => { track("action:questions.open"); onOpen(s.id); }}>
        <TerminalIcon size={13} style={{ verticalAlign: "-2px" }} /> {s.title || s.cwd}
      </button>
      <SessionName s={s} />
    </div>
  );
}

/**
 * Pending questions, in one place, answerable with no link at all.
 *
 * The failure this removes: a session parks on a choice, the phone learns about
 * it during whatever seconds of connectivity the tunnel allowed, and then the
 * link is gone — and with it every route to the answer. The question itself
 * survived (it rides on `SessionInfo`, which App snapshots to localStorage on
 * every update), but reaching it meant opening that session's TERMINAL, and
 * getting to the right session out of eleven means knowing which one is
 * waiting, which is the thing the launcher only shows while it is live.
 *
 * So: one list, seeded from the same snapshot the launcher is, showing every
 * session that wants an answer and drawing the same card the reader does
 * (`PromptAnswer.tsx`). Tapping one queues it (App's `answerPrompt`), and the queue
 * delivers it the moment the tunnel is back — with the host refusing anything
 * whose question has since changed, which is what makes a keystroke minted
 * twenty minutes ago safe to send at all.
 *
 * Deliberately NOT a place that fetches anything: everything rendered here is
 * already on the device, so the sheet paints identically online and off. The
 * only difference offline is the age of what it is showing, which is said out
 * loud rather than left to be inferred from stale-looking text.
 */
export function QuestionsSheet({ sessions, cut, outbox, online, seenAt, onAnswer, onOpen, onAck, onTakeSuggestion, onSendSuggestion, onClose }: Props) {
  // A PARTITION of what was handed in, never a filter: every session lands in
  // exactly one group, so the cards drawn are the sessions the chip counted.
  // Parsed questions first (they are answerable here), then the dialogs
  // `prompt.ts` could not read into options — those can only be pointed at.
  // …and the ones that asked in PROSE and then went quiet. No box, so nothing
  // to tap — but it is the same sentence this sheet exists for ("something is
  // waiting on you"), and the row that carried it was badged `done`.
  const { asked, unreadable, inProse } = waitShapes(sessions);
  const total = sessions.length;

  /** The answers already queued for THIS exact question — matched on the
   *  fingerprint, not the session: one left over from a box that has since been
   *  replaced is not this one's, and saying it was would be a lie about what is
   *  on its way. A list rather than a lookup because a checkbox box collects
   *  several (toggle, toggle, Submit). `failed` entries are excluded; those are
   *  in the recovery bar. */
  const queuedFor = (s: SessionInfo) => {
    const fp = promptFingerprint(s.prompt!);
    return outbox.filter((e) => e.answer?.fingerprint === fp && e.status !== "failed");
  };

  return (
    <div className="sheet">
      <SheetHead title={<><MessageCircleQuestion size={16} /> Questions</>} onClose={onClose}>
        <span className="muted">{total}</span>
      </SheetHead>

      {!online && (
        <Hint>
          <CloudOff size={13} style={{ verticalAlign: "-2px" }} />{" "}
          offline — {seenAt ? <>these are the questions as of {ago(seenAt)}</> : <>nothing has been synced to this device yet</>}.
          Answer anyway: it is queued and sent the moment the link is back.
        </Hint>
      )}

      {/* What this list is NOT showing, above it (a count is a filter). */}
      {cut.words && !cut.showingAll && (
        <FilterBar section onClear={cut.onToggleAll} clearLabel="show all" clearTitle="list every waiting session, hidden and unfocused repos included">
          {cut.words}
        </FilterBar>
      )}
      {cut.showingAll && (
        <FilterBar section onClear={cut.onToggleAll} clearLabel="only these in view" clearTitle="back to the sessions the launcher's chip counted">
          all {cut.total} waiting, hidden and unfocused repos included
        </FilterBar>
      )}

      {total === 0 && (
        <Empty>
          <HelpCircle size={20} />
          <div>{cut.words ? "Nothing in view is waiting on you." : "Nothing is waiting on you."}</div>
          <div className="muted">
            {online
              ? "A session parked on a choice shows up here."
              : "A session parked on a choice shows up here — as of the last time the phone reached the host."}
          </div>
        </Empty>
      )}

      <div className="list">
        {asked.map((s) => {
          const p = s.prompt!;
          const queued = queuedFor(s);
          return (
            <div key={s.id} className="q-card">
              <QuestionHead s={s} onOpen={onOpen} />
              <div className="approve-hint">Claude is asking</div>
              {/* Every word and every button from `PromptAnswer.tsx` — the one
                  card, shared with the reader's `tr-ask`. It used to be a second
                  copy of the approve bar's markup, and the two had already
                  drifted: this one sent a DIGIT at a `nav` box (opencode's
                  unnumbered permission dialog), where a digit is a stray
                  character in the composer. */}
              <PromptAnswer
                prompt={p}
                queued={queued.map((e) => ({ label: e.answer!.label }))}
                suggestion={s.suggestion}
                onAnswer={(data, label, submitBox, choice, text) => onAnswer(s, data, label, submitBox, choice, text)}
                ev="questions"
              />
            </div>
          );
        })}

        {unreadable.map((s) => (
          <div key={s.id} className="q-card">
            <QuestionHead s={s} onOpen={onOpen} />
            {/* A dialog is up but `prompt.ts` could not parse it into options.
                There is nothing safe to offer as a one-tap answer — a guessed
                keystroke into an unknown box is exactly what the fingerprint
                guard exists to prevent — so say what is true and point at the
                only thing that can resolve it. */}
            <div className="approve-q">Could not read the choices.</div>
            <div className="approve-opts">
              <button className="approve-btn" onClick={() => { track("action:questions.open"); onOpen(s.id); }}>
                Show terminal
              </button>
            </div>
          </div>
        ))}
        {inProse.map((s) => (
          <div key={s.id} className="q-card">
            <QuestionHead s={s} onOpen={onOpen} />
            {/* The agent's own words, not a paraphrase: this is the one line of
                the turn that decides what happens next, and it is the line a
                "Turn finished" ping threw away. No one-tap answer because there
                is no keystroke that means anything here — the reply is prose,
                so the only honest control is the one that opens the composer. */}
            <div className="approve-q">{s.asking?.text ?? "the session is waiting for your reply"}</div>
            <div className="approve-hint">the turn ended on this — the CLI is idle, waiting for your reply</div>
            {/* Two ways this stops being a question, and only one of them is a
                reply. The other is the one the badge had no word for: the
                decision was taken somewhere else — the change committed at the
                desk, the choice overtaken — and there is nothing to type that
                would clear it, so the card, the launcher count and the push all
                kept standing over something already settled. *handled* types
                nothing; it names this question, so it cannot silence a
                different one that has replaced it since.

                Live-only, and said as a SENTENCE when the tunnel is down rather
                than as a dimmed twin of the button beside it: the ack is not
                durable and not queued, so offline there is genuinely no control
                here — only the reason there isn't. */}
            <div className="approve-opts">
              <button className="approve-btn primary" onClick={() => { track("action:questions.reply"); onOpen(s.id); }}>
                open and reply
              </button>
              {online
                ? <button className="approve-btn" onClick={() => { track("action:questions.ack"); onAck(s); }}>
                    handled — clear it
                  </button>
                : <span className="approve-hint">no link — “handled” needs the host, it is not kept</span>}
            </div>
            {/* What the CLI itself proposes typing next — often the answer to
                the question above ("push it"). The pen opens the session with
                the words in its box to edit; the arrow queues them as they
                are, so it works with no link. */}
            {s.cliSuggestion && (outbox.some((e) => e.sessionId === s.id && e.text === s.cliSuggestion && e.status !== "failed")
              ? <div className="approve-hint">not sent yet: “{s.cliSuggestion}” — it goes when the link is back</div>
              : <CliSuggestion text={s.cliSuggestion} onTake={(t) => onTakeSuggestion(s, t)} onSend={(t) => onSendSuggestion(s, t)} ev="questions" />)}
          </div>
        ))}
      </div>

      <div className="sheet-actions">
        <Button onClick={onClose}><X size={16} /> close</Button>
      </div>
    </div>
  );
}
