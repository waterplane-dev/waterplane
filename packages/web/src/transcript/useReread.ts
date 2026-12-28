/** What a tapped "refresh" says in the reader (R-ui-149): reading, then up to date. A new transcript alone may look the same. */
import { useEffect, useState } from "react";
import { hhmm } from "../format";
import { useFlash } from "../kit/tapState";

/** `[words, reread]`: `read` resolves to whether the desktop answered. */
export function useReread(): [string | null, (read: () => Promise<boolean>) => void] {
  const [reading, setReading] = useState(false);
  const [done, flash] = useFlash();
  const [answered, setAnswered] = useState({ ok: true, at: 0 });
  useEffect(() => { if (answered.at) flash(); }, [answered, flash]);
  const reread = (read: () => Promise<boolean>) => {
    setReading(true);
    void read().then((ok) => { setReading(false); setAnswered({ ok, at: Date.now() }); });
  };
  const words = reading ? "reading again…"
    : !done ? null
      : answered.ok ? `up to date ${hhmm(answered.at)}` : "could not read it again";
  return [words, reread];
}
