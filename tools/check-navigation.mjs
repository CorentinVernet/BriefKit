#!/usr/bin/env node
/**
 * Navigation test (never deployed).
 *
 *   node tools/check-navigation.mjs
 *
 * Two layers:
 *  1. the route grammar, exhaustively: every shape, and what a mistyped link must
 *     do (fall back to the home page rather than show a half-rendered brief);
 *  2. a real boot in jsdom: the page is loaded with the actual data files, then
 *     driven through the routes. Exactly one view may be visible at any time, and
 *     each route must fill the view it shows.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { JSDOM } from "jsdom";
import { ROOT, Report } from "./lib/load.mjs";

const report = new Report("Navigation");

/* ---------- 1. Route grammar ---------- */

const { parseRoute, routes } = await import("../assets/js/router.js");

const cases = [
  ["#/", "home"],
  ["#", "home"],
  ["", "home"],
  ["#/demo", "brief"],
  ["#/pc", "brief"],
  ["#/demo/start", "start"],
  ["#/demo/step/need", "step"],
  ["#/demo/step/contact", "step"],
  ["#/demo/summary", "summary"],
  // Anything malformed lands on the home page instead of showing a broken brief.
  ["#/Demo", "home"],
  ["#/demo/", "brief"],
  ["#/demo/unknown", "home"],
  ["#/demo/step", "home"],
  ["#/demo/step/", "home"],
  ["#/a/b/c/d", "home"],
  ["#/../etc/passwd", "home"],
  ["#/%2e%2e/", "home"]
];

for (const [hash, expected] of cases) {
  const route = parseRoute(hash);
  if (route.name !== expected) {
    report.error(`parseRoute("${hash}") gave "${route.name}", expected "${expected}"`);
  }
}

const built = {
  home: routes.home(),
  brief: routes.brief("demo"),
  start: routes.start("demo"),
  step: routes.step("demo", "need"),
  summary: routes.summary("demo")
};

const expectedRoutes = {
  home: "#/",
  brief: "#/demo",
  start: "#/demo/start",
  step: "#/demo/step/need",
  summary: "#/demo/summary"
};

for (const [key, value] of Object.entries(expectedRoutes)) {
  if (built[key] !== value) {
    report.error(`routes.${key}() gave "${built[key]}", expected "${value}"`);
  }
  if (parseRoute(value).name !== key) {
    report.error(`route "${value}" does not parse back to "${key}"`);
  }
}

/* ---------- 2. Boot in jsdom ---------- */

const html = await readFile(path.join(ROOT, "index.html"), "utf8");
const dom = new JSDOM(html, {
  url: "https://briefkit.test/",
  runScripts: "outside-only",
  pretendToBeVisual: true
});

dom.window.scrollTo = () => {};
if (!dom.window.matchMedia) {
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
}

/** Serves files from the repository, the way the static server would. */
async function stubFetch(input) {
  const url = new URL(String(input), "https://briefkit.test/");
  const relative = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const full = path.join(ROOT, relative);
  try {
    const body = await readFile(full, "utf8");
    return {
      ok: true,
      status: 200,
      async json() {
        return JSON.parse(body);
      }
    };
  } catch {
    return { ok: false, status: 404, async json() { return null; } };
  }
}

const install = () => {
  const define = (name, value) => {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  };
  define("window", dom.window);
  define("document", dom.window.document);
  define("navigator", dom.window.navigator);
  define("localStorage", dom.window.localStorage);
  define("sessionStorage", dom.window.sessionStorage);
  define("CustomEvent", dom.window.CustomEvent);
  define("Element", dom.window.Element);
  define("Node", dom.window.Node);
  define("HTMLElement", dom.window.HTMLElement);
  define("File", dom.window.File);
  define("Blob", dom.window.Blob);
  define("Event", dom.window.Event);
  define("fetch", stubFetch);
  globalThis.window.fetch = stubFetch;
};

const tick = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

/** @returns {{ name: string, visible: number }} the view currently shown. */
function visibleViews() {
  const names = ["home", "brief", "questionnaire", "summary"];
  const visible = names.filter((name) => {
    const element = dom.window.document.getElementById(`view-${name}`);
    return element && !element.hasAttribute("hidden");
  });
  return { visible: visible.length, names: visible };
}

async function go(hash) {
  dom.window.location.hash = hash;
  await tick(120);
}

