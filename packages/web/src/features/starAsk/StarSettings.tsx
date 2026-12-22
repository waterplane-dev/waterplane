/** The lasting way to the project's page, once the launcher's question is gone. */
import { Star } from "lucide-react";
import { SetAction } from "../../SettingsKit";
import { openStar } from "./actions";

export function StarSettings() {
  return <SetAction id="star-github" compact icon={Star} label="star on GitHub" onClick={openStar} title="opens the project's page on GitHub" />;
}
