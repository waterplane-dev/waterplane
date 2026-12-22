/**
 * The pieces the main-view tile and its enlarged sheet share: the picture (or the note in its place),
 * the status lines, the "Used by" line, the age and error sentences, the refresh button and the row of
 * choices. Pure drawing — the state is `tileStore.ts`'s and the words are `tileLogic.ts`'s.
 */
import { Fragment } from "react";
import { MonitorOff, RotateCw } from "lucide-react";
import type { PluginView } from "@waterplane/shared";
import { ago } from "../../format";
import { Button, Hint } from "../../kit";
import { chooseErrorWords, errorWords, ageWords, markedChoice, toneClass, usedByNames, type TileState } from "./tileLogic";
import { chooseTile, openTileUser, refreshTile, tabNameOf } from "./tileActions";

function noteWords(s: TileState): string {
  return s.note ?? (s.inflight ? "Reading the picture…" : s.at === null ? "No picture yet." : "No picture.");
}

/** The latest picture, or the note (or the honest "nothing yet") in its place. `onTap` enlarges. */
export function TilePicture({ s, onTap, large, alt, short, loading }: { s: TileState; onTap?: () => void; large?: boolean; alt?: string; short?: boolean; loading?: string | null }) {
  const inner = s.src
    ? <img src={s.src} alt={alt ?? "the plugin's latest picture"} draggable={false} />
    : <span className="tile-note">{noteWords(s)}</span>;
  // While a switch to another one is under way, the old picture is dimmed: it is no longer what was asked for.
  // `short`: the enlarged picture leaves room under it for the scrub row and "back to live" (R-plugins-068).
  const cls = `tile-pic${large ? " large" : ""}${short ? " short" : ""}${s.choosing ? " choosing" : ""}${loading ? " loading" : ""}`;
  // A raw button, not the kit's `.key`: this is a picture-sized tap target, not a key (its title says what it does).
  return onTap
    ? <button className={cls} title="enlarge the picture" onClick={onTap}>{inner}</button>
    // `loading`: the one asked for is on its way and this is an earlier one. Over the picture, so nothing below it moves.
    : <div className={cls}>{inner}{loading && <span className="tile-loading" role="status"><RotateCw size={14} className="spin" /> {loading}</span>}</div>;
}

/** What stands in for the picture on a repo card when there is none: one dim line, not an empty box.
 *  `tail` (the dim status lines and the age) joins it after " · ", so an idle tile is one line high. */
export function TileNoteLine({ s, tail = [] }: { s: TileState; tail?: string[] }) {
  return <div className="tile-line tile-dim tile-noteline"><MonitorOff size={13} aria-hidden="true" />{tail.length ? [noteWords(s).replace(/\.$/, ""), ...tail].join(" · ") : noteWords(s)}</div>;
}

/** The status lines; `skipDim` leaves out the dim ones (a picture-less repo tile folds them into its note line). */
export function TileLines({ s, skipDim }: { s: TileState; skipDim?: boolean }) {
  const lines = skipDim ? s.lines.filter((l) => l.tone !== "dim") : s.lines;
  return <>{lines.map((l, i) => <div key={i} className={toneClass(l.tone)}>{l.text}</div>)}</>;
}

/**
 * "Used by fix the tests, release notes" (2.15, R-plugins-054): the sessions the desktop found using what
 * the tile shows, each name a tap that opens that session. One line in the tile's own line style; nothing
 * when nobody was named.
 */
export function TileUsedBy({ s }: { s: TileState }) {
  const names = usedByNames(s.usedBy, tabNameOf);
  if (names.length === 0) return null;
  return (
    <div className="tile-line tile-used">
      Used by{" "}
      {names.map((u) => (
        <Fragment key={u.sessionId}>
          {/* raw link-btn: a name inside a sentence, not a key (kit `Button` is `.key` only) */}
          <button className="link-btn" title={`open ${u.name}`} onClick={() => openTileUser(u.sessionId)}>{u.name}</button>
        </Fragment>
      ))}
    </div>
  );
}

/** "12s ago" (what is shown) and, after a failed refresh, the sentence saying so. `brief` (the repo
 *  card's narrow tile): the failure is one word beside the age, the sentence is in the enlarged view. */
export function TileAge({ s, now, brief }: { s: TileState; now: number; brief?: boolean }) {
  const err = errorWords(s, now, ago);
  if (brief) {
    return <div className="tile-age">{ageWords(s, now, ago)}{err && <span className="tile-warn"> · couldn't read, tap the picture</span>}</div>;
  }
  return (
    <>
      <div className="tile-age">{ageWords(s, now, ago)}</div>
      {err && <Hint tone="warn">{err}</Hint>}
    </>
  );
}

/** `onTap`: runs first on a tap (the enlarged view leaves a past picture so the reading it asked for is seen). */
export function TileRefresh({ p, s, onTap }: { p: PluginView; s: TileState; onTap?: () => void }) {
  return (
    <Button title={`refresh ${p.tile?.title ?? p.manifest.name}`} aria-label="refresh" onClick={() => { onTap?.(); void refreshTile(p.manifest.id); }}>
      <RotateCw size={14} className={s.inflight ? "spin" : undefined} />
    </Button>
  );
}

/**
 * Which one the tile shows (2.14), when the plugin offers 2 or more: one compact line of segments, the
 * shown one marked with the pick fill (`.seg.on`), never a solid accent. A tap asks the desktop; a
 * refusal is the sentence under the row. Nothing for fewer than two.
 */
export function TileChoices({ p, s, onTap }: { p: PluginView; s: TileState; onTap?: () => void }) {
  if (s.choices.length < 2) return null;
  const marked = markedChoice(s);
  const id = p.manifest.id;
  return (
    <>
      {/* raw buttons: the kit's .segmented/.seg is a plain button pair everywhere (05-rows-approve.css) */}
      <div className="segmented tile-choices" role="group" aria-label={`which one ${p.tile?.title ?? p.manifest.name} shows`}>
        {s.choices.map((c) => {
          const on = c.id === marked;
          return (
            <button key={c.id} className={`seg${on ? " on" : ""}`} aria-pressed={on} aria-busy={s.choosing === c.id}
              title={on ? `showing ${c.label}` : `show ${c.label} here`} onClick={() => { if (!on) { onTap?.(); void chooseTile(id, c.id); } }}>
              <span className="tile-choice-label">{c.label}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/** A refused switch, said UNDER the picture (above it, it pushed the picture down). */
export function TileChooseError({ s }: { s: TileState }) {
  const err = chooseErrorWords(s);
  return err ? <Hint tone="warn">{err}</Hint> : null;
}
