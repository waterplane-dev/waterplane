/**
 * The HTTP API's one table, assembled from the domain tables — what `api.ts`
 * dispatches over, and what `apiroutes.test.mjs` lists (host-architecture.md,
 * "api.ts — the HTTP routes as tables").
 *
 * Exact paths are disjoint, so between them order is not behaviour. What is:
 * the five mounts (inside `SYSTEM_ROUTES`, after the hook sinks, in their
 * order), and the repo scope LAST — whatever it does not match is the
 * caller's 404.
 */
import { listApiRoutes, type ApiEntry } from "./apitable.js";
import { SYSTEM_ROUTES } from "./apisystem.js";
import { HOST_ROUTES } from "./apihost.js";
import { WORKSPACE_ROUTES } from "./apiworkspace.js";
import { WORKSPACE_PROMOTE_ROUTES } from "./apiworkspacepromote.js";
import { NEW_PROJECT_ROUTES } from "./apinewproject.js";
import { SKILLS_HOST_ROUTES } from "./apiskills.js";
import { JOBS_HOST_ROUTES } from "./apijobs.js";
import { DICTATE_ROUTES } from "./apidictate.js";
import { SESSION_ROUTES } from "./apisession.js";
import { STATS_ROUTES } from "./apistats.js";
import { WEEKBURN_ROUTES } from "./apiweekburn.js";
import { AGENT_POINTS_ROUTES } from "./apiagentpoints.js";
import { SETUP_CHECK_ROUTES } from "./apisetupcheck.js";
import { RELAY_ROUTES } from "./apirelay.js";
import { ROUTE_WORDS_ROUTES } from "./apiroutewords.js";
import { REACH_ROUTES } from "./apireach.js";
import { AGENT_COUNT_ROUTES } from "./apiagentcount.js";
import { MACHINE_LOG_ROUTES } from "./apimachinelog.js";
import { PAD_MOVE_ROUTES } from "./apipadmove.js";
import { REPO_SCOPE } from "./apirepofiles.js";

export const API_ROUTES: readonly ApiEntry[] = [...SYSTEM_ROUTES, ...HOST_ROUTES, ...NEW_PROJECT_ROUTES, ...SKILLS_HOST_ROUTES, ...JOBS_HOST_ROUTES, ...DICTATE_ROUTES, ...SESSION_ROUTES, ...STATS_ROUTES, ...WEEKBURN_ROUTES, ...AGENT_POINTS_ROUTES, ...SETUP_CHECK_ROUTES, ...RELAY_ROUTES, ...ROUTE_WORDS_ROUTES, ...REACH_ROUTES, ...AGENT_COUNT_ROUTES, ...MACHINE_LOG_ROUTES, ...WORKSPACE_ROUTES, ...WORKSPACE_PROMOTE_ROUTES, ...PAD_MOVE_ROUTES, REPO_SCOPE];

/** `METHOD pattern` / `MOUNT name`, in table order, the repo scope expanded. */
export const listRoutes = (): string[] => listApiRoutes(API_ROUTES);
