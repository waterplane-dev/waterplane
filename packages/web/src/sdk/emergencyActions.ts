/**
 * What an extension offers for the moment something on the desktop looks wrong (the first: the vault's "Close the vault for now"), drawn by a screen of
 * ANOTHER extension that names no contributor: neither imports the other (`local/extension-boundary`).
 *
 * Registered by the contributor at module load, like `registerDemoPlugin`. The reader draws each entry in a component of its own and calls `useAction` there.
 * NOTHING RUNS BY ITSELF: `run` belongs to a person's tap, asks its own question first and says what it will do. An alert never calls it.
 */
export interface EmergencyAction {
  /** The button's words. */
  label: string;
  /** One sentence under it: what it does, or, once `done`, how things are. */
  line: string;
  /** It is in force already: `run` then only opens the contributor's screen, where it is undone. */
  done: boolean;
  /** Under way, in words: drawn in the button's place. */
  busy: string | null;
  /** What the last try was refused with. */
  said: string | null;
  /** Why it cannot be tapped now, in words (`Unavailable`), never a grey button. */
  cant: string | null;
  run(): void;
}

export interface EmergencyActionDef {
  /** `<extension id>:<name>`, unique; registering it again replaces it. */
  id: string;
  /** Lower first. Default 0. */
  order?: number;
  /** A React hook. Null = nothing to offer now (no vault on this desktop, the extension is off). */
  useAction(): EmergencyAction | null;
}

const registry = new Map<string, EmergencyActionDef>();

/** Cheap and pure: call it at module load. */
export function registerEmergencyAction(def: EmergencyActionDef): void { registry.set(def.id, def); }

/** Every registered action, order then registration order; [] when none. */
export const emergencyActions = (): EmergencyActionDef[] => [...registry.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
