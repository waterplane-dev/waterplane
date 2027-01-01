/**
 * The words that wait for a session which does not exist yet, on that session's own screen: the prompt it is opened
 * with and whatever was written behind it. The same rows as on the Backlog, so a tap reads, changes or deletes them
 * there too.
 */
import { Card } from "./Cards";
import { useWaiting } from "./data";
import { wordsFor } from "./dataLogic";

export function PendingPrompts({ createAck }: { createAck: string }) {
  const items = wordsFor(useWaiting(), createAck);
  if (!items.length) return null;
  return <div className="term-pending-words" aria-label="waiting to go in"><Card items={items} all={false} /></div>;
}
