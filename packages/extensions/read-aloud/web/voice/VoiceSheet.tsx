/**
 * The voice screen: setting the voice up, choosing one, reading with a speech server instead, who writes the summaries
 * (`WriterSection.tsx`), and taking the voice off the desktop again. Reached from Settings, and by a tap on listen while there is no voice yet.
 *
 * What it shows is the desktop's last status; what a tap leads to is `voiceLogic.ts`'s, and `state.ts` does it.
 * Offline it stays readable and says why a tap changes nothing.
 */
import { useEffect, useState } from "react";
import { CircleHelp, Download, Headphones, Loader2, Square, Trash2, Volume2 } from "lucide-react";
import { useConnStatus, useStore } from "@waterplane/sdk";
import { Button, ConfirmButton, Empty, Hint, RadioRows, Sheet, useOfflineGate, type OfflineGate } from "@waterplane/kit";
import type { PocketVoice } from "../../shared/voices.mts";
import type { ServerVoice, VoiceStatus } from "../../shared/wire.mts";
import { listenToHeld } from "../player.ts";
import { openHelp } from "../state.ts";
import { choose, closeVoice, editServer, hear, heldAsk, justSetUp, pickEngine, refreshVoice, removeVoice, saveServer, serverForm, setUp, voiceAsk, voiceProblem, voiceStatus } from "./state.ts";
import { ENGINE_SPEED, SERVER, creditLine, hearButton, isWaiting, leadOf, mb, progressLine, progressOf, readyLine, serverUnsaved, setupButton, setupLine, shownVoices, stillLine, viewOf, type Lead, type Progress } from "./voiceLogic.ts";
import { Writer } from "./WriterSection.tsx";
import "./voice.css";

/** What a voice that is asked for has to say about itself: why it failed. */
function Failed({ who }: { who: string }) {
  const a = useStore(voiceAsk);
  return a?.who === who && a.why ? <Hint tone="warn">{a.why}</Hint> : null;
}

function HearIt({ who, name, s, gate, primary }: { who: string; name?: string; s: VoiceStatus; gate: OfflineGate; primary?: boolean }) {
  const b = hearButton(who, s, useStore(voiceAsk));
  return (
    <Button variant={primary ? "primary" : undefined} aria-label={name ? `${b.text}, ${name}` : undefined} onClick={gate.guard("play it", () => hear(who))}>
      {b.kind === "wait" ? <Loader2 size={16} className="spin" /> : b.kind === "stop" ? <Square size={16} /> : <Volume2 size={16} />} {b.text}
    </Button>
  );
}

function Bar({ p }: { p: Progress }) {
  return (
    <div className="ra-progress" role="status">
      <span>{progressLine(p)}</span>
      {/* The browser's own bar: the kit has none, and core draws its downloads with this one too. */}
      {p.total > 0 && <progress max={p.total} value={p.done} aria-label={p.label} />}
    </div>
  );
}

function SetUpCard({ s, gate }: { s: VoiceStatus; gate: OfflineGate }) {
  const p = progressOf(s.setup), line = setupLine(s);
  if (p) return <div className="ra-card"><Bar p={p} /></div>;
  return (
    <div className="ra-card">
      <p className={line.warn ? "ra-say warn" : "ra-say"}>{line.text}</p>
      <Button variant="primary" onClick={gate.guard("set up the voice", setUp)}><Download size={16} /> {setupButton(s)}</Button>
    </div>
  );
}

/** There is a voice now: how to use it, or the answer that led here. Nothing starts by itself. */
function ReadyCard({ lead, gate }: { lead: Lead; gate: OfflineGate }) {
  if (lead !== "listen" && lead !== "hear") return null;
  return (
    <div className="ra-card">
      <p className="ra-say">{readyLine(lead === "listen")}</p>
      {lead === "listen" && <Button variant="primary" onClick={gate.guard("read that answer", listenToHeld)}><Headphones size={16} /> listen to that answer</Button>}
    </div>
  );
}

function VoiceLine({ v, s, gate, lead }: { v: PocketVoice; s: VoiceStatus; gate: OfflineGate; lead: boolean }) {
  return (
    <div>
      <div className="ra-voice-row">
        {/* One option per row: the kit's group holds no second button beside an option, and "hear it" is one. */}
        <RadioRows label={`Read with ${v.name}`} value={s.voice} options={[{ key: v.id, label: v.name }]} onChange={gate.guard("change the voice", choose)} />
        <HearIt who={v.id} name={v.name} s={s} gate={gate} primary={lead} />
      </div>
      <Failed who={v.id} />
    </div>
  );
}

