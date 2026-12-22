/**
 * The questionnaire engine.
 *
 * Everything is data: steps, sections, fields and option lists come from the
 * brief's folder and from data/socle.json. Adding a question never requires
 * touching this file, and the engine knows no label, no price and no brief name.
 *
 * A session holds one brief at a time. The shared steps (contact, schedule,
 * remarks) are composed in by assets/js/briefs.js, so a brief never repeats their
 * definition.
 *
 * Storage split (see store.js): the contact details live on their own, with an
 * explicit "remember" choice and a 30-day expiry; a brief's answers live in
 * sessionStorage under a key of their own.
 */

import { t, tRaw, LANGUAGE_CHANGE_EVENT, getActiveLanguage } from "./i18n.js";
import { SITE } from "./site.js";
import { loadBriefData } from "./briefs.js";
import {
  loadContact,
  saveContact,
  forgetContact,
  loadBriefProgress,
  saveBriefProgress,
  clearBriefProgress,
  loadDraft,
  saveDraft,
  clearDraft,
  clearAllData
} from "./store.js";
import { migrateProgress, pruneAnswers } from "./migrate.js";
import { createElement, renderField, setFieldError, validateField } from "./fields.js";
import {
  buildBriefSections,
  briefIdentity,
  briefToText,
  briefFileName,
  briefGroups
} from "./document.js";
import { createBriefPdf, lostCharacters, isPdfAvailable } from "./pdf.js";
import { mockupPdfImages, renderMockupPage } from "./mockup.js";
import { routes, navigate } from "./router.js";

const SAVE_DELAY_MS = 250;

/** Answer path of one field. */
function answerPath(step, section, field) {
  return `${step.id}.${section.id}.${field.id}`;
}

/** The "keep my draft" answer, stored with the draft rather than the contact. */
function draftPreferencePath(steps) {
  for (const step of steps) {
    for (const section of step.sections ?? []) {
      for (const field of section.fields ?? []) {
        if (field.draftPreference === true) {
          return answerPath(step, section, field);
        }
      }
    }
  }
  return null;
}

/** The "remember my contact details" answer, whatever its field id is. */
function preferencePath(steps) {
  for (const step of steps) {
    for (const section of step.sections ?? []) {
      for (const field of section.fields ?? []) {
        if (field.preference === true) {
          return answerPath(step, section, field);
        }
      }
    }
  }
  return null;
}

export class BriefSession {
  /**
   * @param {string} briefId
   * @param {object} host the DOM nodes the engine is allowed to write to
   */
  constructor(briefId, host) {
    this.briefId = briefId;
    this.host = host;
    this.data = null;
    this.answers = {};
    this.currentStepId = null;
    this.draftPath = null;
    this.pendingFocusPath = null;
    this.renderedFields = [];
    this.renderedSections = [];
    this.saveTimer = 0;
    this.persistentSteps = new Set();
    /** Which view the screen shows: "step" or "summary". Set by the caller. */
    this.mode = "step";
  }

  /** Loads the brief, restores the stored answers and normalises them. */
  async load() {
    this.data = await loadBriefData(this.briefId);
    this.draftPath = draftPreferencePath(this.data.steps);
    this.persistentSteps = new Set(this.data.steps.filter((step) => step.persistent).map((step) => step.id));
    this.restore();
    return this;
  }

  /* ---------- Visibility ---------- */

  getAnswer(path) {
    return this.answers[path] ?? {};
  }

  setAnswer(path, patch) {
    this.answers[path] = { ...this.getAnswer(path), ...patch };
    this.scheduleSave();
    this.refreshVisibility();
  }

  /** A `showIf` clause of a field. */
  matchesClause(clause, step, section) {
    const path = clause.field.includes(".") ? clause.field : `${step.id}.${section.id}.${clause.field}`;
    const value = this.getAnswer(path).value;

    if ("not" in clause) {
      return value !== clause.not;
    }
    if ("equals" in clause) {
      return value === clause.equals;
    }
    if (Array.isArray(value)) {
      if (Array.isArray(clause.containsAny)) {
        return clause.containsAny.some((item) => value.includes(item));
      }
      if (Array.isArray(clause.in)) {
        return value.some((item) => clause.in.includes(item));
      }
      return false;
    }
    if (Array.isArray(clause.in)) {
      return clause.in.includes(value);
    }
    if (Array.isArray(clause.containsAny)) {
      return clause.containsAny.includes(value);
    }
    return false;
  }

