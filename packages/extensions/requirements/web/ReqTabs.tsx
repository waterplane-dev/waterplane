/**
 * The strip at the top of both sheets: what a person asked for, and what was decided and why. Two VIEWS of
 * one repo, so `ViewTabs`, never pills. A switch swaps the sheet rather than stacking it, so Back from
 * either lands where the first one was opened from. The owner looked for decisions on the requirements
 * sheet and found nothing (2026-12-17): the ⋯ menu line alone was not enough.
 */
import { ListChecks, Scale } from "lucide-react";
import type { RepoTarget } from "@waterplane/shared";
import { ViewTabs } from "@waterplane/kit";
import { closeRequirements, openRequirements } from "./data.ts";
import { closeDecisions, openDecisions } from "./decisions.ts";

type Tab = "requirements" | "decisions";

export function ReqTabs({ on, repo }: { on: Tab; repo: RepoTarget }) {
  const pick = (k: Tab) => {
    if (k === on) return;
    if (k === "decisions") { closeRequirements(); openDecisions(repo); } else { closeDecisions(); openRequirements(repo); }
  };
  return (
    <ViewTabs<Tab> label="requirements or decisions" on={on} onPick={pick} tabs={[
      { key: "requirements", label: "requirements", icon: <ListChecks size={14} />, title: "what you asked for" },
      { key: "decisions", label: "decisions", icon: <Scale size={14} />,
        title: "architecture, product and business decisions (ADRs, BDRs), with the reason and what was rejected" },
    ]} />
  );
}