try {
  install();
  await import("../assets/js/app.js");
  await tick(200);

  const home = visibleViews();
  if (home.visible !== 1 || home.names[0] !== "home") {
    report.error(`on #/ the visible view(s) are [${home.names.join(", ")}], expected [home]`);
  }

  const cards = dom.window.document.querySelectorAll("#brief-list .brief-card");
  if (cards.length !== 1) {
    report.error(`#/ lists ${cards.length} brief card(s), expected 1`);
  }

  await go("#/demo");
  const brief = visibleViews();
  if (brief.visible !== 1 || brief.names[0] !== "brief") {
    report.error(`on #/demo the visible view(s) are [${brief.names.join(", ")}], expected [brief]`);
  }
  const briefTitle = dom.window.document.getElementById("brief-title")?.textContent ?? "";
  if (!briefTitle.trim()) {
    report.error("#/demo did not fill the brief title");
  }

  await go("#/demo/start");
  const questionnaire = visibleViews();
  if (questionnaire.visible !== 1 || questionnaire.names[0] !== "questionnaire") {
    report.error(
      `on #/demo/start the visible view(s) are [${questionnaire.names.join(", ")}], expected [questionnaire]`
    );
  }
  const firstStep = dom.window.document.getElementById("step-title")?.textContent ?? "";
  if (!firstStep.trim()) {
    report.error("#/demo/start rendered no step title");
  }
  if (dom.window.location.hash !== "#/demo/step/contact") {
    report.error(`#/demo/start must rewrite the address to the first step, got "${dom.window.location.hash}"`);
  }

  await go("#/demo/step/need");
  const needTitle = dom.window.document.getElementById("step-title")?.textContent ?? "";
  if (!needTitle.trim() || needTitle === firstStep) {
    report.error("#/demo/step/need did not render the second step");
  }

  await go("#/demo/summary");
  const summary = visibleViews();
  if (summary.visible !== 1 || summary.names[0] !== "summary") {
    report.error(`on #/demo/summary the visible view(s) are [${summary.names.join(", ")}], expected [summary]`);
  }
  if (!dom.window.document.getElementById("summary-content")?.children.length) {
    report.error("#/demo/summary rendered an empty recap");
  }

  await go("#/does-not-exist/step/nope");
  const fallback = visibleViews();
  if (fallback.visible !== 1 || fallback.names[0] !== "home") {
    report.error(`an unknown route showed [${fallback.names.join(", ")}], expected [home]`);
  }

  /* ---------- 3. A complete journey, validation included ---------- */

  const doc = dom.window.document;
  const submit = () => {
    doc.getElementById("questionnaire-form").dispatchEvent(
      new dom.window.Event("submit", { bubbles: true, cancelable: true })
    );
  };
  const clickById = (id) => {
    const element = doc.getElementById(id);
    if (!element) {
      report.error(`missing control #${id}`);
      return false;
    }
    element.click();
    return true;
  };

  await go("#/demo/step/need");

  // Submitting an empty required step must show an error and stay put.
  submit();
  await tick(80);
  const errorText = doc.querySelector(".field--invalid .field__error")?.textContent ?? "";
  if (!errorText.trim()) {
    report.error("submitting the required step with no answer showed no error message");
  }
  if (!dom.window.location.hash.includes("/step/need")) {
    report.error(`an invalid step must not navigate, hash became "${dom.window.location.hash}"`);
  }

  // Answer it, accept the preset, then walk to the summary.
  clickById("f-need-scope-goal-present");
  await tick(60);
  submit();
  await tick(150);

  if (!dom.window.location.hash.includes("/step/preset")) {
    report.error(`after a valid step the hash is "${dom.window.location.hash}", expected the preset step`);
  }
  clickById("f-preset-choice-preset-minimal");
  await tick(60);
  submit();
  await tick(150);

  submit();
  await tick(150);
  submit();
  await tick(200);

  if (!dom.window.location.hash.endsWith("/summary")) {
    report.error(`the journey ended on "${dom.window.location.hash}", expected the summary`);
  }
  const sections = doc.querySelectorAll("#summary-content .summary__section");
  if (sections.length < 2) {
    report.error(`the recap shows ${sections.length} section(s), expected the answered ones`);
  }
  const recap = doc.getElementById("summary-content")?.textContent ?? "";
  if (!recap.includes("Minimal")) {
    report.error("the recap does not show the chosen preset by name (a raw identifier would be shown instead)");
  }
  if (!recap.includes("Present an activity")) {
    report.error("the recap does not show the option label of the answered question");
  }
} catch (error) {
  report.error(`the jsdom boot failed: ${error.message}`);
}

report.finish(
  `${cases.length} route case(s), one full boot, and one journey from the first step to the recap`
);