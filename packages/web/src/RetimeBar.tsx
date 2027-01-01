/**
 * The layer that gives items one new time, drawn OVER the list that asked: a cancel leaves that list's ticks and cut as
 * they were. Which items, and which may be told a time at all, belong to the list (`features/waiting/pickLogic.ts`).
 */
import type { ReactNode } from "react";
import { useDialogStep } from "./backStep";

/**
 * The When editor for the ticked rows, drawn by the CALLER (App owns the Send
 * sheet's inputs — sessions, intents, usage). `onSent` after a re-time went,
 * `onCancel` when the sheet was closed without one: the ticks survive a cancel.
 */
export type RenderRetime = (ids: string[], done: { onSent: () => void; onCancel: () => void }) => ReactNode;

/** Where the When editor is drawn: over the list, so the ticks and the filter
 *  underneath are still there when it closes without a re-time. */
export function RetimeLayer({ onCancel, children }: { onCancel: () => void; children: ReactNode }) {
  useDialogStep(true, onCancel);
  return <div className="retime-layer">{children}</div>;
}

