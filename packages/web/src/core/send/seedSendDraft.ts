/** What the Send sheet opens on, put where it reads it: the words in its draft, and its answers where unsaved ones of this same item come back. */
import { DRAFT_REFUSED_TOAST } from "@waterplane/shared";
import { rescueFiledToast, seedSheetDraftDetailed } from "../../outbox";
import { SEND_DRAFT, type SendResume, type SendSeed } from "../../sendIntent.ts";
import { showToast } from "../../toast";
import { RESTORED_EDIT_TOAST, restoreEdit } from "./parkedEdit.ts";

export function seedSendDraft(seed: SendSeed): { kept: "seeded" | "kept" | "refused"; resume: SendResume | null } {
  // What was changed on this same item and not saved comes back, words and answers.
  const parked = restoreEdit(seed);
  const asSeeded = (seed.prompts?.length ? seed.prompts : [""]).join("\f"), words = parked?.prompts.join("\f") ?? asSeeded;
  const { result: kept, filed } = seedSheetDraftDetailed(SEND_DRAFT, words, seed.cwdHint, seed.boxKeeps && words === asSeeded);
  if (filed) showToast(rescueFiledToast(filed.cwd, filed.offline));
  else if (kept === "refused") showToast(DRAFT_REFUSED_TOAST);
  else if (parked) showToast(RESTORED_EDIT_TOAST);
  return { kept, resume: kept === "refused" ? null : parked?.resume ?? null };
}