function Voices({ s, gate, lead }: { s: VoiceStatus; gate: OfflineGate; lead: Lead }) {
  const a = useStore(voiceAsk);
  const [all, setAll] = useState(false);
  const rows = shownVoices(s, a, all), more = shownVoices(s, a, true).length - rows.length;
  const p = isWaiting(a) ? null : progressOf(s.setup);
  return (
    <>
      <div className="section">Voices</div>
      {p && <div className="ra-pad"><Bar p={p} /></div>}
      {rows.map((v) => <VoiceLine key={v.id} v={v} s={s} gate={gate} lead={lead === "hear" && v.id === s.voice} />)}
      {more > 0 && <div className="ra-pad"><Button onClick={() => setAll(true)}>show {more} more voices</Button></div>}
    </>
  );
}

const FIELDS: readonly { key: keyof ServerVoice; label: string; mode?: "url" }[] = [
  { key: "url", label: "address", mode: "url" }, { key: "model", label: "model" }, { key: "voice", label: "voice" },
];

function ServerFields({ s, gate, lead }: { s: VoiceStatus; gate: OfflineGate; lead: boolean }) {
  const f = useStore(serverForm), value = f.draft ?? s.server, still = stillLine(s, f);
  return (
    <form className="ra-form" onSubmit={(e) => { e.preventDefault(); if (serverUnsaved(s, f)) gate.guard("save the speech server", saveServer)(); }}>
      {still && <p className="ra-say">{still}</p>}
      {FIELDS.map(({ key, label, mode }) => (
        <label key={key}>{label}
          <input value={value[key]} onChange={(e) => editServer({ [key]: e.target.value })} inputMode={mode} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        </label>
      ))}
      {f.why && <Hint tone="warn">{f.why}</Hint>}
      {serverUnsaved(s, f)
        ? <Button type="submit" variant={lead ? "primary" : undefined}>{s.engine === "server" ? "save" : "use this server"}</Button>
        : <HearIt who={SERVER} s={s} gate={gate} />}
      <Failed who={SERVER} />
    </form>
  );
}

function Engine({ s, gate, lead }: { s: VoiceStatus; gate: OfflineGate; lead: boolean }) {
  const f = useStore(serverForm);
  const picked = s.engine === "server" || f.open ? "server" : "pocket";
  return (
    <>
      <div className="section">Voice engine</div>
      <div className="ra-engines">
        <RadioRows label="Voice engine" value={picked} onChange={gate.guard("change the voice engine", pickEngine)} options={[
          // The reason stands at the top while Pocket is the engine; here it stands when it is not.
          { key: "pocket", label: "Pocket TTS", note: s.engine === "server" ? s.pocketRefusal : null },
          { key: "server", label: "A speech server on this desktop", note: "One that is already running, such as Kokoro." },
        ]} />
      </div>
      {!s.pocketRefusal && <Hint>{ENGINE_SPEED}</Hint>}
      {picked === "server" && <ServerFields s={s} gate={gate} lead={lead} />}
    </>
  );
}

function Foot({ s, gate }: { s: VoiceStatus; gate: OfflineGate }) {
  const credit = s.engine === "pocket" && !s.pocketRefusal, kept = s.diskBytes > 0 && s.setup.state !== "running";
  if (!credit && !kept) return null;
  return (
    <div className="ra-foot">
      {credit && <Hint>{creditLine(s.voice)}</Hint>}
      {kept && (
        <ConfirmButton confirm="remove the voice?" onConfirm={gate.guard("remove the voice", removeVoice)}>
          <Trash2 size={16} /> remove the voice · {mb(s.diskBytes)}
        </ConfirmButton>
      )}
    </div>
  );
}

export function VoiceSheet() {
  const s = useStore(voiceStatus), problem = useStore(voiceProblem), ready = useStore(justSetUp), held = useStore(heldAsk) !== null;
  const online = useConnStatus() === "open";
  const gate = useOfflineGate();
  useEffect(() => { if (online) void refreshVoice(); }, [online]);
  const view = s && viewOf(s), lead = s && leadOf(s, ready, held);
  return (
    <Sheet title="Read aloud" icon={<Headphones size={16} />} onClose={closeVoice}
      actions={<Button title="how read aloud works" onClick={() => openHelp(true)}><CircleHelp size={18} /></Button>}>
      {/* Outside the scroll: a tap on the last row while offline is answered here. */}
      {s && !online && <div className="ra-pad">{gate.note}</div>}
      <div className="sheet-scroll ra-body">
        {!s && <Empty res={{ state: !online ? "offline" : problem ? "error" : "loading", error: problem }} thing="the voice settings" />}
        {s && online && problem && <Hint tone="warn">The desktop did not answer: {problem}</Hint>}
        {lead && <ReadyCard lead={lead} gate={gate} />}
        {s && view === "refused" && <p className="ra-card ra-say">{s.pocketRefusal}</p>}
        {s && view === "setup" && <SetUpCard s={s} gate={gate} />}
        {s && lead && view === "voices" && <Voices s={s} gate={gate} lead={lead} />}
        {s && <Engine s={s} gate={gate} lead={lead === "server"} />}
        {s && <Writer s={s} gate={gate} />}
        {s && <Foot s={s} gate={gate} />}
      </div>
    </Sheet>
  );
}