  isFieldVisible(field, step, section) {
    if (field.hidden === true) {
      return false;
    }
    const condition = field.showIf;
    if (!condition) {
      return true;
    }
    if (Array.isArray(condition.all)) {
      return condition.all.every((clause) => this.matchesClause(clause, step, section));
    }
    const clauses = Array.isArray(condition.any) ? condition.any : [condition];
    return clauses.some((clause) => this.matchesClause(clause, step, section));
  }

  isSectionVisible(section) {
    const condition = section.showIf;
    if (!condition) {
      return true;
    }
    if (typeof condition === "string") {
      return Boolean(this.getAnswer(condition).value);
    }
    if (Array.isArray(condition.any)) {
      return condition.any.some((clause) => this.matchesClause(clause, { id: "" }, { id: "" }));
    }
    if (Array.isArray(condition.includes)) {
      const value = this.getAnswer(condition.field).value;
      return Array.isArray(value) && condition.includes.some((item) => value.includes(item));
    }
    return true;
  }

  isVisible(step, section, field) {
    return this.isSectionVisible(section) && this.isFieldVisible(field, step, section);
  }

  refreshVisibility() {
    for (const rendered of this.renderedSections) {
      rendered.wrapper.hidden = !this.isSectionVisible(rendered.section);
    }
    for (const rendered of this.renderedFields) {
      const visible = this.isVisible(rendered.step, rendered.section, rendered.field);
      if (rendered.wrapper.hidden === visible) {
        rendered.wrapper.hidden = !visible;
        if (!visible) {
          setFieldError(rendered.wrapper, null);
        }
      }
    }
  }

  /* ---------- Storage ---------- */

  isPersistentPath(path) {
    return this.persistentSteps.has(path.split(".")[0]);
  }

  /** The visitor's "remember my contact details" choice. */
  rememberContact() {
    const path = preferencePath(this.data.steps);
    return path ? Boolean(this.getAnswer(path).value) : false;
  }

  /** The visitor's "keep my draft on this device" choice. */
  keepDraft() {
    return this.draftPath ? Boolean(this.getAnswer(this.draftPath).value) : false;
  }

  splitAnswers() {
    const contactAnswers = {};
    const sessionAnswers = {};
    for (const [path, answer] of Object.entries(this.answers)) {
      if (path === this.draftPath) {
        // The draft choice belongs to the draft, never to the contact storage.
        continue;
      }
      if (this.isPersistentPath(path)) {
        contactAnswers[path] = answer;
      } else {
        sessionAnswers[path] = answer;
      }
    }
    return { contactAnswers, sessionAnswers };
  }

  persist() {
    const { contactAnswers, sessionAnswers } = this.splitAnswers();
    if (Object.keys(contactAnswers).length > 0) {
      saveContact({ answers: contactAnswers, remember: this.rememberContact() });
    }
    if (this.keepDraft()) {
      const draftAnswers = { ...sessionAnswers };
      if (this.draftPath) {
        draftAnswers[this.draftPath] = { value: true };
      }
      saveDraft(this.briefId, {
        answers: draftAnswers,
        currentStepId: this.currentStepId,
        schemaVersion: this.data.schemaVersion
      });
      clearBriefProgress(this.briefId);
    } else {
      clearDraft(this.briefId);
      if (Object.keys(sessionAnswers).length > 0) {
        saveBriefProgress(this.briefId, {
          answers: sessionAnswers,
          currentStepId: this.currentStepId,
          schemaVersion: this.data.schemaVersion
        });
      } else {
        clearBriefProgress(this.briefId);
      }
    }
  }

