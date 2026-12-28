/**
 * Around the reader of a fan-out's LEAD: the repos it names in its messages open their sessions (R-automation-080).
 * Any other session's reader gets no links; a repo's name is an ordinary word there.
 */
import { fanoutRuns } from "@waterplane/shared";
import { useMemo, type ReactNode } from "react";
import { useCore } from "../../sdk";
import { NameLinks } from "../../Markdown";
import { leadNames } from "../../fanoutKickoff";
import { track } from "../../usage";
import { openFanoutSession } from "./actions";

export function LeadLinks({ itemId, children }: { itemId: string | undefined; children: ReactNode }) {
  const { intents, sessions } = useCore().world;
  const isLead = !!itemId?.endsWith("#lead");
  // Keyed on the pairs, so a session list pushed every second does not redraw the whole conversation.
  const key = useMemo(() => isLead
    ? JSON.stringify([...leadNames(itemId, fanoutRuns(intents, Number.MAX_SAFE_INTEGER), (id) => sessions.some((s) => s.id === id))])
    : "", [isLead, itemId, intents, sessions]);
  const links = useMemo(() => key
    ? new Map((JSON.parse(key) as [string, string][]).map(([name, id]) => [name, () => { track("action:fanout.lead.name"); openFanoutSession(id); }]))
    : null, [key]);
  return <NameLinks.Provider value={links}>{children}</NameLinks.Provider>;
}
