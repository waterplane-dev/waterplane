/** The Claude update strip's check: it spins until the desktop's next reading, then says when that was (R-ui-149). */
import { type ReactNode, useEffect, useState } from "react";
import { Loader, RotateCw } from "lucide-react";
import type { UpdateInfo } from "@waterplane/shared";
import { Button } from "../kit/Button";
import { useFlash } from "../kit/tapState";
import { checkWords } from "../updateBar";

/** A check runs the package manager's own refresh first, which can take minutes on a slow line. */
const GIVE_UP_MS = 120_000;

export function UpdateCheckButton({ update, ask }: { update: UpdateInfo; ask: () => boolean }): ReactNode {
  /** `lastChecked` as it stood at the tap. */
  const [was, setWas] = useState<{ at: number } | null>(null);
  const [done, flash] = useFlash();
  const answered = was !== null && (update.lastChecked ?? 0) > was.at;
  useEffect(() => {
    if (answered) { setWas(null); flash(); }
  }, [answered, flash]);
  useEffect(() => {
    if (!was) return;
    const t = setTimeout(() => setWas(null), GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [was]);
  const words = checkWords(was !== null, done, update);
  return (
    <Button title="check for a newer version" aria-label="check for a newer version"
      onClick={() => { if (!was && ask()) setWas({ at: update.lastChecked ?? 0 }); }}>
      {was ? <Loader size={14} className="spin" /> : <RotateCw size={14} />}{words}
    </Button>
  );
}
