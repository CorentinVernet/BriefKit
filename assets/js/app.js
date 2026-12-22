/**
 * Entry point.
 *
 * Owns the four views (home, brief page, questionnaire, summary), the hash
 * router, the theme switch, the two confirmation dialogs and the footer actions.
 * The questionnaire itself lives in questionnaire.js; nothing here knows a field
 * or a brief by name.
 */

import { loadSite, SITE } from "./site.js";
import {
  initI18n,
  t,
  getActiveLanguage,
  applyTranslations,
  announceLanguageChange,
  loadBrief,
  clearActiveBrief,
  LANGUAGE_CHANGE_EVENT
} from "./i18n.js";
import { initThemeToggle, getActiveTheme } from "./theme.js";
import { initRouter, parseRoute, navigate, replaceRoute, routes } from "./router.js";
import { loadActiveBriefs, findBrief, briefStepCount } from "./briefs.js";
import { clearAllData, forgetContact } from "./store.js";
import { initSkipLink } from "./skip-link.js";
import { BriefSession } from "./questionnaire.js";
import { createElement } from "./fields.js";

const VIEWS = ["home", "brief", "questionnaire", "summary"];

const dom = {};
/** @type {BriefSession | null} */
let session = null;
let currentBriefId = null;
let stopSessionLanguage = null;
let confirmation = null;

function cacheDom() {
  dom.home = document.getElementById("view-home");
  dom.brief = document.getElementById("view-brief");
  dom.questionnaire = document.getElementById("view-questionnaire");
  dom.summary = document.getElementById("view-summary");

  dom.briefList = document.getElementById("brief-list");
  dom.briefTitle = document.getElementById("brief-title");
  dom.briefSubtitle = document.getElementById("brief-subtitle");
  dom.briefDescription = document.getElementById("brief-description");
  dom.briefMeta = document.getElementById("brief-meta");
  dom.briefStart = document.getElementById("brief-start");
  dom.briefBack = document.getElementById("brief-back");

  dom.content = document.getElementById("step-content");
  dom.form = document.getElementById("questionnaire-form");
  dom.progressBar = document.getElementById("progress-bar");
  dom.progressText = document.getElementById("progress-text");
  dom.stepNav = document.getElementById("step-nav");
  dom.prev = document.getElementById("btn-prev");
  dom.next = document.getElementById("btn-next");
  dom.announcer = document.getElementById("step-announcer");
  dom.requiredNote = document.querySelector(".required-note");

  dom.summaryContent = document.getElementById("summary-content");
  dom.summaryActions = document.getElementById("summary-actions");
  dom.pdfWarning = document.getElementById("pdf-warning");
  dom.download = document.getElementById("summary-download");
  dom.share = document.getElementById("summary-share");
  dom.print = document.getElementById("summary-print");
  dom.email = document.getElementById("summary-email");
  dom.copy = document.getElementById("summary-copy");
  dom.forget = document.getElementById("summary-forget");
  dom.clear = document.getElementById("summary-clear");

  dom.clearFooter = document.getElementById("clear-data");
  dom.forgetFooter = document.getElementById("forget-contact");
  dom.dialog = document.getElementById("confirm-dialog");
  dom.dialogTitle = document.getElementById("confirm-title");
  dom.dialogMessage = document.getElementById("confirm-message");
}

/* ---------- Views ---------- */

function showView(name) {
  const nodes = { home: dom.home, brief: dom.brief, questionnaire: dom.questionnaire, summary: dom.summary };
  for (const view of VIEWS) {
    const element = nodes[view];
    if (!element) {
      continue;
    }
    if (view === name) {
      element.removeAttribute("hidden");
    } else {
      element.setAttribute("hidden", "");
    }
  }
}

/* ---------- Home ---------- */

