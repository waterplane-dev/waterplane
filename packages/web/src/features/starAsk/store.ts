/** The star question's two facts. Written only by `actions.ts`. */
import { createStore } from "../../sdk";
import { LS, lsGet, lsJson } from "../../storage";
import { parseUse, type StarUse } from "./logic";

/** Answered, on any device of this desktop (synced). */
export const asked = createStore<boolean>(lsGet(LS.starAsked) === "1");
/** This device's count of the person's own prompts. */
export const use = createStore<StarUse>(parseUse(lsJson<unknown>(LS.starUse, null)));