  scheduleSave() {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.persist(), SAVE_DELAY_MS);
  }

  /**
   * Every field of the brief, with its option list resolved now: pruning a stored
   * answer must compare against the options of the current language, not against
   * what an older version offered.
   */
  fieldsIndex() {
    const index = new Map();
    for (const step of this.data.steps) {
      for (const section of step.sections ?? []) {
        for (const field of section.fields ?? []) {
          if (field.type === "notice") {
            continue;
          }
          index.set(answerPath(step, section, field), {
            ...field,
            __options: field.optionsKey ? tRaw(field.optionsKey) : undefined
          });
        }
      }
    }
    return index;
  }

  restore() {
    const contact = loadContact();
    const draft = loadDraft(this.briefId);
    const session = loadBriefProgress(this.briefId);
    const stored = draft ?? session;
    let draftActive = Boolean(draft);
    if (draft) {
      // The draft is the single source once it is used.
      clearBriefProgress(this.briefId);
    }

    let briefAnswers = {};
    let currentStepId = stored?.currentStepId ?? null;
    if (stored) {
      const migration = migrateProgress(this.briefId, stored, this.data.schemaVersion);
      briefAnswers = migration.compatible ? migration.answers : {};
      if (!migration.compatible) {
        currentStepId = null;
        draftActive = false;
        if (draft) {
          clearDraft(this.briefId);
        } else {
          clearBriefProgress(this.briefId);
        }
      }
    }

    const { answers: prunedBrief } = pruneAnswers(briefAnswers, this.fieldsIndex());

    // Contact details and answers are pruned together: an option removed from
    // the brief must not survive in either storage.
    const merged = { ...prunedBrief, ...(contact?.answers ?? {}) };
    const { answers: prunedAll } = pruneAnswers(merged, this.fieldsIndex());
    this.answers = prunedAll;

    // The stored choice is the authority for the checkbox: reopening a brief
    // never silently turns persistence back on.
    const path = preferencePath(this.data.steps);
    if (path) {
      this.answers[path] = { ...(this.answers[path] ?? {}), value: Boolean(contact?.remember) };
    }
    if (this.draftPath) {
      this.answers[this.draftPath] = {
        ...(this.answers[this.draftPath] ?? {}),
        value: draftActive
      };
    }

    this.currentStepId = currentStepId;
  }

  /* ---------- Rendering ---------- */

  stepIndex(stepId) {
    return this.data.steps.findIndex((step) => step.id === stepId);
  }

  renderStepNav(currentIndex) {
    const nav = this.host.stepNav;
    if (!nav) {
      return;
    }
    const listId = "step-nav-list";
    const toggle = createElement(
      "button",
      {
        class: "button button--ghost button--small step-nav__toggle",
        type: "button",
        "aria-expanded": "false",
        "aria-controls": listId
      },
      [
        createElement("span", { text: t("questionnaire.stepsNav") }),
        createElement("span", {
          class: "step-nav__chevron",
          "aria-hidden": "true",
          text: "\u25BE"
        })
      ]
    );
    const list = createElement("ol", { class: "step-nav__list", id: listId });
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", String(open));
      nav.classList.toggle("step-nav--open", open);
    });
    this.data.steps.forEach((step, index) => {
      const link = createElement(
        "a",
        {
          class: "step-nav__link",
          href: routes.step(this.briefId, step.id),
          "aria-current": index === currentIndex ? "step" : null
        },
        [
          createElement("span", {
            class: "step-nav__number",
            "aria-hidden": "true",
            text: String(index + 1)
          }),
          createElement("span", { class: "step-nav__label", text: t(step.titleKey) })
        ]
      );
      link.addEventListener("click", () => {
        toggle.setAttribute("aria-expanded", "false");
        nav.classList.remove("step-nav--open");
      });
      list.append(createElement("li", { class: "step-nav__item" }, [link]));
    });
    nav.replaceChildren(toggle, list);
  }

  /**
   * Renders one step.
   * @param {number} index
   * @param {{ focus?: boolean, scroll?: boolean }} [options]
   */
  renderStep(index, { focus = true, scroll = true } = {}) {
    const step = this.data.steps[index];
    if (!step) {
      return;
    }

    const host = this.host;
    this.currentStepId = step.id;
    this.renderedFields = [];
    this.renderedSections = [];
    host.content.replaceChildren();
    const hasMockup = step.sections?.some((section) =>
      section.fields?.some((field) => field.type === "mockup")
    );
    document
      .getElementById("view-questionnaire")
      ?.classList.toggle("questionnaire--wide", Boolean(hasMockup));

    const heading = createElement("h1", {
      class: "step__title",
      id: "step-title",
      tabindex: "-1",
      text: t(step.titleKey)
    });
    host.content.append(heading);

    if (step.introKey) {
      host.content.append(createElement("p", { class: "step__intro", text: t(step.introKey) }));
    }

    for (const section of step.sections ?? []) {
      const sectionId = `section-${step.id}-${section.id}`;
      const sectionEl = createElement("section", {
        class: "step__section",
        "aria-labelledby": section.titleKey ? sectionId : null
      });

      if (section.titleKey) {
        sectionEl.append(createElement("h2", { class: "step__section-title", id: sectionId, text: t(section.titleKey) }));
      }
      if (section.noticeKey) {
        sectionEl.append(createElement("p", { class: "notice", text: t(section.noticeKey) }));
      }

      for (const field of section.fields ?? []) {
        const path = answerPath(step, section, field);
        const api = { get: () => this.getAnswer(path), set: (patch) => this.setAnswer(path, patch) };
        const wrapper = renderField(field, path, api, {
          presets: this.data.presets.presets ?? [],
          presetsUpdatedAt: this.data.presets.updatedAt ?? null,
          presetsProvisional: this.data.presets.provisional === true,
          presetsWarning: this.data.presets.warningKey ? t(this.data.presets.warningKey) : t("presets.warning"),
          resolveText: (key) => t(key),
          onPresetChosen: (presetId) =>
            this.applyPreset(presetId, field.applyToSteps ?? (field.applyToStep ? [field.applyToStep] : []))
        });
        sectionEl.append(wrapper);
        this.renderedFields.push({ field, path, section, step, wrapper });
      }

      const sectionWrapper = createElement("div", { class: "section-wrapper" }, [sectionEl]);
      sectionWrapper.hidden = !this.isSectionVisible(section);
      this.renderedSections.push({ section, step, wrapper: sectionWrapper });
      host.content.append(sectionWrapper);
    }

    this.refreshVisibility();

    // The "* Required" note only means something on a step that has a required
    // field: showing it on the free-text step would imply an obligation that does
    // not exist.
    const hasRequired = this.renderedFields.some(
      (rendered) => !rendered.wrapper.hidden && rendered.field.required === true
    );
    this.host.requiredNote?.toggleAttribute("hidden", !hasRequired);

    const total = this.data.steps.length;
    const progressLabel = t("questionnaire.progress", { current: index + 1, total });
    host.progressBar.max = total;
    host.progressBar.value = index + 1;
    host.progressBar.setAttribute("aria-label", progressLabel);
    host.progressText.textContent = progressLabel;

    this.renderStepNav(index);
    host.prev.disabled = index === 0;
    host.next.textContent = index === total - 1 ? t("nav.finish") : t("nav.next");

    document.title = `${t(step.titleKey)} · ${SITE.name}`;
    host.announcer.textContent = progressLabel;

    this.scheduleSave();

    if (scroll) {
      window.scrollTo(0, 0);
    }
    if (focus) {
      heading.focus({ preventScroll: true });
    }
    if (this.pendingFocusPath) {
      const rendered = this.renderedFields.find((item) => item.path === this.pendingFocusPath);
      if (rendered && !rendered.wrapper.hidden) {
        this.pendingFocusPath = null;
        const control = rendered.wrapper.querySelector(
          ".field__control-slot input, .field__control-slot select, .field__control-slot textarea"
        );
        if (control) {
          control.focus();
          if (typeof rendered.wrapper.scrollIntoView === "function") {
            rendered.wrapper.scrollIntoView({ block: "center" });
          }
        }
      }
    }
  }

  /** Re-renders the visible view after a language change, without stealing focus. */
  refresh() {
    if (this.mode === "summary") {
      this.renderSummary({ focus: false });
      return;
    }
    const index = this.stepIndex(this.currentStepId ?? "");
    if (index >= 0) {
      this.renderStep(index, { focus: false, scroll: false });
    }
  }

  /**
   * Copies a preset into the target steps, only where nothing was answered yet:
   * a deliberate choice is never overwritten, and a checkbox group only gains
   * options, never loses them.
   */
  applyPreset(presetId, targetStepIds) {
    const presets = this.data.presets.presets ?? [];
    const preset = presets.find((item) => item.id === presetId);
    if (!preset || !Array.isArray(targetStepIds)) {
      return;
    }

    for (const targetStepId of targetStepIds) {
      const step = this.data.steps.find((item) => item.id === targetStepId);
      if (!step) {
        continue;
      }
      for (const section of step.sections ?? []) {
        for (const field of section.fields ?? []) {
          const value = preset.values?.[field.id];
          if (value === undefined) {
            continue;
          }
          const path = answerPath(step, section, field);
          const existing = this.getAnswer(path);
          const untouched =
            existing.value === undefined ||
            existing.value === "" ||
            existing.unknown === true ||
            (Array.isArray(existing.value) && existing.value.length === 0);

          if (!untouched) {
            continue;
          }

          if (field.type === "checkbox-group" && Array.isArray(value)) {
            const current = Array.isArray(existing.value) ? existing.value : [];
            this.setAnswer(path, { value: [...new Set([...current, ...value])], unknown: false });
          } else {
            this.setAnswer(path, { value, unknown: false });
          }
        }
      }
    }
  }

  /* ---------- Validation ---------- */

  validateCurrentStep() {
    let firstInvalid = null;

    for (const rendered of this.renderedFields) {
      if (rendered.wrapper.hidden) {
        continue;
      }
      const error = validateField(rendered.field, this.getAnswer(rendered.path));
      setFieldError(rendered.wrapper, error);
      if (error && !firstInvalid) {
        firstInvalid = rendered;
      }
    }

    const step = this.data.steps[this.stepIndex(this.currentStepId ?? "")];
    for (const section of step?.sections ?? []) {
      if (Array.isArray(section.requireOneOf)) {
        const answered = section.requireOneOf.some((fieldId) => {
          const answer = this.getAnswer(`${step.id}.${section.id}.${fieldId}`);
          return String(answer.value ?? "").trim() !== "";
        });
        if (!answered) {
          const target = this.renderedFields.find(
            (rendered) => rendered.section === section && section.requireOneOf.includes(rendered.field.id)
          );
          if (target) {
            setFieldError(target.wrapper, "validation.oneContactRequired");
            firstInvalid = firstInvalid ?? target;
          }
        }
      }

      if (section.requireTogether) {
        const { field: controllerId, map, messageKey } = section.requireTogether;
        const chosen = String(this.getAnswer(`${step.id}.${section.id}.${controllerId}`).value ?? "").trim();
        const requiredId = map?.[chosen];
        if (requiredId) {
          const detail = this.getAnswer(`${step.id}.${section.id}.${requiredId}`);
          if (String(detail.value ?? "").trim() === "") {
            const target = this.renderedFields.find(
              (rendered) => rendered.section === section && rendered.field.id === controllerId
            );
            if (target) {
              setFieldError(target.wrapper, messageKey);
              firstInvalid = firstInvalid ?? target;
            }
          }
        }
      }
    }

    if (firstInvalid) {
      const control = firstInvalid.wrapper.querySelector("input, select, textarea");
      control?.focus();
      if (typeof firstInvalid.wrapper.scrollIntoView === "function") {
        firstInvalid.wrapper.scrollIntoView({ block: "center" });
      }
      this.host.announcer.textContent = t("validation.summary");
      return false;
    }
    return true;
  }

  /**
   * Every visible field that still needs an answer (required, invalid or covered
   * by a section-level rule), in document order.
   */
  missingAnswers() {
    const missing = [];
    const seen = new Set();
    const add = (step, section, field, message) => {
      if (!field) {
        return;
      }
      const path = answerPath(step, section, field);
      if (seen.has(path)) {
        return;
      }
      seen.add(path);
      missing.push({ step, section, field, path, message });
    };

    for (const step of this.data.steps) {
      for (const section of step.sections ?? []) {
        if (!this.isSectionVisible(section)) {
          continue;
        }
        for (const field of section.fields ?? []) {
          if (!this.isVisible(step, section, field)) {
            continue;
          }
          const path = answerPath(step, section, field);
          const message = validateField(field, this.getAnswer(path));
          if (message) {
            add(step, section, field, message);
          }
        }

        if (Array.isArray(section.requireOneOf)) {
          const answered = section.requireOneOf.some((fieldId) => {
            const answer = this.getAnswer(`${step.id}.${section.id}.${fieldId}`);
            return String(answer.value ?? "").trim() !== "";
          });
          if (!answered) {
            const field = section.requireOneOf
              .map((fieldId) => section.fields?.find((item) => item.id === fieldId))
              .find((item) => item && this.isVisible(step, section, item));
            add(step, section, field, "validation.oneContactRequired");
          }
        }

        if (section.requireTogether) {
          const { field: controllerId, map, messageKey } = section.requireTogether;
          const chosen = String(this.getAnswer(`${step.id}.${section.id}.${controllerId}`).value ?? "").trim();
          const requiredId = map?.[chosen];
          if (requiredId) {
            const detail = this.getAnswer(`${step.id}.${section.id}.${requiredId}`);
            if (String(detail.value ?? "").trim() === "") {
              const field = section.fields?.find((item) => item.id === controllerId);
              add(step, section, field, messageKey);
            }
          }
        }
      }
    }

    return missing;
  }

  /** The written brief */
  buildSections() {
    if (!this.data.document) {
      return [];
    }
    return buildBriefSections({
      document: this.data.document,
      steps: this.data.steps,
      answers: this.answers,
      presets: this.data.presets.presets ?? [],
      isVisible: (step, section, field) => this.isVisible(step, section, field)
    });
  }

  buildBrief() {
    return { identity: briefIdentity(), sections: this.buildSections() };
  }

  /** Renders the mockup PNGs used by the PDF, without changing the text brief. */
  async buildSectionsWithImages() {
    const sections = this.buildSections();
    for (const section of sections) {
      if (!section.mockup) {
        continue;
      }
      try {
        section.images = mockupPdfImages(section.mockup);
      } catch (error) {
        console.warn("[mockup] The mockup could not be rendered for the PDF.", error);
        section.images = [];
      }
    }
    return sections;
  }

  /** Adds the rendered mockup pages to the recap. */
  renderMockupSummary(section) {
    if (!section.mockup) {
      return null;
    }
    const container = createElement("div", { class: "summary__mockups" });
    for (const page of section.mockup.pages) {
      const desktop = renderMockupPage(page, "desktop");
      desktop.className = "summary__mockup-canvas";
      desktop.setAttribute("role", "img");
      desktop.setAttribute(
        "aria-label",
        t("mockup.pdfCaption", { page: page.name, view: t("mockup.breakpoint.desktop") })
      );
      container.append(
        createElement("figure", { class: "summary__mockup" }, [
          desktop,
          createElement("figcaption", {
            class: "summary__mockup-caption",
            text: t("mockup.pdfCaption", { page: page.name, view: t("mockup.breakpoint.desktop") })
          })
        ])
      );
    }
    const home = section.mockup.pages[0];
    if (home) {
      const mobile = renderMockupPage(home, "mobile");
      mobile.className = "summary__mockup-canvas";
      mobile.setAttribute("role", "img");
      mobile.setAttribute(
        "aria-label",
        t("mockup.pdfCaption", { page: home.name, view: t("mockup.breakpoint.mobile") })
      );
      container.append(
        createElement("figure", { class: "summary__mockup summary__mockup--mobile" }, [
          mobile,
          createElement("figcaption", {
            class: "summary__mockup-caption",
            text: t("mockup.pdfCaption", { page: home.name, view: t("mockup.breakpoint.mobile") })
          })
        ])
      );
    }
    return container;
  }

  /** Renders the recap: the written sections, each with an edit link. */
  renderSummary({ focus = true } = {}) {
    const container = this.host.summaryContent;
    const identity = briefIdentity();
    const missing = this.missingAnswers();
    container.replaceChildren(
      createElement("div", { class: "summary__head" }, [
        createElement("h1", { class: "summary__title", tabindex: "-1", text: identity.title }),
        createElement("p", { class: "summary__meta", text: identity.date }),
        createElement("p", { class: "summary__meta", text: identity.disclaimer })
      ])
    );

    if (missing.length > 0) {
      const missingList = createElement("ul", { class: "summary__missing-list" });
      for (const entry of missing) {
        const link = createElement("a", {
          class: "summary__missing-link",
          href: routes.step(this.briefId, entry.step.id),
          text: `${t(entry.step.titleKey)} — ${t(entry.field.labelKey)}`
        });
        link.addEventListener("click", (event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
          }
          this.pendingFocusPath = entry.path;
        });
        missingList.append(
          createElement("li", { class: "summary__missing-item" }, [
            link,
            createElement("span", {
              class: "summary__missing-message",
              text: t(entry.message)
            })
          ])
        );
      }
      container.append(
        createElement("section", {
          class: "summary__missing",
          "aria-labelledby": "summary-missing-title"
        }, [
          createElement("h2", {
            class: "summary__missing-title",
            id: "summary-missing-title",
            text: t("summary.missingTitle")
          }),
          createElement("p", { class: "summary__missing-text", text: t("summary.missingText") }),
          missingList
        ])
      );
    }

    const sections = this.buildSections();
    if (sections.length === 0) {
      container.append(createElement("p", { class: "notice", text: t("summary.empty") }));
    }

    for (const section of sections) {
      const declared = this.data.document?.sections?.find((item) => item.id === section.id);
      const editStep = declared?.sources?.[0] ?? null;

      const list = createElement("dl", { class: "summary__list" });
      for (const row of section.rows) {
        list.append(
          createElement("div", { class: "summary__row" }, [
            createElement("dt", { class: "summary__label", text: row.label }),
            createElement("dd", { class: "summary__value", text: row.value })
          ])
        );
      }

      const head = [createElement("h2", { class: "summary__section-title", text: `${section.number}. ${section.title}` })];
      if (editStep) {
        head.push(
          createElement("a", { class: "summary__edit", href: routes.step(this.briefId, editStep), text: t("summary.edit") })
        );
      }

      container.append(
        createElement("section", { class: "summary__section" }, [
          createElement("div", { class: "summary__section-head" }, head),
          this.renderMockupSummary(section),
          list
        ])
      );
    }

    this.syncExports(missing.length === 0);
    this.updatePdfWarning();
    document.title = `${identity.title} · ${SITE.name}`;
    if (focus) {
      container.querySelector(".summary__title")?.focus({ preventScroll: true });
    }
  }

  syncExports(enabled) {
    this.host.summaryActions?.querySelectorAll("[data-export]").forEach((button) => {
      button.disabled = !enabled;
    });
  }

  /**
   * Shows, before any export, exactly which characters the PDF cannot render.
   * Nothing is dropped silently: this is the contract of the current PDF engine.
   */
  updatePdfWarning() {
    const warning = this.host.pdfWarning;
    if (!warning) {
      return;
    }
    const { identity, sections } = this.buildBrief();
    const texts = [identity.title, identity.subtitle, identity.disclaimer, t("summary.pdfFooter")];
    for (const section of sections) {
      texts.push(section.title);
      for (const row of section.rows) {
        texts.push(row.label, row.value);
      }
    }

    const lost = lostCharacters(texts);
    if (lost.length === 0) {
      warning.hidden = true;
      warning.replaceChildren();
      return;
    }

    warning.hidden = false;
    warning.replaceChildren(
      createElement("strong", { text: t("pdf.unicodeTitle") }),
      createElement("span", {
        text: t("pdf.unicodeText", { characters: lost.join(" ") })
      }),
      createElement("span", { class: "pdf-warning__hint", text: t("pdf.unicodePrintHint") })
    );
  }

  /* ---------- Exports ---------- */

  blockExport() {
    if (this.missingAnswers().length === 0) {
      return false;
    }
    if (this.mode === "summary") {
      this.renderSummary({ focus: false });
    }
    return true;
  }

  async createBlob() {
    const identity = briefIdentity();
    const sections = await this.buildSectionsWithImages();
    return createBriefPdf({
      identity,
      groups: briefGroups(sections),
      footer: t("summary.pdfFooter"),
      contentsLabel: t("document.tableOfContents"),
      language: getActiveLanguage(),
      keywords: [SITE.name, this.data.document?.titleKey ? t(this.data.document.titleKey) : this.briefId]
    });
  }

  async download() {
    if (this.blockExport()) {
      return;
    }
    if (!isPdfAvailable()) {
      this.host.announcer.textContent = t("summary.pdfFailed");
      return;
    }
    try {
      const blob = await this.createBlob();
      const url = URL.createObjectURL(blob);
      const link = createElement("a", { href: url, download: briefFileName(this.briefId), class: "visually-hidden" });
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      this.host.announcer.textContent = t("summary.pdfReady");
    } catch (error) {
      console.warn("[pdf] The brief could not be generated.", error);
      this.host.announcer.textContent = t("summary.pdfFailed");
    }
  }

  async share() {
    if (this.blockExport()) {
      return;
    }
    try {
      const blob = await this.createBlob();
      const file = new File([blob], briefFileName(this.briefId), { type: "application/pdf" });
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: t("document.title"), text: t("summary.shareText") });
        return;
      }
    } catch (error) {
      if (error?.name === "AbortError") {
        return;
      }
      console.warn("[pdf] Sharing failed, falling back to the download.", error);
    }
    await this.download();
  }

  briefText() {
    return briefToText(this.buildBrief());
  }

  /**
   * Modern clipboard API. When it is unavailable (older browser, denied
   * permission) the text is put in a visible, pre-selected box and the visitor is
   * told to copy it: no `document.execCommand`, which is deprecated and blocked
   * by the strict CSP anyway.
   */
  async copy() {
    if (this.blockExport()) {
      return false;
    }
    const text = this.briefText();
    try {
      await navigator.clipboard.writeText(text);
      this.host.announcer.textContent = t("summary.copyDone");
      return true;
    } catch {
      const area = createElement("textarea", { class: "copy-fallback", readonly: true, rows: 6 });
      area.value = text;
      this.host.summaryActions.after(area);
      area.focus();
      area.select();
      this.host.announcer.textContent = t("summary.copyManual");
      return false;
    }
  }

  sendByEmail() {
    if (this.blockExport()) {
      return;
    }
    const subject = encodeURIComponent(t("summary.mailSubject"));
    const fullText = this.briefText();
    const tooLong = encodeURIComponent(fullText).length > 1800;
    const body = tooLong
      ? `${t("summary.mailIntro")}\n\n${t("summary.mailAttachNote")}`
      : `${fullText}\n\n${t("summary.mailAttachNote")}`;

    window.location.href = `mailto:?subject=${subject}&body=${encodeURIComponent(body)}`;
    if (tooLong) {
      this.copy();
      this.host.announcer.textContent = t("summary.mailCopied");
    }
  }

  print() {
    if (this.blockExport()) {
      return;
    }
    const previousTitle = document.title;
    document.title = briefFileName(this.briefId).replace(/\.pdf$/, "");
    window.print();
    document.title = previousTitle;
  }

  /* ---------- Erasing ---------- */

  /** Removes every answer of this brief, and the stored contact details. */
  async eraseAll(confirmFn) {
    if (confirmFn && !(await confirmFn("data"))) {
      return false;
    }
    clearAllData();
    this.answers = {};
    this.currentStepId = null;
    this.host.summaryContent.replaceChildren();
    this.host.announcer.textContent = t("summary.cleared");
    navigate(routes.home());
    return true;
  }

  /** Removes only the contact details, keeping the brief's answers. */
  async forgetContactOnly(confirmFn) {
    if (confirmFn && !(await confirmFn("contact"))) {
      return false;
    }
    forgetContact();
    for (const path of Object.keys(this.answers)) {
      if (this.isPersistentPath(path) && path !== this.draftPath) {
        delete this.answers[path];
      }
    }
    const path = preferencePath(this.data.steps);
    if (path) {
      this.answers[path] = { value: false };
    }
    this.host.announcer.textContent = t("summary.forgetDone");
    return true;
  }

  /** Re-renders the current step after the answers were cleared. */
  rerender() {
    const index = this.stepIndex(this.currentStepId ?? "");
    this.renderStep(index >= 0 ? index : 0, { focus: false });
  }

  /** Subscribes the session to the language event. Returns an unsubscribe. */
  listenForLanguageChange() {
    const handler = () => {
      const questionnaire = document.getElementById("view-questionnaire");
      const summary = document.getElementById("view-summary");
      const visible = (node) => Boolean(node && !node.hidden);
      // The same session survives a trip to the home or brief page; do not
      // repaint a hidden questionnaire there.
      if (!visible(questionnaire) && !visible(summary)) {
        return;
      }
      this.refresh();
    };
    document.addEventListener(LANGUAGE_CHANGE_EVENT, handler);
    return () => document.removeEventListener(LANGUAGE_CHANGE_EVENT, handler);
  }
}
