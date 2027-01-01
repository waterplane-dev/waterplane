/** The page's own colour per model (`modelBands` over every model on record), for a card that is handed in from outside the body. */
import { createContext } from "react";
import type { modelBands } from "@waterplane/kit";

export const PageBands = createContext<ReturnType<typeof modelBands> | null>(null);
