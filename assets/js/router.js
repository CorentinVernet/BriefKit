/**
 * Minimal hash router: no dependency, no server configuration.
 *
 * One namespace per brief, so adding a brief never touches this file:
 *
 *   #/                       home, the list of briefs
 *   #/<id>                   the brief's own page
 *   #/<id>/start             resume the brief at its last step
 *   #/<id>/step/<stepId>     one precise step
 *   #/<id>/summary           recap and exports
 *
 * Anything else falls back to the home page, which is also what a mistyped link
 * should do.
 */

const HOME = "#/";
const BRIEF_ID = /^[a-z0-9-]+$/;
const STEP_ID = /^[A-Za-z0-9_-]+$/;

/**
 * @typedef {{ name: "home" }
 *   | { name: "brief", briefId: string }
 *   | { name: "start", briefId: string }
 *   | { name: "step", briefId: string, stepId: string }
 *   | { name: "summary", briefId: string }} Route
 */

/**
 * @param {string} [hash]
 * @returns {Route}
 */
export function parseRoute(hash = window.location.hash || HOME) {
  if (hash === HOME || hash === "#" || hash === "") {
    return { name: "home" };
  }

  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const briefId = parts[0];

  if (!briefId || !BRIEF_ID.test(briefId)) {
    return { name: "home" };
  }
  if (parts.length === 1) {
    return { name: "brief", briefId };
  }

  const section = parts[1];
  if (section === "start" && parts.length === 2) {
    return { name: "start", briefId };
  }
  if (section === "summary" && parts.length === 2) {
    return { name: "summary", briefId };
  }
  if (section === "step" && parts.length === 3 && STEP_ID.test(parts[2])) {
    return { name: "step", briefId, stepId: parts[2] };
  }
  return { name: "home" };
}

/**
 * Calls `onRoute` once at start and on every route change.
 * @param {(route: Route) => void} onRoute
 */
export function initRouter(onRoute) {
  window.addEventListener("hashchange", () => onRoute(parseRoute()));
  onRoute(parseRoute());
}

/** Navigates without reloading the page. */
export function navigate(hash) {
  if (window.location.hash === hash) {
    return;
  }
  window.location.hash = hash;
}

/** Replaces the current route without adding a history entry. */
export function replaceRoute(hash) {
  try {
    window.history.replaceState({}, "", hash);
  } catch {
    window.location.hash = hash;
  }
}

/** Route helpers, so no module ever builds a hash by hand. */
export const routes = {
  home: () => HOME,
  brief: (briefId) => `#/${briefId}`,
  start: (briefId) => `#/${briefId}/start`,
  step: (briefId, stepId) => `#/${briefId}/step/${stepId}`,
  summary: (briefId) => `#/${briefId}/summary`
};