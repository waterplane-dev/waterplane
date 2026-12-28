/**
 * The part of the settings that says who writes the summaries: the model the desktop asks by itself, or one that runs
 * on the desktop. The second has a list, asked for when it is picked; one tap on a model there saves it. Nothing
 * else on this screen asks a model server.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useStore } from "@waterplane/sdk";
import { Button, Hint, RadioRows, type OfflineGate } from "@waterplane/kit";
import type { VoiceStatus } from "../../shared/wire.mts";
import { chooseModel, editAddress, lookForModels, lookThere, pickWriter, toWriter, toggleAddress, writerPick } from "./state.ts";
import { addressShown, canChooseWriter, desktopChoice, emptyLine, listView, localChoice, measuredLine, modelRows, pickedWriter, sessionChoice, untilLine, type Choice } from "./writerLogic.ts";

const option = <K extends string>(key: K, c: Choice) => ({ key, label: c.label, note: c.warn ? <span className="ra-warn">{c.note}</span> : c.note });

function Address({ s, gate }: { s: VoiceStatus; gate: OfflineGate }) {
  const p = useStore(writerPick);
  return (
    <form className="ra-form" onSubmit={(e) => { e.preventDefault(); gate.guard("look for models there", lookThere)(); }}>
      <label>address on this desktop
        <input value={addressShown(s, p)} onChange={(e) => editAddress(e.target.value)} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      </label>
      {p.address.why && <Hint tone="warn">{p.address.why}</Hint>}
      <Button type="submit">{p.address.asking ? <><Loader2 size={16} className="spin" /> looking…</> : "look there"}</Button>
    </form>
  );
}

function Models({ s, gate }: { s: VoiceStatus; gate: OfflineGate }) {
  const p = useStore(writerPick), [all, setAll] = useState(false), online = gate.online;
  // Again when the link is back, and when the chosen server is another one: a second phone may have chosen it.
  useEffect(() => { if (online) void lookForModels(); }, [online, s.local?.url]);
  const view = listView(p, online), until = untilLine(s, p), { rows, more, chosen } = modelRows(s, p, all);
  return (
    <>
      {until && <Hint tone={until.warn ? "warn" : undefined}>{until.text}</Hint>}
      {view === "asking" && <Hint role="status"><Loader2 size={14} className="spin" /> Asking which models are on this desktop…</Hint>}
      {view === "offline" && <Hint>The models are listed when the desktop is back.</Hint>}
      {view === "failed" && <Hint tone="warn">{p.why}</Hint>}
      {view === "empty" && p.list && <Hint>{emptyLine(p.list.url)}</Hint>}
      <div className="ra-pad ra-keys">
        {(view === "failed" || view === "empty") && <Button title="ask that server for its models again" onClick={gate.guard("look for models", lookForModels)}>look again</Button>}
        <Button title="look for models at another address on this desktop" aria-expanded={p.address.open} onClick={toggleAddress}>another address</Button>
      </div>
      {p.address.open && <Address s={s} gate={gate} />}
      {p.refused && <Hint tone="warn">{p.refused}</Hint>}
      {rows.length > 0 && p.address.why && p.list && <Hint>Models at {p.list.url}</Hint>}
      {rows.length > 0 && (
        <div className="ra-engines ra-models">
          <RadioRows label="The model on this desktop" value={chosen} onChange={gate.guard("choose this model", chooseModel)} options={rows.map((m) => ({ key: m.id, label: m.id, note: m.note }))} />
        </div>
      )}
      {more > 0 && <div className="ra-pad"><Button onClick={() => setAll(true)}>show {more} more {more === 1 ? "model" : "models"}</Button></div>}
    </>
  );
}

export function Writer({ s, gate }: { s: VoiceStatus; gate: OfflineGate }) {
  const p = useStore(writerPick), top = useRef<HTMLDivElement>(null);
  // Once, for the button that leads here: this part is below the voices.
  useLayoutEffect(() => { if (toWriter.get()) { toWriter.set(false); top.current?.scrollIntoView({ block: "start" }); } }, []);
  if (!canChooseWriter(s)) return null;
  const picked = pickedWriter(s, p);
  return (
    <>
      <div className="section" ref={top}>Who writes the summaries</div>
      <div className="ra-engines">
        <RadioRows label="Who writes the summaries" value={picked} onChange={gate.guard("change who writes the summaries", pickWriter)}
          options={[option("session", sessionChoice(s.desktopWriter)), option("desktop", desktopChoice(s.desktopWriter)), option("local", localChoice(s))]} />
      </div>
      <Hint>{measuredLine()}</Hint>
      {picked === "local" ? <Models s={s} gate={gate} /> : p.refused && <Hint tone="warn">{p.refused}</Hint>}
    </>
  );
}
