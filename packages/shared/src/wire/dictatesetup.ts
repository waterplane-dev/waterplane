/**
 * Setting up local dictation from the phone, on the wire.
 *
 * The desktop installs whisper.cpp (macOS brew) and downloads ONE chosen ggml
 * model from upstream on a person's tap — never bundled, never automatic. The
 * model table itself is `dictatemodels.ts`; these are the shapes that cross.
 */

/** A model the person may choose, as the phone draws it (the table's row less
 *  the url and hash: the host holds those). */
export interface DictateModelChoice {
  id: string;
  file: string;
  bytes: number;
  note: string;
  recommended: boolean;
  /** This model's file is already in the model directory at the right size. */
  installed: boolean;
}

/** What `POST /api/host/dictate/setup` takes. */
export interface DictateSetupRequest { model: string }

export type DictateSetupStep = "engine" | "disk" | "download" | "verify";

/** `GET /api/host/dictate/setup`. A failure is a SENTENCE a person can act on;
 *  there is no auto-retry — the next attempt is another POST. */
export type DictateSetupState =
  | { state: "idle" }
  | { state: "running"; model: string; step: DictateSetupStep; bytesDone: number; bytesTotal: number }
  | { state: "done"; model: string }
  | { state: "failed"; model: string; step: DictateSetupStep; reason: string };

/** One model the engine that would answer now can use. */
export interface DictateModelOption {
  /** What a choice is made by. Matched against the list the host reads, never a path. For
   *  whisper-cli it is also what `POST /api/host/dictate/setup` takes when `installed` is false. */
  id: string;
  label: string;
  /** Null when the size is not known. */
  bytes: number | null;
  /** False: not on the desktop yet, so it is downloaded before it can be chosen. */
  installed: boolean;
  /** True on the one model the host uses while nobody chose. */
  autoPick: boolean;
  /** What is worth knowing before choosing it, or an empty string. */
  note: string;
}

/** `GET /api/host/dictate/models`: the dictation model on this desktop and what else it can use. */
export interface DictateModels {
  /** The engine that would answer a dictation now. A choice is kept per engine, because the ids differ. */
  engine: "whisperd" | "whisper-cli";
  /** The model a person chose, while the engine still has it. Null when nobody chose one, when the
   *  chosen one is gone (the automatic one is used then) and when a host setting decides. */
  chosen: string | null;
  /** The host picks the model itself; that option has `autoPick`. */
  automatic: boolean;
  /** The sentence that names the host setting that decides, or null. While it is set, a choice is refused. */
  pinned: string | null;
  options: DictateModelOption[];
}

/** What `POST /api/host/dictate/models` takes. Null goes back to the automatic choice. */
export interface DictateModelRequest { model: string | null }
