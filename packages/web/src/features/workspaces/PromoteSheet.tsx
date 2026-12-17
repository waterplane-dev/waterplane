/**
 * "Make it a repo" — one topic of a workspace leaves it and becomes a git repo of its own
 * (R-workspaces-005). The sheet states what will happen, in order, takes the repo's name (the topic's
 * by default); the key is the consent the host checks (`confirmgate.ts`: the GET below mints the
 * token the move must echo). It is a plain primary key, not a red confirm: the move destroys nothing,
 * and the steps listed above the key are what the person agrees to. A refusal the host knows
 * ahead (a session still open in the topic, a name taken) is said in text under the form, never a
 * greyed key. It creates no remote: the receipt says what the person does next.
 */
import { useEffect, useState } from "react";
import { GitBranchPlus, Loader2 } from "lucide-react";
import { api, isOffline } from "../../api";
import { Button, Hint, Sheet, Unavailable, useRemoteResource } from "../../kit";
import { useStore } from "../../sdk";
import { closePromote, notePromoted } from "./actions";
import { nameRefusal, promoteDone, promoteMissing, promoteSteps } from "./logic";
import { promoteAsk } from "./store";

const ICON = 16;

/** What the confirm read answered: the plan with its token, or the sentence that says why there is none. */
type Plan = { refusal: string } | { git: boolean; confirm: string };

export function PromoteSheet() {
  const ask = useStore(promoteAsk);
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // The read that draws the confirm: the plan (or the reason there is none) and the one-shot token.
  const read = async (nameAsked?: string): Promise<Plan> => {
    const r = await api.promotePlan(ask?.workspace ?? "", ask?.topic ?? "", nameAsked);
    return r.error ? { refusal: r.error } : { git: !!r.git, confirm: r.confirm ?? "" };
  };
  const plan = useRemoteResource<Plan>(`promotePlan:${ask?.workspace ?? ""}:${ask?.topic ?? ""}`, () => read(), { enabled: !!ask, cache: false });
  const typed = name ?? ask?.topic ?? "";
  const n = typed.trim();
  const missing = promoteMissing(typed);
  // The topic's own name is taken (or not a folder name): the sheet keeps the name field and re-reads the plan for what is
  // typed, so "Pick another name" can be done here. `named` is tagged with the name it answered, so a late answer never stands in for another.
  const nameFirst = !!plan.data && "refusal" in plan.data && nameRefusal(plan.data.refusal, ask?.topic ?? "");
  const [named, setNamed] = useState<{ name: string; plan: Plan } | null>(null);
  useEffect(() => {
    if (!ask || !nameFirst || n === ask.topic || promoteMissing(n)) return;
    const ac = new AbortController(); // a late answer for a name no longer typed is dropped
    const h = setTimeout(() => {
      read(n).then((pl) => !ac.signal.aborted && setNamed({ name: n, plan: pl }))
        .catch((e) => !ac.signal.aborted && setNamed({ name: n, plan: { refusal: isOffline(e) ? "No connection to check the name. Nothing was changed." : `Could not check the name: ${String((e as Error)?.message || e)}` } }));
    }, 300);
    return () => { ac.abort(); clearTimeout(h); };
  }, [ask?.workspace, ask?.topic, nameFirst, n]); // eslint-disable-line react-hooks/exhaustive-deps -- `read` closes over ask, which the two keys name
  if (!ask) return null;
  const answered = named && named.name === n ? named.plan : null;
  const typedNew = nameFirst && n !== ask.topic;
  const checking = typedNew && !missing && !answered;
  const p = typedNew ? answered ?? plan.data : plan.data;
  const go = async () => {
    if (!p || "refusal" in p) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api.promoteTopic(ask.workspace, ask.topic, typed.trim(), p.confirm);
      if (r.error) { setMsg(r.error); return; }
      notePromoted();
      const words = promoteDone(r.name ?? typed.trim(), r.path ?? "");
      setDone(r.warning ? `${words} ${r.warning}` : words);
    } catch (e) {
      setMsg(isOffline(e) ? "No connection — the move happens on the desktop, so this needs the link. Nothing was changed." : `Error: ${String((e as Error)?.message || e)}`);
    } finally { setBusy(false); }
  };
  return (
    <Sheet title={`Make ${ask.topic} a repo`} icon={<GitBranchPlus size={ICON} />} onClose={closePromote}>
      <div className="sheet-scroll">
        <div className="form">
          {done
            ? <>
                <Hint>{done}</Hint>
                <button className="send" onClick={closePromote}>Done</button>
              </>
            : plan.state === "loading" && !p
              ? <Hint><Loader2 size={13} className="spin" style={{ verticalAlign: "-2px" }} /> Checking the topic…</Hint>
              : !p
                ? <Hint tone="warn">{plan.error ? `Could not check the topic: ${String(plan.error)}` : "Could not check the topic."}</Hint>
                : "refusal" in p && !nameFirst
                  ? <Unavailable cants={[{ label: "Make it a repo", reason: p.refusal }]} />
                  : <>
                      <input className="search" autoCapitalize="none" spellCheck={false} aria-label="Repo name"
                        value={typed} maxLength={80} onChange={(e) => setName(e.target.value)} />
                      {checking
                        ? <Hint><Loader2 size={13} className="spin" style={{ verticalAlign: "-2px" }} /> Checking the name…</Hint>
                        : "refusal" in p
                        ? <Unavailable cants={[{ label: "Make it a repo", reason: missing || p.refusal }]} />
                        : <>
                            <Hint><ol className="web-pair-steps">{promoteSteps(ask.topic, typed, p.git).map((line) => <li key={line}>{line}</li>)}</ol></Hint>
                            {busy
                              ? <Hint><Loader2 size={13} className="spin" style={{ verticalAlign: "-2px" }} /> Moving…</Hint>
                              : missing
                                ? <Unavailable cants={[{ label: "Make it a repo", reason: missing }]} />
                                : <Button variant="primary" onClick={go}>Make it a repo</Button>}
                          </>}
                      {msg && <Hint tone="warn">{msg}</Hint>}
                    </>}
        </div>
      </div>
    </Sheet>
  );
}