async function renderHome() {
  showView("home");
  clearActiveBrief();
  document.title = t("meta.title");

  const language = getActiveLanguage();
  const briefs = await loadActiveBriefs();
  const list = dom.briefList;
  list.replaceChildren();

  if (briefs.length === 0) {
    list.append(createElement("li", { class: "notice", text: t("home.noBriefs") }));
    return;
  }

  for (const brief of briefs) {
    const name = brief.names?.[language] ?? brief.names?.en ?? brief.id;
    const summary = brief.summaries?.[language] ?? brief.summaries?.en ?? "";
    const meta = [
      brief.minutes ? t("brief.duration", { minutes: brief.minutes }) : null
    ].filter(Boolean);

    list.append(
      createElement("li", { class: "brief-card" }, [
        createElement("h2", { class: "brief-card__title" }, [
          createElement("a", { class: "brief-card__link", href: routes.brief(brief.id), text: name })
        ]),
        createElement("p", { class: "brief-card__summary", text: summary }),
        meta.length > 0 ? createElement("p", { class: "brief-card__meta", text: meta.join(" · ") }) : null,
        createElement("p", { class: "brief-card__actions" }, [
          createElement("a", {
            class: "button button--primary button--small",
            href: routes.brief(brief.id),
            text: t("home.briefCta")
          })
        ])
      ])
    );
  }
}

/* ---------- Brief page ---------- */

async function renderBriefPage(briefId) {
  const entry = await findBrief(briefId);
  if (!entry || entry.status !== "active") {
    navigate(routes.home());
    return;
  }

  showView("brief");
  await loadBrief(briefId);

  const language = getActiveLanguage();
  const name = entry.names?.[language] ?? entry.names?.en ?? briefId;
  const summary = entry.summaries?.[language] ?? entry.summaries?.en ?? "";
  const steps = await briefStepCount(briefId);

  dom.briefTitle.textContent = name;
  dom.briefSubtitle.textContent = t("brief.subtitle");
  dom.briefDescription.textContent = t("brief.description") || summary;
  dom.briefMeta.textContent = [t("brief.duration", { minutes: entry.minutes ?? 5 }), t("brief.steps", { count: steps })].join(" · ");
  dom.briefStart.href = routes.start(briefId);
  dom.briefStart.textContent = t("brief.startCta");
  document.title = `${name} · ${SITE.name}`;
  dom.briefTitle.focus?.({ preventScroll: true });
}

/* ---------- Questionnaire ---------- */

async function ensureSession(briefId) {
  if (session && currentBriefId === briefId) {
    await loadBrief(briefId);
    return session;
  }
  if (session) {
    stopSessionLanguage?.();
    stopSessionLanguage = null;
    session = null;
  }
  await loadBrief(briefId);
  session = new BriefSession(briefId, {
    content: dom.content,
    progressBar: dom.progressBar,
    progressText: dom.progressText,
    stepNav: dom.stepNav,
    prev: dom.prev,
    next: dom.next,
    announcer: dom.announcer,
    summaryContent: dom.summaryContent,
    summaryActions: dom.summaryActions,
    pdfWarning: dom.pdfWarning,
    requiredNote: dom.requiredNote
  });
  await session.load();
  stopSessionLanguage = session.listenForLanguageChange();
  currentBriefId = briefId;
  return session;
}

async function renderQuestionnaire(route) {
  const briefId = route.briefId;
  const entry = await findBrief(briefId);
  if (!entry || entry.status !== "active") {
    navigate(routes.home());
    return;
  }

  const active = await ensureSession(briefId);
  showView("questionnaire");
  active.mode = "step";

  if (route.name === "summary") {
    showView("summary");
    active.mode = "summary";
    active.renderSummary();
    return;
  }

  const requested = route.name === "step" ? route.stepId : null;
  const index = requested ? active.stepIndex(requested) : -1;
  const fallback = active.currentStepId ? active.stepIndex(active.currentStepId) : -1;
  const target = index >= 0 ? index : fallback >= 0 ? fallback : 0;

  active.renderStep(target);
  if (route.name === "start") {
    replaceRoute(routes.step(briefId, active.data.steps[target].id));
  }
}

function renderSummaryView(briefId) {
  showView("summary");
  session.mode = "summary";
  session.renderSummary();
}

/* ---------- Confirmation dialog ---------- */

/**
 * Opens the native <dialog> and resolves to the visitor's answer.
 * @param {{ titleKey: string, messageKey: string }} content
 * @returns {Promise<boolean>}
 */
function askConfirmation({ titleKey, messageKey }) {
  const dialog = dom.dialog;
  if (!dialog || typeof dialog.showModal !== "function") {
    return Promise.resolve(typeof window.confirm === "function" ? window.confirm(t(messageKey)) : true);
  }
  if (dialog.open) {
    return Promise.resolve(false);
  }

  dom.dialogTitle.textContent = t(titleKey);
  dom.dialogMessage.textContent = t(messageKey);

  return new Promise((resolve) => {
    confirmation = resolve;
    try {
      dialog.showModal();
    } catch {
      confirmation = null;
      resolve(false);
    }
  });
}

