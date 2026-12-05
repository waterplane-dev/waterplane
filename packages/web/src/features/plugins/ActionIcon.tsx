// The picture beside a plugin action's label: the manifest names one of PLUGIN_ACTION_ICONS (since 2.16),
// the core draws it. Absent or unknown = Play, so a newer name on this phone still draws a button.
import { AlarmClockPlus, OctagonX, Pause, Play, Power, RefreshCw, Square, Timer, X, type LucideIcon } from "lucide-react";
import type { PluginActionDef, PluginActionIcon } from "@waterplane/shared";

const ICONS: Record<PluginActionIcon, LucideIcon> = {
  run: Play, power: Power, close: X, "force-close": OctagonX, stop: Square, pause: Pause, timer: Timer, "add-time": AlarmClockPlus, refresh: RefreshCw,
};

export function actionIcon(a: Pick<PluginActionDef, "icon">): LucideIcon {
  return (a.icon && Object.hasOwn(ICONS, a.icon) ? ICONS[a.icon] : undefined) ?? Play;
}
