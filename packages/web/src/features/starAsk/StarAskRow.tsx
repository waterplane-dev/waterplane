/**
 * One question, once, on the launcher: after a week and 20 prompts of real use, would the person
 * give the project a star? Either answer ends it on every device of this desktop.
 */
import { Star } from "lucide-react";
import { BRAND } from "@waterplane/shared";
import { isDemo, useStore } from "../../sdk";
import { Button, RowTitle } from "../../kit";
import { declineStar, openStar } from "./actions";
import { starDue } from "./logic";
import { asked, use } from "./store";

export function StarAskRow({ busy }: { busy: boolean }) {
  const due = starDue({ use: useStore(use), asked: useStore(asked), demo: isDemo(), busy, now: Date.now() });
  if (!due) return null;
  return (
    <div className="wn-row">
      <div className="wn-head"><Star size={16} /><RowTitle>Has {BRAND.name} been useful? A star on GitHub helps other people find it.</RowTitle></div>
      <div className="wn-acts">
        <Button variant="primary" title="opens the project's page on GitHub; the star button is at the top" onClick={openStar}>open GitHub</Button>
        <Button title="never asks again" onClick={declineStar}>no thanks</Button>
      </div>
    </div>
  );
}
