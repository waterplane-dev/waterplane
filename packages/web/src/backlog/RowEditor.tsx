/**
 * A row's inline edit form: the one prompt surface (`PromptComposer`,
 * inline), label, the suggested title and its hint, kind, repo, session.
 *
 * A REGION of the backlog sheet: no hooks of its own (a child's effects run
 * before its parent's, so a hook here would reorder them), only the model.
 * Shape: docs/notes/backlog-architecture.md.
 */
import type { BacklogItem, ItemCategory, ItemValue } from "@waterplane/shared";
import { ITEM_CATEGORIES, ITEM_VALUES, MAX_ESTIMATE_CHARS, MAX_HEADLINE_CHARS } from "@waterplane/shared";
import { CalendarClock } from "lucide-react";
import { EDIT_WHEN_LABEL, EDIT_WHEN_SAVE_FIRST, EDIT_WHEN_TITLE, editFormDirty, editTargetOptions, headlineEditHint, retimeEligible } from "../backlogFilter";
import { Unavailable } from "../Unavailable";
import { track } from "../usage";
import { PromptComposer } from "../PromptComposer";
import { RepoSelect } from "../RepoPicker";
import type { BacklogModel } from "./backlogTypes";
import { Button } from "../kit/Button";
import { Hint } from "../kit/Hint";

export function RowEditor({ m, it }: { m: BacklogModel; it: BacklogItem }) {
  const {
    editCategory, editEstimate, editValue, setEditEstimate, setEditValue, editHeadline, editLabel, editRepo, editTarget, editText, p, repoLabel, saveEdit, setEditCategory,
    setEditHeadline, setEditingId, setEditLabel, setEditRepo, setEditTarget, setEditText,
  } = m;
            const running = it.status === "running";
  /* The When editor is the row's Send sheet (`onEditWhen`), offered on the
     rows a re-time could move; with unsaved typing it is a sentence instead. */
  const whenOffered = p.online && retimeEligible(it);
  const dirty = whenOffered && editFormDirty(it, {
    text: editText, label: editLabel, headline: editHeadline, category: editCategory,
    estimate: editEstimate, value: editValue, repoDir: editRepo, target: editTarget,
  });
  return (
              <div key={it.id} className={`bl-row bl-${it.status} bl-edit`}>
                <div className="form" style={{ width: "100%" }}>
                  {/* The one prompt-writing surface (`PromptComposer`), inline in a list row. */}
                  <PromptComposer inline rows={3} prompts={[editText]} onChange={(next) => setEditText(next[0] ?? "")} placeholder="Instruction…" />
                  <input className="search" value={editLabel} onChange={(e) => setEditLabel(e.target.value)} placeholder="Label (optional)" />
                  {/* **The machine's title, and the one consequence of saving
                      it.** Editing a suggestion is how a wrong one costs a tap
                      rather than an argument — but saving makes it the
                      PERSON'S, stamped `hand` by the host, and from then on no
                      assessment and no naming pass will touch it again. The
                      sentence saying so is `headlineEditHint`'s, with every
                      other sentence on this sheet: it is a claim about the
                      host's stamp, and an inline literal is a claim nothing
                      pins. */}
                  <input className="search" value={editHeadline} maxLength={MAX_HEADLINE_CHARS}
                    onChange={(e) => setEditHeadline(e.target.value)} placeholder="Suggested title (optional)" />
                  <Hint>{headlineEditHint(it.headlineBy)}</Hint>
                  {/* **Absent is an answer**, so `— none —` is a real option and
                      not a placeholder: it clears the kind and its author, and
                      the row then draws no chip at all rather than a default
                      bucket nobody chose. */}
                  <select className="search" value={editCategory} aria-label="kind"
                    onChange={(e) => setEditCategory(e.target.value as ItemCategory | "")}>
                    <option value="">— none —</option>
                    {ITEM_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <input className="search" value={editEstimate} maxLength={MAX_ESTIMATE_CHARS} onChange={(e) => setEditEstimate(e.target.value)} placeholder="Estimate: ~$ · time (optional)" />
                  <select className="search" value={editValue} aria-label="value" onChange={(e) => setEditValue(e.target.value as ItemValue | "")}>
                    <option value="">— no value —</option>
                    {ITEM_VALUES.map((v) => <option key={v} value={v}>{v} value</option>)}
                  </select>
                  {/* `keepValue`: an item whose repo has since gone must stay
                      offerable, or picking a session below silently re-aims it
                      at whatever sorts first. */}
                  {running
                    ? <Hint as="span">{repoLabel(editRepo)}</Hint>
                    : <RepoSelect repos={p.repos} value={editRepo} keepValue aria-label="repo"
                        onChange={(dir) => { setEditRepo(dir); setEditTarget(""); }} />}
                  {/* **The target the row actually carries is always one of
                      the options**, closed or not (`editTargetOptions`): a
                      picker that quietly re-displayed a dead aim as *A new
                      session* made the one edit this group's own notes tell a
                      person to make — take the aim off — a tap that changed
                      nothing and saved nothing. A single option is not a
                      question, so with no sessions and no aim there is no
                      select. */}
                  {(() => {
                    const sess = p.sessions.filter((s) => s.running && s.cwd === editRepo);
                    const opts = editTargetOptions(sess, editTarget);
                    if (opts.length < 2 || running) return null;
                    return (
                      <select className="search" value={editTarget} aria-label="session"
                        onChange={(e) => setEditTarget(e.target.value)}>
                        {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    );
                  })()}
                  <div className="annot-tools">
                    {/* Also gated here, not only on the pencil: the socket can drop
                        while the editor is open, and `backlog.update` is a bare
                        send that would then be dropped silently. */}
                    {editText.trim() && p.online && <button className="send" onClick={() => saveEdit(it)}>Save</button>}
                    <Button onClick={() => setEditingId(null)}>Cancel</Button>
                    {whenOffered && !dirty && (
                      <Button data-hint="backlog.editformwhen" title={EDIT_WHEN_TITLE}
                        onClick={() => { track("action:backlog.editformwhen"); setEditingId(null); p.verbs.onEditWhen(it.id); }}>
                        <CalendarClock size={14} /> {EDIT_WHEN_LABEL}
                      </Button>
                    )}
                  </div>
                  {dirty && <Unavailable cants={[{ label: EDIT_WHEN_LABEL, reason: EDIT_WHEN_SAVE_FIRST }]} />}
                  {!editText.trim() && <Hint>Nothing to save — type the task text.</Hint>}
                  {running && <Hint>Repo & session can't change while running.</Hint>}
                  {!p.online && <Hint>Offline — edits can't be saved until the connection is back.</Hint>}
                </div>
              </div>
  );
}
