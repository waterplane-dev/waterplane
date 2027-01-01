/** Downloads' second page: one switch for the phone, one per repo, everything finer under a fold. */
import { useEffect, useState, type ReactNode } from "react";
import { Trash2 } from "lucide-react";
import type { AutoPullConfig, RepoTarget } from "@waterplane/shared";
import { isNativeShell } from "../../hostUrl";
import { SheetHead } from "../../Sheet";
import { TITLE } from "../../sheetNames";
import { SetChoice, SetSwitch } from "../../SettingsKit";
import { Button, Row, RowTitle, RowSub } from "../../kit";
import { track } from "../../usage";
import { reposOn, ruleRepoName } from "./sectionsLogic";

/** Size caps offered. 0 = no cap. Said in the round numbers they are, not in `fmtSize`'s thousands ("67.1 MB"). */
const CAPS = [[16, "16 MB"], [64, "64 MB"], [256, "256 MB"], [1024, "1 GB"], [0, "no cap"]] as const;

/** Starting points, because nobody wants to type `*.apk` on a phone keyboard. */
const PRESETS: { label: string; patterns: string[] }[] = [
  { label: "builds", patterns: ["*.apk", "*.aab", "*.ipa", "*.iq", "*.prg"] },
  { label: "archives", patterns: ["*.zip", "*.tgz", "*.tar", "*.gz"] },
  { label: "reports", patterns: ["*.md", "*.pdf", "*.csv"] },
  { label: "images", patterns: ["*.png", "*.jpg", "*.jpeg", "*.webp"] },
];

export function ByItselfPage({ auto, onAuto, repos, configs, rulesFor, online, onLoad, onSave, onBack, children }: {
  auto: boolean;
  onAuto: (on: boolean) => void;
  /** The repos with a switch (`ruleRepos`). */
  repos: RepoTarget[];
  configs: ReadonlyMap<string, AutoPullConfig>;
  /** The repo this page was opened for: its fold starts open. */
  rulesFor?: string;
  online: boolean;
  onLoad: (repoDir: string) => void;
  onSave: (repoDir: string, config: AutoPullConfig) => void;
  onBack: () => void;
  /** The "More for this phone" fold's rows. */
  children: ReactNode;
}) {
  const on = reposOn(repos, configs);
  return (
    <div className="sheet">
      <SheetHead title={TITLE.pullRules} onClose={onBack} />
      <div className="sheet-scroll dl-page dl-rules">
        <SetSwitch
          label="New files and apps come to this phone" on={auto} onChange={() => { onAuto(!auto); track("action:pull.auto"); }}
          note={<>{auto ? "Your apps that update by themselves, and files from the repos below" : "Nothing is fetched until you tap it"}
            {!isNativeShell() && ". This is this browser's own switch."}</>}
        />
        <details className="dl-fold">
          <summary>More for this phone</summary>
          {children}
        </details>
        {auto && (
          <>
            <div className="section">Files from{on === null ? "" : ` · ${on} of ${repos.length} repo${repos.length === 1 ? "" : "s"}`}</div>
            {repos.map((r) => {
              const cfg = configs.get(r.worktreePath);
              // A rule that was not read is never written: its patterns are typed words.
              if (!cfg) return <UnreadRule key={r.worktreePath} name={ruleRepoName(r)} online={online} onLoad={() => onLoad(r.worktreePath)} />;
              return (
                <RepoRule key={r.worktreePath} name={ruleRepoName(r)} cfg={cfg} open={r.worktreePath === rulesFor}
                  onSave={(fields) => onSave(r.worktreePath, { ...cfg, ...fields })} />
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

/** How long "reading…" may stand before it says that nothing came. */
const ANSWER_MS = 6_000;

function UnreadRule({ name, online, onLoad }: { name: string; online: boolean; onLoad: () => void }) {
  const [asked, setAsked] = useState(1);
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    const t = setTimeout(() => setLate(true), ANSWER_MS);
    return () => clearTimeout(t);
  }, [asked, online]);
  return (
    <div className="dl-item">
      <div className="dl-line">
        <Row as="button" title="ask the desktop for this repo's rule again" onClick={() => { setAsked((n) => n + 1); onLoad(); }}>
          <RowTitle>{name}</RowTitle>
          <RowSub>{!online ? "the desktop is not connected" : late ? "The desktop did not answer. Tap to ask again." : "reading…"}</RowSub>
        </Row>
      </div>
    </div>
  );
}

function RepoRule({ name, cfg, open, onSave }: {
  name: string; cfg: AutoPullConfig; open: boolean; onSave: (fields: Partial<AutoPullConfig>) => void;
}) {
  const [shown, setShown] = useState(open);
  const [pattern, setPattern] = useState("");
  const add = (more: string[]) => onSave({ match: Array.from(new Set([...cfg.match, ...more])) });
  const addTyped = () => {
    const p = pattern.trim();
    if (!p) return;
    add([p]);
    setPattern("");
  };
  return (
    <div className="dl-repo">
      <SetSwitch label={name} on={cfg.enabled} onChange={() => { onSave({ enabled: !cfg.enabled }); track("action:pull.enable"); }} />
      <details className="dl-fold dl-more" open={shown} onToggle={(e) => setShown(e.currentTarget.open)}>
        <summary>more</summary>
        {shown && (
          <>
            <SetChoice label="look in" value={cfg.scope}
              options={[{ value: "outbox", label: "From Claude only" }, { value: "repo", label: "whole repo" }]}
              onChange={(scope) => onSave({ scope })} />
            <SetSwitch label="newest only" on={cfg.supersede}
              onChange={() => { onSave({ supersede: !cfg.supersede }); track("action:pull.supersede"); }}
              note="A newer build replaces one still waiting" />
            <SetChoice label="largest file" value={cfg.maxBytes}
              options={CAPS.map(([mb, label]) => ({ value: mb * 1024 * 1024, label }))}
              onChange={(maxBytes) => onSave({ maxBytes })} />
            <SetSwitch label="build outputs too" on={cfg.builds} onChange={() => onSave({ builds: !cfg.builds })} />
            <div className="dl-patterns">
              <span className="set-label">only files named{cfg.match.length ? "" : ": any"}</span>
              {cfg.match.map((p) => (
                <div className="dl-pattern" key={p}>
                  <span>{p}</span>
                  <Button variant="danger" title={`remove the pattern ${p}`} onClick={() => onSave({ match: cfg.match.filter((x) => x !== p) })}>
                    <Trash2 size={15} />
                  </Button>
                </div>
              ))}
              <div className="dl-pattern">
                <input className="search" aria-label="name pattern" placeholder="*.apk" value={pattern}
                  autoCapitalize="none" autoCorrect="off"
                  onChange={(e) => setPattern(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addTyped(); }} />
                {pattern.trim() && <Button onClick={addTyped}>add</Button>}
              </div>
              <div className="set-chips">
                {PRESETS.map((p) => <Button key={p.label} title={p.patterns.join(" ")} onClick={() => add(p.patterns)}>+ {p.label}</Button>)}
              </div>
            </div>
          </>
        )}
      </details>
    </div>
  );
}
