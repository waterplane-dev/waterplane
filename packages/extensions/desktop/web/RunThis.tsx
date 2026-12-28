/** A command for a shell on the watched desktop, on a line of its own, with the button that copies it. */
import { CopyButton } from "@waterplane/kit";
import { RUN_THERE } from "./words.ts";

export function RunThis({ cmd }: { cmd: string }) {
  return (
    <div>
      {RUN_THERE}
      <div className="cmd-copy">
        <code>{cmd}</code>
        <CopyButton title="copy the command, to paste it into a shell session on that desktop" text={cmd} />
      </div>
    </div>
  );
}
