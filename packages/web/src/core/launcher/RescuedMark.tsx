/**
 * Words the app rescued by itself and filed in a backlog (R-queue-028): what the red count's tap opens, for a repo's
 * header on Cockpit and for the mark over the box on Sessions, which has no repo rows.
 */
import { LifeBuoy } from "lucide-react";
import { rescuedChipText } from "@waterplane/shared";
import { Button } from "../../kit/Button";
import { track } from "../../usage";
import { openWaiting } from "../../waitingWork";
import { rescuedChipTitle } from "./homeWords";
import type { LauncherModel } from "./useLauncherModel";

/** Exactly the items the number was made of (`core/waitingCounts.ts` `rescuedByRepo`). */
export function openRescued(keys: readonly string[], where: string): void {
  track("action:repo.rescued.open");
  openWaiting({ keys, label: `${rescuedChipText(keys.length)} in ${where}` });
}

/** Every repo's rescued words as one mark, drawn only while there are any. */
export function RescuedMark({ m }: { m: Pick<LauncherModel, "rescuedPerRepo" | "shownOf"> }) {
  const keys = [...m.rescuedPerRepo.values()].flat();
  if (!keys.length) return null;
  const names = [...m.rescuedPerRepo.keys()];
  const where = names.length === 1 ? m.shownOf(names[0]!) : `${names.length} repos`;
  return (
    <div className="start-rescued">
      <Button variant="danger" onClick={() => openRescued(keys, where)}
        title={names.length === 1 ? rescuedChipTitle(keys.length, where) : `${keys.length} items the app rescued and filed in the backlogs of ${where}. Tap to show only those.`}>
        <LifeBuoy size={16} aria-hidden /> {rescuedChipText(keys.length)} in {where}
      </Button>
    </div>
  );
}
