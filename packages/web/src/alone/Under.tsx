/** What stands over the sheet of a page of one extension (the sign-in, the desktop's address). The sheet stays mounted under it, hidden: a half-typed form is the last copy of its words. */
import type { ReactNode } from "react";

export const Under = ({ over, children }: { over: ReactNode; children: ReactNode }) => (
  <>{over}<div style={{ display: over ? "none" : "contents" }}>{children}</div></>
);
