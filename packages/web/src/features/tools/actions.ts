/**
 * Every writer of the host-tools feature's stores. The two always-on strips
 * (`NetPulseBar`, `LocalRtBar`) are mounted above `App`, outside its tree, so
 * they cannot open a sheet by calling a setter: they ask by window EVENT, and
 * `bootStripDoors` (the manifest's `boot`) is the listener. The strip stays a
 * pure readout with one tap target per reading.
 */
import { core } from "../../sdk";
import type { NetHealthFocus } from "./NetHealthSheet";
import type { LocalRtFocus } from "../../LocalRtBar";
import { localRtFocus, localRtOpens, netFocus } from "./store";
import { subjectOf } from "./logic";
import { localRtSnapshot } from "../../localRt";
import { connectionTab } from "../../connTest";
import { api } from "../../api";
import { linkOnline, subscribeLink } from "../../link";
import { LS, lsGet, lsSet } from "../../storage";
import { bootReachNote } from "./logic";

/** Open the connection-health sheet at one reading's section. */
export function openNetHealth(focus: NetHealthFocus | undefined): void {
  const c = core();
  c.say.track("overlay:nethealth");
  netFocus.set(focus);
  connectionTab.set("health");
  c.nav.open("connection");
}

/** Open the local-runtime sheet at one reading's section. */
export function openLocalRt(focus: LocalRtFocus | undefined): void {
  const c = core();
  c.say.track("overlay:localrt");
  // The strip's graph is settled here, once: a model that leaves while its page is up must not turn the page into another.
  localRtFocus.set(subjectOf(focus, (localRtSnapshot().last?.models.length ?? 0) > 0) ?? undefined);
  localRtOpens.set(localRtOpens.get() + 1);
  c.nav.open("localrt");
}

/** The one-time note after a reconnect, naming the cause of the gap just ended (`logic.ts`, R-connection-046). */
function bootReachNotes(): () => void {
  return bootReachNote({
    online: linkOnline,
    subscribe: subscribeLink,
    read: () => api.hostOutages(),
    seen: () => lsGet(LS.reachNoted),
    markSeen: (id) => lsSet(LS.reachNoted, id),
    toast: (text) => core().say.toast(text),
    now: Date.now,
    setTimer: (fn, ms) => { const t = window.setTimeout(fn, ms); return () => window.clearTimeout(t); },
  });
}

export function bootStripDoors(): () => void {
  const stopNotes = bootReachNotes();
  // The strip is four readings, and each one asks for the sheet AT ITS OWN
  // section — a tap on "2.0 MB" that lands on the socket counters is a tap
  // that has to be followed by a hunt.
  const net = (e: Event) => openNetHealth((e as CustomEvent<{ focus?: NetHealthFocus }>).detail?.focus);
  // The `focus` rides the event, exactly as the strip above does it. Dropping
  // it — which this listener did at first — leaves four separate tap targets
  // all landing at the top of the sheet, and the sheet's scroll-and-flash
  // machinery unreachable: a deep link that is only a link.
  const rt = (e: Event) => openLocalRt((e as CustomEvent<{ focus?: LocalRtFocus }>).detail?.focus);
  window.addEventListener("app:open-nethealth", net);
  window.addEventListener("app:open-localrt", rt);
  return () => {
    stopNotes();
    window.removeEventListener("app:open-nethealth", net);
    window.removeEventListener("app:open-localrt", rt);
  };
}
