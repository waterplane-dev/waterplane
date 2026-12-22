/**
 * The lines extensions add to another extension's approval cards (`ApprovalLineDef`): the card's
 * owner reads them here, naming no contributor, so neither imports the other (`local/extension-boundary`).
 *
 * Bound by `core/extensionPoints.ts`, the one registry reader, rather than imported here: the registry
 * imports every extension and every extension imports this SDK (the cycle `ledgers.ts` explains).
 */
import type { ApprovalLine, ApprovalLineEntry, FeatureManifest } from "./types.ts";

let source: () => ApprovalLineEntry[] = () => [];

/** `core/extensionPoints.ts`'s, once. */
export function bindApprovalLines(s: () => ApprovalLineEntry[]): void {
  source = s;
}

/** Every contributed approval line of an extension that is on, order then registry order; [] when none. */
export const approvalLines = (): ApprovalLineEntry[] => source();

/**
 * Pure: the entries of every manifest not in `hidden`, `order` then registry order. A `useLine` or
 * `attestation` that throws reads as null and is told to `fail` (said once by the caller's reporter).
 */
export function approvalLineEntries(features: readonly FeatureManifest[], hidden: ReadonlySet<string>, fail: (feature: string, what: string, e: unknown) => void): ApprovalLineEntry[] {
  const out: { e: ApprovalLineEntry; order: number; i: number }[] = [];
  for (const f of features) {
    if (hidden.has(f.id)) continue;
    for (const d of f.approvalLines ?? []) {
      const what = `approval line ${d.id}`;
      out.push({
        order: d.order ?? 0, i: out.length,
        e: {
          key: `${f.id}:${d.id}`, feature: f.id,
          useLine: (): ApprovalLine | null => { try { return d.useLine(); } catch (err) { fail(f.id, what, err); return null; } },
          attestation: () => { try { return d.attestation?.() ?? null; } catch (err) { fail(f.id, what, err); return null; } },
        },
      });
    }
  }
  return out.sort((a, b) => a.order - b.order || a.i - b.i).map((x) => x.e);
}
