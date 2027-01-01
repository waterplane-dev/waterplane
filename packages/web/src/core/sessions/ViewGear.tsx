import { SlidersHorizontal } from "lucide-react";
import { Button } from "../../kit/Button";
import { openSettingsSet } from "../../settingsFocus";

/** On the start page's Sessions and Agents views: Settings narrowed to what that view shows (`ROW_SETS`). */
export function ViewGear({ view }: { view: "sessions" | "agents" }) {
  return (
    <Button className="view-gear" aria-label="what this page shows" title="choose what this page shows — details on each session, and the simulators"
      onClick={() => openSettingsSet(`${view}-view`)}>
      <SlidersHorizontal size={16} />
    </Button>
  );
}
