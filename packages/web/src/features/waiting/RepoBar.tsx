/** The two controls every page of the list has: which repo, and the search. Both stay on the page they were used on. */
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { repoAccentStyle } from "../../format";
import { Button, SearchBox } from "../../kit";
import { core, useBackStep } from "../../sdk";
import type { WaitingItem, WaitingPlace } from "../../waiting";
import { heardNow, hidesRepo, repoHueName, repoMark, repoNameOf, useWaiting } from "./data";
import { countedOn, repoChoices, tappedOn } from "./logic";
import { setRepo, setSearch, toggleFind } from "./nav";
import type { Page } from "./placeLogic";

/** What the numbers are read from. Not the page's own list: on a repo's page that one has the hidden repos in it too. */
function useCounted(at: WaitingPlace | null): { items: readonly WaitingItem[]; aside: readonly WaitingItem[] } {
  const all = useWaiting();
  return at === "unsent" ? { items: all.unsent, aside: [] } : all;
}

/** `at`: the page whose items the picker counts; null = the list, where it counts what is open. */
export function RepoBar({ at, repo, page }: { at: WaitingPlace | null; repo: string | null; page: Page }) {
  const [picking, setPicking] = useState(false);
  const { items, aside } = useCounted(at);
  const name = repoChoices(items, at, repo, repoNameOf, repoMark, aside).find((c) => c.cwd === repo)?.name ?? "All repos";
  // Nothing heard and nothing kept: no number, because 0 would be one.
  const known = items.length > 0 || heardNow();
  return (
    <div className="wl-bar">
      <div className="wl-bar-row">
        <Button className="wl-repo" aria-haspopup="dialog" onClick={() => setPicking(true)}>
          <span>{name}{at || !known ? "" : `, ${tappedOn(items, aside, null, repo).length} open`}</span><ChevronDown size={16} aria-hidden />
        </Button>
        <Button aria-label={page.find ? "close the search" : "search"} aria-expanded={page.find} onClick={toggleFind}>{page.find ? <X size={18} /> : <Search size={18} />}</Button>
      </div>
      {page.find && <Find q={page.q} />}
      {repo && hidesRepo(repo) && <p className="wl-known">You hide this repo on the start page.</p>}
      {picking && <RepoPop items={items} aside={aside} at={at} repo={repo} onClose={() => setPicking(false)} />}
    </div>
  );
}

function Find({ q }: { q: string }) {
  const box = useRef<HTMLInputElement>(null);
  const typed = useRef(q);
  // Opened by a tap it is ready to type in; brought back with words in it, it leaves the keyboard down.
  useEffect(() => { if (!typed.current) box.current?.focus(); }, []);
  return <SearchBox ref={box} type="search" enterKeyHint="search" placeholder="words, repo or kind" aria-label="search these items" value={q} onChange={(e) => setSearch(e.target.value)} />;
}

function RepoPop({ items, aside, at, repo, onClose }: { items: readonly WaitingItem[]; aside: readonly WaitingItem[]; at: WaitingPlace | null; repo: string | null; onClose: () => void }) {
  const choices = repoChoices(items, at, repo, repoNameOf, repoMark, aside);
  const unit = at ? "" : " open", total = countedOn(items, at).length;
  const pick = (cwd: string | null) => { core().say.track("action:waiting.repo"); setRepo(cwd); onClose(); };
  return (
    <Pop label="Show the items of" onClose={onClose}>
      <button className="wl-pick" aria-pressed={!repo} onClick={() => pick(null)}>
        <span className="wl-pick-name">All repos</span>{!repo && <Check size={16} aria-hidden />}{(items.length > 0 || heardNow()) && <span className="wl-n">{total}{unit}</span>}
      </button>
      {choices.map((c) => (
        <button key={c.cwd} className="wl-pick" aria-pressed={repo === c.cwd} onClick={() => pick(c.cwd)}>
          <span className="wl-dot" style={repoAccentStyle(repoHueName(c.cwd))} aria-hidden />
          <span className="wl-pick-name">{c.name}</span>{repo === c.cwd && <Check size={16} aria-hidden />}<span className="wl-n">{c.n}{unit}</span>
        </button>
      ))}
    </Pop>
  );
}

/** A short choice from below. Back, or a tap beside it, closes it. */
export function Pop({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  useBackStep(true, onClose);
  return (
    <div className="wl-back" onClick={onClose}>
      <div className="wl-pop" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}