function closeConfirmation(confirmed) {
  const resolve = confirmation;
  confirmation = null;
  if (dom.dialog?.open) {
    dom.dialog.close();
  }
  resolve?.(confirmed);
}

/* ---------- Router ---------- */

async function handleRoute(route) {
  try {
    if (route.name === "home") {
      showView("home");
      await renderHome();
      return;
    }
    if (route.name === "brief") {
      await renderBriefPage(route.briefId);
      return;
    }
    if (route.name === "summary") {
      await renderQuestionnaire({ ...route, name: "summary" });
      renderSummaryView(route.briefId);
      return;
    }
    await renderQuestionnaire(route);
  } catch (error) {
    console.warn("[router] Could not render the route.", error);
    showView("questionnaire");
    dom.content.replaceChildren(createElement("p", { class: "notice notice--error", text: t("validation.loadError") }));
  }
}

/* ---------- Wiring ---------- */

function wireQuestionnaire() {
  dom.form?.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!session || !session.validateCurrentStep()) {
      return;
    }
    const index = session.stepIndex(session.currentStepId ?? "");
    if (index === session.data.steps.length - 1) {
      navigate(routes.summary(session.briefId));
    } else {
      const next = session.data.steps[index + 1];
      navigate(routes.step(session.briefId, next.id));
    }
  });

  dom.prev?.addEventListener("click", () => {
    if (!session) {
      return;
    }
    const index = session.stepIndex(session.currentStepId ?? "");
    if (index > 0) {
      const previous = session.data.steps[index - 1];
      navigate(routes.step(session.briefId, previous.id));
    }
  });
}

function wireSummaryActions() {
  dom.download?.addEventListener("click", () => session?.download());
  dom.share?.addEventListener("click", () => session?.share());
  dom.print?.addEventListener("click", () => session?.print());
  dom.email?.addEventListener("click", () => session?.sendByEmail());
  dom.copy?.addEventListener("click", () => session?.copy());
}

function wireDialogs() {
  dom.dialog?.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("button[value]") : null;
    if (!button) {
      return;
    }
    event.preventDefault();
    closeConfirmation(button.value === "confirm");
  });
  dom.dialog?.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeConfirmation(false);
  });
}

function wireGlobalActions() {
  const erase = async () => {
    const confirmed = await askConfirmation({ titleKey: "dialog.title", messageKey: "dialog.message" });
    if (!confirmed) {
      return;
    }
    if (session) {
      await session.eraseAll(null);
    } else {
      clearAllData();
    }
    navigate(routes.home());
  };

  const forget = async () => {
    const confirmed = await askConfirmation({ titleKey: "dialog.forgetTitle", messageKey: "dialog.forgetMessage" });
    if (!confirmed) {
      return;
    }
    if (session) {
      await session.forgetContactOnly(null);
      if (!dom.summary?.hidden) {
        session.renderSummary({ focus: false });
      } else if (!dom.questionnaire?.hidden) {
        session.rerender();
      }
    } else {
      forgetContact();
    }
  };

  dom.clearFooter?.addEventListener("click", erase);
  dom.clear?.addEventListener("click", erase);
  dom.forgetFooter?.addEventListener("click", forget);
  dom.forget?.addEventListener("click", forget);
}

/* ---------- Boot ---------- */

async function boot() {
  cacheDom();
  initSkipLink();
  await loadSite();
  await initI18n();

  const themeLabel = () =>
    getActiveTheme() === "dark" ? t("header.themeLight") : t("header.darkTheme");
  const refreshThemeLabel = initThemeToggle(document.getElementById("theme-toggle"), themeLabel);

  document.addEventListener(LANGUAGE_CHANGE_EVENT, async () => {
    refreshThemeLabel();
    announceLanguageChange();
    applyTranslations(document);
    const route = parseRoute();
    if (route.name === "home") {
      await renderHome();
    } else if (route.name === "brief") {
      await renderBriefPage(route.briefId);
    }
  });

  wireQuestionnaire();
  wireSummaryActions();
  wireDialogs();
  wireGlobalActions();

  const shareSupported = typeof navigator.canShare === "function" && typeof navigator.share === "function";
  dom.share?.toggleAttribute("hidden", !shareSupported);

  initRouter(handleRoute);
}

boot();
