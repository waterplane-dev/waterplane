/**
 * What an extension has waiting for the person's "this is fine as it is now" (the first: the vault's programs whose files changed), drawn by a screen of
 * ANOTHER extension that names no contributor: neither imports the other (`local/extension-boundary`).
 *
 * A line only LEADS to the contributor's own screen, where its own question and its own guard are: the stores behind these lines are not equally strong,
 * so there is no one button over all of them. Registered at module load, like `registerEmergencyAction`.
 */
export interface SettleLine {
  count: number;
  /** With its number: "2 vault programs changed since you approved them". */
  text: string;
  open(): void;
}

export interface SettleLineDef {
  /** `<extension id>:<name>`, unique; registering it again replaces it. */
  id: string;
  /** Lower first. Default 0. */
  order?: number;
  /** A React hook. Null = nothing to settle, or not known. */
  useLine(): SettleLine | null;
}

const registry = new Map<string, SettleLineDef>();

/** Cheap and pure: call it at module load. */
export function registerSettleLine(def: SettleLineDef): void { registry.set(def.id, def); }

/** Every registered line, order then registration order; [] when none. */
export const settleLines = (): SettleLineDef[] => [...registry.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
