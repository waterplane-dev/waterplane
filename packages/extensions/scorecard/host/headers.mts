/** The request headers of the two public APIs this extension reads (one place, not three). */
import { BRAND } from "@waterplane/shared";

const UA = `${BRAND.slug}-scorecard`;
export const GITHUB_HEADERS = { accept: "application/vnd.github+json", "user-agent": UA };
export const SCORECARD_HEADERS = { accept: "application/json", "user-agent": UA };
