/**
 * Two voices never speak at once: when something else in this app starts to sound, the podcast is told, and when the podcast
 * starts it makes the others quiet.
 *
 * Every script starts a sound through the same call, `play()`, so that call is watched. An event would not do: one from an
 * element that is not in the page never reaches the document. A muted picture film makes no sound and counts for nothing.
 */
type Player = Pick<HTMLMediaElement, "muted" | "paused" | "pause" | "addEventListener">;
interface Proto { play(this: Player): Promise<void> }

export interface OneVoice { /** Make the others quiet. */ hush(): void; /** Does another one sound now? */ busy(): boolean; off(): void }

export function watchSounds(proto: Proto, mine: () => unknown, other: () => void): OneVoice {
  const real = proto.play, going = new Set<Player>(), known = new WeakSet<Player>();
  const watched = function (this: Player): Promise<void> {
    if (this !== mine() && !this.muted) {
      going.add(this);
      if (!known.has(this)) {
        known.add(this);
        // Late, the event of a sound that was replaced arrives while the next one plays: only an element that is still counts.
        this.addEventListener("pause", () => { if (this.paused) going.delete(this); });
      }
      other();
    }
    return real.call(this);
  };
  proto.play = watched;
  return {
    hush() { for (const a of [...going]) { going.delete(a); if (!a.paused) a.pause(); } },
    busy: () => [...going].some((a) => !a.paused),
    // Somebody may have wrapped it after us: then ours stays, and only stops telling.
    off() { if (proto.play === watched) proto.play = real; other = () => {}; },
  };
}
