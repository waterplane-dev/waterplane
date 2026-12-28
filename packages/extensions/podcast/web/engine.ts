/** Turns the player's states (`playerLogic.ts`) into sound. Everything it touches is handed in, so the tests run it whole. */
import type { Fetched } from "./shelf.ts";
import { nextSound, soundMs, soundOf, step, type Event, type Part, type Playing } from "./playerLogic.ts";
import type { SoundOut } from "./sound.ts";

export interface EngineDeps {
  store: { get(): Playing | null; set(p: Playing | null): void };
  sound: SoundOut;
  /** The sound of one chapter, or of one line of an answer: held already, or fetched. */
  bytes(id: string, part: Part): Promise<Fetched>;
  rate(): number;
  /** It moved, stopped or went on: keep the place. `lasting`: a moment worth writing down at once. */
  keep(p: Playing, lasting: boolean): void;
  /** A line of an answer could not be had, so the episode goes on without the rest of it. */
  missed(): void;
  /** It starts to sound: the others are made quiet. */
  hush(): void;
}

const BLOCKED = "The browser wants a tap before it plays. Tap play.";
const BROKEN = "This phone could not play the chapter's sound.";

export function createEngine(d: EngineDeps) {
  function tell(e: Event): void {
    const was = d.store.get(), now = step(was, e);
    if (now === was) return;
    if (was && (!now || now.id !== was.id)) d.keep(was, true);
    d.store.set(now);
    if (!now) { d.sound.stop(); return; }
    if (now.start !== was?.start || now.id !== was.id) { d.sound.pause(); void load(now); }
    else if (was && now.seek !== was.seek) d.sound.seek(soundMs(now));
    if ((now.status === "paused" || now.status === "waiting") && was?.status !== now.status) d.sound.pause();
    if (now.status === "playing" && was?.status === "paused") { d.hush(); d.sound.resume(); }
    // An answer is spoken while it is written: a line can come after the one before it began.
    if (e.t === "talk" && now.status === "playing") ahead(now);
    d.keep(now, e.t !== "tick");
  }
  const ahead = (p: Playing): void => { const next = nextSound(p); if (next) void d.bytes(p.id, next); };

  /** Is this still what was asked for? By its name, not its number: a chapter that was added before it moves the number. */
  const wanted = (p: Playing): boolean => { const n = d.store.get(); return n?.status === "loading" && n.id === p.id && n.start === p.start && soundOf(n)?.key === soundOf(p)?.key; };

  async function load(p: Playing): Promise<void> {
    const part = soundOf(p);
    if (!part) return;
    const got = await d.bytes(p.id, part);
    if (!wanted(p)) return;
    if ("error" in got) {
      // The desktop keeps the lines of the newest answer only, and not for ever: asked again they would be refused again.
      if (p.aside) { d.missed(); tell({ t: "talk", talk: p.aside.talk, parts: null, whole: true }); } else tell({ t: "fail", why: got.error });
      return;
    }
    d.hush();
    d.sound.start(got.url, soundMs(p), d.rate(), {
      started: () => {
        tell({ t: "started" });
        const on = d.store.get();
        if (on) ahead(on);
      },
      tick: (ms) => tell({ t: "tick", ms }),
      ended: () => tell({ t: "over" }),
      failed: (why) => tell({ t: "fail", why: why === "blocked" ? BLOCKED : BROKEN }),
      paused: () => tell({ t: "pause" }),
      resumed: () => tell({ t: "play" }),
    });
  }

  return {
    tell,
    /** The same from inside a tap. The sound comes later, when the tap no longer counts for a browser, so the element is
     *  started now, on a moment of silence. Not when it only goes on: the silence would take the chapter's place. */
    tap(e: Event): void {
      const was = d.store.get();
      tell(e);
      const now = d.store.get();
      if (now && ((now.status === "loading" && now.start !== was?.start) || (now.status === "waiting" && was?.status !== "waiting"))) d.sound.unlock();
    },
  };
}
