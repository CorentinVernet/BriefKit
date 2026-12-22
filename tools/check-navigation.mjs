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
import { JSDOM, VirtualConsole } from "jsdom";
import { ROOT, Report } from "./lib/load.mjs";

const report = new Report("Navigation");

/* ---------- 1. Route grammar ---------- */

const { parseRoute, routes } = await import("../assets/js/router.js");
const { forgetContact, loadContact } = await import("../assets/js/store.js");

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

const { lostCharacters } = await import("../assets/js/pdf.js");
const frenchAmount = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0
}).format(1750);
if (lostCharacters([frenchAmount, "1\u202F750\u202F€", "1\u2009750\u2009€"]).length > 0) {
  report.error("French narrow no-break spaces are still reported as lost in the PDF");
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

// The PC step split migrates the old "customize" answer paths.
const { migrateProgress } = await import("../assets/js/migrate.js");
const oldPc = {
  schemaVersion: 1,
  answers: {
    "contact.identity.fullName": { value: "Camille" },
    "customize.performance.cpuLevel": { value: "high" },
    "customize.storage.storageType": { value: "ssd" },
    "customize.cooling.coolingLevel": { value: "quiet" },
    "customize.case.caseSize": { value: "mid" },
    "customize.connectivity.wireless": { value: ["wifi"] },
    "customize.software.osSystem": { value: "win11" }
  }
};
const migratedPc = migrateProgress("pc", oldPc, 2);
if (!migratedPc.compatible) {
  report.error("the PC v1 to v2 migration was reported as incompatible");
}
const expectedPcAnswers = {
  "performance.performance.cpuLevel": "high",
  "performance.storage.storageType": "ssd",
  "case.cooling.coolingLevel": "quiet",
  "case.case.caseSize": "mid",
  "connectivity.connectivity.wireless": ["wifi"],
  "software.software.osSystem": "win11"
};
for (const [path, value] of Object.entries(expectedPcAnswers)) {
  const actual = migratedPc.answers[path]?.value;
  if (JSON.stringify(actual) !== JSON.stringify(value)) {
    report.error(`PC migration did not map "${path}" correctly`);
  }
}
if (Object.keys(migratedPc.answers).some((path) => path.startsWith("customize."))) {
  report.error("the PC migration left a customize.* answer behind");
}

/* ---------- 2. Boot in jsdom ---------- */

const html = await readFile(path.join(ROOT, "index.html"), "utf8");
const virtualConsole = new VirtualConsole();
virtualConsole.on("jsdomError", (error) => {
  // jsdom has no canvas implementation; the mockup editor's fallback path is
  // what the static test exercises, and the browser session covers the drawing.
  if (String(error?.message ?? "").includes("HTMLCanvasElement")) {
    return;
  }
  console.error(error);
});
virtualConsole.on("error", (...args) => console.error(...args));
virtualConsole.on("warn", (...args) => console.warn(...args));
const dom = new JSDOM(html, {
  url: "https://briefkit.test/",
  runScripts: "outside-only",
  pretendToBeVisual: true,
  virtualConsole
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
  const doc = dom.window.document;

  const home = visibleViews();
  if (home.visible !== 1 || home.names[0] !== "home") {
    report.error(`on #/ the visible view(s) are [${home.names.join(", ")}], expected [home]`);
  }

  const cards = [...doc.querySelectorAll("#brief-list .brief-card")];
  if (cards.length !== 2) {
    report.error(`#/ lists ${cards.length} brief card(s), expected 2 active briefs`);
  }
  const cardLinks = cards.map((card) => card.querySelector("a")?.getAttribute("href"));
  for (const expected of ["#/website", "#/pc"]) {
    if (!cardLinks.includes(expected)) {
      report.error(`#/ does not offer the brief "${expected}"`);
    }
  }

  // The skip link moves focus to <main> and must not be routed as "#main".
  const skipLink = doc.querySelector(".skip-link");
  const skipHash = dom.window.location.hash;
  skipLink.click();
  await tick(20);
  if (dom.window.location.hash !== skipHash) {
    report.error(`the skip link changed the hash to "${dom.window.location.hash}"`);
  }
  if (doc.activeElement !== doc.getElementById("main")) {
    report.error("the skip link did not move focus to the main content");
  }

  // The wrong preference key written by an older version must disappear from
  // both contact envelopes when they are read.
  const legacyContact = {
    v: 1,
    savedAt: new Date().toISOString(),
    remember: false,
    answers: { "contact.identity.undefined": { value: true } }
  };
  dom.window.localStorage.setItem("briefkit.contact", JSON.stringify(legacyContact));
  dom.window.sessionStorage.setItem("briefkit.contact", JSON.stringify({ ...legacyContact, remember: true }));
  loadContact();
  for (const [label, storage] of [
    ["localStorage", dom.window.localStorage],
    ["sessionStorage", dom.window.sessionStorage]
  ]) {
    const envelope = storage.getItem("briefkit.contact");
    const answers = envelope ? JSON.parse(envelope).answers ?? {} : {};
    if (Object.prototype.hasOwnProperty.call(answers, "contact.identity.undefined")) {
      report.error(`loadContact did not remove contact.identity.undefined from ${label}`);
    }
  }
  forgetContact();

  // "Forget my contact details" must work before any brief has been opened.
  const contactEnvelope = (answers) => ({
    v: 1,
    savedAt: new Date().toISOString(),
    remember: true,
    answers
  });
  dom.window.localStorage.setItem(
    "briefkit.contact",
    JSON.stringify(contactEnvelope({ "contact.identity.fullName": { value: "Local Contact" } }))
  );
  dom.window.sessionStorage.setItem(
    "briefkit.contact",
    JSON.stringify(contactEnvelope({ "contact.identity.email": { value: "session@example.com" } }))
  );
  const originalConfirm = dom.window.confirm;
  dom.window.confirm = () => true;
  doc.getElementById("forget-contact").click();
  await tick(120);
  dom.window.confirm = originalConfirm;
  if (
    dom.window.localStorage.getItem("briefkit.contact") !== null ||
    dom.window.sessionStorage.getItem("briefkit.contact") !== null
  ) {
    report.error("Forget my contact details did not clear both stores without an open questionnaire");
  }

  await go("#/website");
  const brief = visibleViews();
  if (brief.visible !== 1 || brief.names[0] !== "brief") {
    report.error(`on #/website the visible view(s) are [${brief.names.join(", ")}], expected [brief]`);
  }
  const briefTitle = doc.getElementById("brief-title")?.textContent ?? "";
  if (!briefTitle.trim()) {
    report.error("#/website did not fill the brief title");
  }

  await go("#/website/start");
  const questionnaire = visibleViews();
  if (questionnaire.visible !== 1 || questionnaire.names[0] !== "questionnaire") {
    report.error(
      `on #/website/start the visible view(s) are [${questionnaire.names.join(", ")}], expected [questionnaire]`
    );
  }
  const firstStep = doc.getElementById("step-title")?.textContent ?? "";
  if (!firstStep.trim()) {
    report.error("#/website/start rendered no step title");
  }
  if (dom.window.location.hash !== "#/website/step/contact") {
    report.error(`#/website/start must rewrite the address to the first step, got "${dom.window.location.hash}"`);
  }
  const contactSection = doc.querySelector('.field[data-path="contact.identity.email"]')?.closest(".step__section");
  const contactPairNotice = [...(contactSection?.querySelectorAll(".notice") ?? [])].find((notice) =>
    notice.textContent.includes("Email or phone: at least one of the two.")
  );
  const emailField = doc.querySelector('.field[data-path="contact.identity.email"]');
  if (
    !contactPairNotice ||
    !emailField ||
    !(contactPairNotice.compareDocumentPosition(emailField) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING)
  ) {
    report.error("the email-or-phone notice is not above the email and phone fields");
  }
  const navToggle = doc.querySelector("#step-nav .step-nav__toggle");
  if (
    !navToggle ||
    navToggle.getAttribute("aria-expanded") !== "false" ||
    navToggle.getAttribute("aria-controls") !== "step-nav-list" ||
    !doc.getElementById("step-nav-list")
  ) {
    report.error("the step menu toggle does not control its list correctly");
  }
  navToggle?.click();
  await tick(20);
  if (navToggle?.getAttribute("aria-expanded") !== "true") {
    report.error("the step menu toggle did not open");
  }
  doc.querySelector('#step-nav a[href="#/website/step/contact"]')?.click();
  await tick(20);
  if (navToggle?.getAttribute("aria-expanded") !== "false") {
    report.error("the step menu did not close after choosing a step");
  }
  const siteNavLinks = [...doc.querySelectorAll("#step-nav a")];
  const siteCurrent = [...doc.querySelectorAll('#step-nav [aria-current="step"]')];
  if (siteNavLinks.length !== 9) {
    report.error(`the website step list shows ${siteNavLinks.length} link(s), expected 9`);
  }
  if (siteCurrent.length !== 1 || siteCurrent[0].getAttribute("href") !== "#/website/step/contact") {
    report.error("the step list does not mark the current contact step with aria-current");
  }

  await go("#/website/step/project");
  const secondStep = doc.getElementById("step-title")?.textContent ?? "";
  if (!secondStep.trim() || secondStep === firstStep) {
    report.error("#/website/step/project did not render the second step");
  }
  const projectCurrent = doc.querySelector('#step-nav [aria-current="step"]');
  if (projectCurrent?.getAttribute("href") !== "#/website/step/project") {
    report.error("the step list does not follow navigation to the project step");
  }
  doc.querySelector('#step-nav a[href="#/website/step/contact"]')?.click();
  await tick(120);
  if (!dom.window.location.hash.includes("/step/contact")) {
    report.error("clicking a step in the step list did not navigate");
  }
  await go("#/website/step/project");
  const projectDescription = doc.getElementById("f-project-context-description");
  if (!projectDescription) {
    report.error("the project description field is missing");
  } else {
    projectDescription.value = "Un projet à décrire";
    projectDescription.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  }

  // The optional mockup step must render its editor in the static test too.
  await go("#/website/step/mockup");
  if (!doc.getElementById("f-mockup-choice-create")) {
    report.error("#/website/step/mockup did not render the mockup activation control");
  }
  if (!doc.querySelector(".mockup-editor")) {
    report.error("#/website/step/mockup did not render the mockup editor");
  }
  if (doc.querySelector("#step-content .help-toggle")) {
    report.error("the mockup step still shows help buttons");
  }
  if (
    !doc.querySelector('.field[data-path="mockup.choice.create"] .field__help-inline') ||
    !doc.querySelector('.field[data-path="mockup.builder.design"] .field__help-inline')
  ) {
    report.error("the mockup step does not show both help texts inline");
  }

  // A language change must re-render the visible step and load the brief's
  // bundle for the new language, not only the shared bundle.
  const switchLanguage = async (code, expectedTitle) => {
    const select = doc.getElementById("language-select");
    if (!select) {
      return false;
    }
    select.value = code;
    select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    const started = Date.now();
    while (Date.now() - started < 2500) {
      if ((doc.getElementById("step-title")?.textContent ?? "") === expectedTitle) {
        return true;
      }
      await tick(50);
    }
    return false;
  };
  if (!(await switchLanguage("fr", "Maquette (facultatif)"))) {
    report.error("the questionnaire step did not follow a language change to French");
  }
  if (!(await switchLanguage("en", "Mockup (optional)"))) {
    report.error("the questionnaire step did not follow a language change back to English");
  }

  // The shared schedule lists must follow the questionnaire's documented order.
  await go("#/website/step/schedule");
  const valuesFor = (path) =>
    [...doc.querySelectorAll(`.field[data-path="${path}"] input[type="radio"]`)].map((input) => input.value);
  const expectedValues = [
    ["schedule.money.monthly", ["0-10", "10-30", "30-75", "75-150", "150+"]],
    ["schedule.money.flexibility", ["fixed", "little", "flexible"]],
    ["schedule.timing.urgency", ["asap", "3months", "6months", "later"]]
  ];
  for (const [path, expected] of expectedValues) {
    const actual = valuesFor(path);
    if (actual.join(",") !== expected.join(",")) {
      report.error(`"${path}" is displayed as [${actual.join(", ")}], expected [${expected.join(", ")}]`);
    }
  }

  await go("#/website/summary");
  const summary = visibleViews();
  if (summary.visible !== 1 || summary.names[0] !== "summary") {
    report.error(`on #/website/summary the visible view(s) are [${summary.names.join(", ")}], expected [summary]`);
  }
  if (!doc.getElementById("summary-content")?.children.length) {
    report.error("#/website/summary rendered an empty recap");
  }
  const websiteMissing = doc.querySelector("#summary-content .summary__missing");
  if (!websiteMissing) {
    report.error("the incomplete website recap does not list the missing answers");
  }
  if (!doc.querySelector("#summary-content .summary__section")) {
    report.error("the incomplete website recap hides the filled sections");
  }
  const websiteExports = [...doc.querySelectorAll("#summary-actions [data-export]")];
  if (websiteExports.length !== 5 || websiteExports.some((button) => !button.disabled)) {
    report.error("the incomplete website recap does not disable every export");
  }
  const firstMissingLink = websiteMissing?.querySelector(".summary__missing-link");
  const expectedMissingHref = firstMissingLink?.getAttribute("href");
  if (!firstMissingLink || !expectedMissingHref) {
    report.error("the missing-answer list has no link to a field");
  } else {
    firstMissingLink.click();
    await tick(150);
    if (dom.window.location.hash !== expectedMissingHref) {
      report.error(`the missing-field link navigated to "${dom.window.location.hash}", expected "${expectedMissingHref}"`);
    }
    if (doc.activeElement?.id !== "f-contact-identity-fullName") {
      report.error(`the missing-field link did not focus the name field: ${doc.activeElement?.id}`);
    }
    await go("#/website/summary");
  }

  // The shop section appears for a shop page, the "sell online" goal, or the
  // online-payment feature.
  await go("#/website/step/pages");
  const shopVisible = () => {
    const wrapper = doc.querySelector('.field[data-path="pages.shop.productCount"]')?.closest(".section-wrapper");
    return Boolean(wrapper && !wrapper.hidden);
  };
  if (shopVisible()) {
    report.error("the shop section should start hidden when no shop trigger is checked");
  }
  doc.getElementById("f-pages-structure-pages-shop")?.click();
  await tick(80);
  if (!shopVisible()) {
    report.error("the shop section did not appear for a Shop page");
  }
  doc.getElementById("f-pages-structure-pages-shop")?.click();
  await tick(80);

  await go("#/website/step/project");
  doc.getElementById("f-project-context-goals-sell")?.click();
  await tick(80);
  await go("#/website/step/pages");
  if (!shopVisible()) {
    report.error("the shop section did not appear for the Sell online goal");
  }
  await go("#/website/step/project");
  doc.getElementById("f-project-context-goals-sell")?.click();
  await tick(80);
  await go("#/website/step/pages");

  // A required checkbox group has no native "required" on each checkbox: the
  // legend must announce it, and the fieldset must not carry aria-required.
  doc.getElementById("f-pages-features-features-payment")?.click();
  await tick(100);
  if (!shopVisible()) {
    report.error("the shop section did not appear for online payment");
  }
  const paymentGroup = doc.querySelector('.field[data-path="pages.shop.paymentMethods"] fieldset');
  const paymentLegend = paymentGroup?.querySelector("legend");
  const hiddenRequired = paymentLegend?.querySelector(".visually-hidden");
  if (!paymentGroup || paymentGroup.hasAttribute("aria-required")) {
    report.error("the required checkbox group should not carry aria-required on its fieldset");
  }
  if (!hiddenRequired || hiddenRequired.textContent.trim() !== "Required" || hiddenRequired.hasAttribute("aria-hidden")) {
    report.error("the required checkbox group legend should announce Required");
  }
  doc.getElementById("f-pages-features-features-payment")?.click();
  await tick(80);
  if (shopVisible()) {
    report.error("the shop section stayed visible after all shop triggers were unchecked");
  }

  await go("#/pc");
  if (visibleViews().names[0] !== "brief" || !(doc.getElementById("brief-title")?.textContent ?? "").trim()) {
    report.error("#/pc did not render the PC brief page");
  }
  await go("#/pc/start");
  if (!dom.window.location.hash.startsWith("#/pc/step/")) {
    report.error(`#/pc/start did not open the PC questionnaire, hash is "${dom.window.location.hash}"`);
  }

  await go("#/does-not-exist/step/nope");
  const fallback = visibleViews();
  if (fallback.visible !== 1 || fallback.names[0] !== "home") {
    report.error(`an unknown route showed [${fallback.names.join(", ")}], expected [home]`);
  }

  /* ---------- 3. A complete journey, validation included ---------- */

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
  const fill = (id, value) => {
    const element = doc.getElementById(id);
    if (!element) {
      report.error(`missing control #${id}`);
      return false;
    }
    element.value = value;
    element.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    return true;
  };

  await go("#/pc/step/contact");

  const assertHelp = async (fieldPath) => {
    const field = doc.querySelector(`.field[data-path="${fieldPath}"]`);
    const toggle = field?.querySelector(".help-toggle");
    const panel = field?.querySelector(".help-panel");
    if (!toggle || !panel || toggle.getAttribute("aria-expanded") !== "false" || !panel.hidden) {
      report.error(`the help panel for "${fieldPath}" does not start closed and controlled`);
      return;
    }
    if (toggle.getAttribute("aria-controls") !== panel.id) {
      report.error(`the help toggle for "${fieldPath}" does not control its panel`);
    }
    if (toggle.closest("label, legend")) {
      report.error(`the help toggle for "${fieldPath}" is still inside a label or legend`);
    }
    if (!toggle.parentElement?.classList.contains("field__tail")) {
      report.error(`the help toggle for "${fieldPath}" is not kept with the last word`);
    }
    if (!(toggle.getAttribute("aria-label") ?? "").startsWith("Help: ")) {
      report.error(`the help toggle for "${fieldPath}" has no question-specific accessible name`);
    }
    toggle.click();
    await tick(20);
    if (toggle.getAttribute("aria-expanded") !== "true" || panel.hidden) {
      report.error(`the help panel for "${fieldPath}" did not open`);
    }
    toggle.click();
    await tick(20);
    if (toggle.getAttribute("aria-expanded") !== "false" || !panel.hidden) {
      report.error(`the help panel for "${fieldPath}" did not close`);
    }
  };
  await assertHelp("contact.identity.availability");
  await assertHelp("contact.identity.rememberContact");
  if (doc.querySelector("details.help")) {
    report.error("the old details-based help panel is still rendered");
  }

  // Submitting an empty required step must show an error and stay put.
  submit();
  await tick(80);
  const errorText = doc.querySelector(".field--invalid .field__error")?.textContent ?? "";
  if (!errorText.trim()) {
    report.error("submitting the required step with no answer showed no error message");
  }
  if (!dom.window.location.hash.includes("/step/contact")) {
    report.error(`an invalid step must not navigate, hash became "${dom.window.location.hash}"`);
  }

  fill("f-contact-identity-fullName", "Camille Martin");
  fill("f-contact-identity-email", "camille@example.com");
  clickById("f-contact-identity-rememberContact");
  await tick(350);
  const savedContact = JSON.parse(dom.window.localStorage.getItem("briefkit.contact") ?? "null");
  if (!savedContact?.remember || savedContact.answers?.["contact.identity.rememberContact"]?.value !== true) {
    report.error("Remember my contact details was not saved under contact.identity.rememberContact");
  }
  if (
    savedContact?.answers &&
    Object.prototype.hasOwnProperty.call(savedContact.answers, "contact.identity.undefined")
  ) {
    report.error("The legacy contact.identity.undefined key was stored with the remembered contact");
  }

  // The draft is opt-in, contains no contact details, stores its own choice,
  // and unchecking it deletes it.
  const keepDraft = doc.getElementById("f-contact-identity-keepDraft");
  if (!keepDraft || keepDraft.checked || dom.window.localStorage.getItem("briefkit.draft.pc") !== null) {
    report.error("the keep-draft option must start unchecked without a stored draft");
  }
  clickById("f-contact-identity-keepDraft");
  await tick(350);
  const draft = JSON.parse(dom.window.localStorage.getItem("briefkit.draft.pc") ?? "null");
  if (!draft || draft.answers?.["contact.identity.keepDraft"]?.value !== true) {
    report.error("the keep-draft choice was not stored with the draft");
  }
  const draftContactKeys = Object.keys(draft?.answers ?? {}).filter(
    (path) => path.startsWith("contact.identity.") && path !== "contact.identity.keepDraft"
  );
  if (draftContactKeys.length > 0) {
    report.error(`the draft contains contact answers: ${draftContactKeys.join(", ")}`);
  }
  const contactAfterDraft = JSON.parse(dom.window.localStorage.getItem("briefkit.contact") ?? "null");
  if (contactAfterDraft?.answers && "contact.identity.keepDraft" in contactAfterDraft.answers) {
    report.error("the keep-draft choice was stored with the contact details");
  }
  const { BriefSession } = await import("../assets/js/questionnaire.js");
  const draftSession = new BriefSession("pc", {});
  await draftSession.load();
  if (!draftSession.keepDraft() || draftSession.answers["contact.identity.keepDraft"]?.value !== true) {
    report.error("the saved draft was not restored as a kept draft");
  }
  clickById("f-contact-identity-keepDraft");
  await tick(350);
  if (dom.window.localStorage.getItem("briefkit.draft.pc") !== null) {
    report.error("unchecking keep-draft did not delete the draft");
  }
  submit();
  await tick(150);

  if (!dom.window.location.hash.includes("/step/usage")) {
    report.error(`after the contact step the hash is "${dom.window.location.hash}", expected the usage step`);
  }

  // A required radio group must block an empty step.
  submit();
  await tick(80);
  if (!dom.window.location.hash.includes("/step/usage")) {
    report.error(`an empty required usage step must not navigate, hash became "${dom.window.location.hash}"`);
  }
  await assertHelp("usage.usage.primary");
  const stepHelpButtons = [...doc.querySelectorAll("#step-content .field[data-path] .help-toggle")];
  const stepHelpNames = stepHelpButtons.map((button) => button.getAttribute("aria-label"));
  if (new Set(stepHelpNames).size !== stepHelpNames.length) {
    report.error("some help buttons on the step share the same accessible name");
  }
  if (doc.querySelector("#step-content legend .help-toggle")) {
    report.error("a help button is still inside a legend");
  }
  const { renderField } = await import("../assets/js/fields.js");
  const probeAnswer = { value: "" };
  const probe = renderField(
    {
      id: "probe",
      type: "text",
      labelKey: "steps.contact.availability",
      unknownAllowed: true
    },
    "probe.section.text",
    { get: () => probeAnswer, set: (patch) => Object.assign(probeAnswer, patch) },
    {}
  );
  doc.body.append(probe);
  const probeRow = probe.querySelector(".field__control-row");
  const probeUnknown = probe.querySelector('input[type="checkbox"]');
  const probeInput = probe.querySelector('input[type="text"]');
  if (!probeRow || !probeUnknown || !probeInput || !probeRow.contains(probeUnknown) || !probeRow.contains(probeInput)) {
    report.error('"I don\'t know" is not on the same line as a text input');
  }
  probe.remove();
  const primaryGroup = doc.querySelector('.field[data-path="usage.usage.primary"] fieldset');
  if (!primaryGroup || primaryGroup.hasAttribute("aria-required")) {
    report.error("the required radio group should not carry aria-required on its fieldset");
  }
  const primaryRadios = [...(primaryGroup?.querySelectorAll('input[type="radio"]') ?? [])];
  if (primaryRadios.length === 0 || !primaryRadios.every((radio) => radio.hasAttribute("required"))) {
    report.error("the radios of a required group should carry the required attribute");
  }
  clickById("f-usage-usage-primary-gaming");
  await tick(60);
  const resolutionOptions = doc.querySelector('.field[data-path="usage.usage.gamingResolution"] .field__options');
  const resolutionUnknown = doc.getElementById("f-usage-usage-gamingResolution-unknown");
  if (
    !resolutionOptions ||
    resolutionUnknown?.closest(".field__options") !== resolutionOptions ||
    resolutionOptions.lastElementChild !== resolutionUnknown?.closest("label")
  ) {
    report.error('"I don\'t know" is not the last option of the radio group');
  }
  // The generic "I don't know" is the only mechanism left on this optional field.
  clickById("f-usage-usage-gamingResolution-unknown");
  await tick(60);
  submit();
  await tick(150);

  if (!dom.window.location.hash.includes("/step/preset")) {
    report.error(`after the usage step the hash is "${dom.window.location.hash}", expected the preset step`);
  }
  clickById("f-preset-choice-preset-office");
  await tick(60);
  submit();
  await tick(150);

  // Performance/storage, case/cooling, connectivity, software, peripherals,
  // schedule and remarks have no required answer.
  for (const expected of ["case", "connectivity", "software", "peripherals", "schedule"]) {
    submit();
    await tick(150);
    if (!dom.window.location.hash.endsWith(`/step/${expected}`)) {
      report.error(`the PC journey ended on "${dom.window.location.hash}", expected step "${expected}"`);
    }
    if (expected === "software") {
      const win10 = doc.getElementById("f-software-software-osSystem-win10");
      const win10Label = win10?.closest("label")?.querySelector(".option__text")?.textContent ?? "";
      if (!win10Label.includes("standard support ended")) {
        report.error(`Windows 10 does not mention the end of standard support: "${win10Label}"`);
      }
    }
  }
  const monthlyField = doc.querySelector('.field[data-path="schedule.money.monthly"]');
  if (!monthlyField?.hidden) {
    report.error("the PC budget still displays the monthly budget");
  }
  const amountInput = doc.getElementById("f-schedule-money-amount");
  const amountRange = doc.getElementById("f-schedule-money-amount-range");
  const noMaximum = doc.getElementById("f-schedule-money-amount-nomax");
  for (const input of [amountInput, amountRange]) {
    if (!input || input.min !== "300" || input.max !== "5000" || input.step !== "50") {
      report.error("the PC budget slider is not 300 to 5000 by 50");
    }
  }
  if (!noMaximum) {
    report.error("the PC budget has no No maximum option");
  }
  for (const path of ["schedule.timing.targetDate", "schedule.timing.urgency", "schedule.money.flexibility"]) {
    if (doc.querySelector(`.field[data-path="${path}"]`)?.hidden !== false) {
      report.error(`the PC budget hid the field "${path}"`);
    }
  }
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
  if (doc.querySelector("#summary-content .summary__missing")) {
    report.error("the complete PC recap still lists missing answers");
  }
  const pcExports = [...doc.querySelectorAll("#summary-actions [data-export]")];
  if (pcExports.length !== 5 || pcExports.some((button) => button.disabled)) {
    report.error("the complete PC recap did not re-enable every export");
  }
  const recap = doc.getElementById("summary-content")?.textContent ?? "";
  if (!recap.includes("Office and internet")) {
    report.error("the recap does not show the chosen preset by name (a raw identifier would be shown instead)");
  }
  if (!recap.includes("Gaming")) {
    report.error("the recap does not show the option label of the answered question");
  }
  if (!recap.includes("Points to define with the provider")) {
    report.error('the recap does not collect the "I don\'t know" answer in the open points section');
  }

  // The recap must follow a language change too, using the brief's new bundle.
  const switchLanguageOnSummary = async (code, expectedTitle) => {
    const select = doc.getElementById("language-select");
    if (!select) {
      return false;
    }
    select.value = code;
    select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    const started = Date.now();
    while (Date.now() - started < 2500) {
      if ((doc.querySelector(".summary__title")?.textContent ?? "") === expectedTitle) {
        return true;
      }
      await tick(50);
    }
    return false;
  };
  if (!(await switchLanguageOnSummary("fr", "Cahier des charges — PC fixe"))) {
    report.error("the recap did not follow a language change to French");
  }
  if (!(await switchLanguageOnSummary("en", "PC build brief"))) {
    report.error("the recap did not follow a language change back to English");
  }

  // Forgetting contact details while the recap is visible must repaint that
  // recap, not the hidden questionnaire step.
  const recapBeforeForget = doc.getElementById("summary-content")?.textContent ?? "";
  if (!recapBeforeForget.includes("Camille Martin") || !recapBeforeForget.includes("camille@example.com")) {
    report.error("the recap does not show the contact details before forgetting them");
  }
  const recapConfirmOriginal = dom.window.confirm;
  dom.window.confirm = () => true;
  doc.getElementById("summary-forget")?.click();
  await tick(200);
  dom.window.confirm = recapConfirmOriginal;
  const afterForget = visibleViews();
  if (afterForget.visible !== 1 || afterForget.names[0] !== "summary") {
    report.error(`forgetting contact details changed the visible view to [${afterForget.names.join(", ")}]`);
  }
  const recapAfterForget = doc.getElementById("summary-content")?.textContent ?? "";
  if (recapAfterForget.includes("Camille Martin") || recapAfterForget.includes("camille@example.com")) {
    report.error("the visible recap still shows contact details after forgetting them");
  }
  if (
    dom.window.localStorage.getItem("briefkit.contact") !== null ||
    dom.window.sessionStorage.getItem("briefkit.contact") !== null
  ) {
    report.error("forgetting contact details from the recap left a contact store behind");
  }

  // Delete my data also removes an optional draft.
  dom.window.localStorage.setItem(
    "briefkit.draft.pc",
    JSON.stringify({
      v: 1,
      savedAt: new Date().toISOString(),
      schemaVersion: 2,
      currentStepId: "contact",
      answers: { "contact.identity.keepDraft": { value: true } }
    })
  );
  const clearConfirmOriginal = dom.window.confirm;
  dom.window.confirm = () => true;
  doc.getElementById("summary-clear")?.click();
  await tick(200);
  dom.window.confirm = clearConfirmOriginal;
  if (dom.window.localStorage.getItem("briefkit.draft.pc") !== null) {
    report.error("Delete my data did not remove the optional draft");
  }
  const afterClear = visibleViews();
  if (afterClear.visible !== 1 || afterClear.names[0] !== "home") {
    report.error(`Delete my data did not return to the home page: [${afterClear.names.join(", ")}]`);
  }
} catch (error) {
  report.error(`the jsdom boot failed: ${error.message}`);
}

report.finish(
  `${cases.length} route case(s), one full boot, and one journey from the first step to the recap`
);
