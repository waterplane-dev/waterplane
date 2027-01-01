/**
 * `POST /api/pad/move` (`padmove.ts`): a phone's prompt pad notes, filed once as held backlog rows.
 * Body `{notes: PadNote[]}` → `PadMoveAnswer`; refused whole ⇒ 409 with a sentence, nothing moved.
 * A write, so NOT in `passive.ts`: a passive (kids') token is refused it by default.
 */
import { addClientBacklogItem } from "../agentintents.js";
import { hostStateDir } from "../branddirs.js";
import { createPadMover, padMoverSlot } from "../padmove.js";
import { discoverTargets } from "../repos.js";
import { ensureDefaultWorkspace } from "../workspacedefault.js";
import { json, readJson } from "./apiio.js";
import { route, type ApiEntry } from "./apitable.js";

/** A pad holds 512 KB; JSON escaping can multiply that. */
const BODY_MAX = 4 * 1024 * 1024;

export const PAD_MOVE_ROUTES: readonly ApiEntry[] = [
  route("POST", "/api/pad/move", async ({ req, res }, ctx) => {
    const body = await readJson(req, BODY_MAX);
    const r = await padMoverSlot.getOr(() => createPadMover({
      stateDir: hostStateDir(ctx.root),
      targets: () => discoverTargets(ctx.root),
      makeWorkspace: () => ensureDefaultWorkspace(ctx.root),
      add: (p) => addClientBacklogItem(ctx, p),
      row: (id) => ctx.intents.get(id),
    })).move(body.notes);
    json(res, r, "error" in r ? 409 : 200);
    return true;
  }),
];
