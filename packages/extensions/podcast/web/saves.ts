/**
 * Saves that each change a part of one thing. They go out one after the other, and each carries what the ones before it changed: a tap
 * made while a save is on its way arrives too, and does not take that save back.
 */
export function createSaves<T extends object>(d: {
  /** What stands now. */
  now(): T;
  /** What is wanted while anything is on its way; null when nothing is. */
  show(wanted: T | null): void;
  send(next: T): Promise<unknown>;
}): (part: Partial<T>) => Promise<void> {
  let wanted: T | null = null, line: Promise<void> = Promise.resolve(), left = 0;
  return (part) => {
    const next: T = { ...(wanted ?? d.now()), ...part };
    wanted = next;
    left++;
    d.show(next);
    line = line.then(async () => {
      try { await d.send(next); } catch { /* said by `send` */ }
      if (--left > 0) return;
      wanted = null;
      d.show(null);
    });
    return line;
  };
}
