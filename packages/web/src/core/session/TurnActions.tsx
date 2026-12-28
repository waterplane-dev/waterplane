import type { ReactNode } from "react";
import type { TranscriptTurn } from "@waterplane/shared";
import { Button } from "../../kit/Button";
import { track } from "../../usage";
import { ExtBoundary } from "../ExtBoundary";
import { turnActions } from "../readerPoints";

/** The buttons extensions add to a turn's head row (`TurnActionDef`), drawn like "copy turn" beside them. */
export function TurnActions({ sessionId, turn }: { sessionId: string; turn: TranscriptTurn }): ReactNode {
  return turnActions(turn).map((a) => (
    <ExtBoundary key={a.key} feature={a.feature} what="its button on a turn" quiet>
      <Button title={a.title} onClick={() => { track(`action:read.ext.${a.key}`); a.run(sessionId); }}><a.icon size={13} /></Button>
    </ExtBoundary>
  ));
}
