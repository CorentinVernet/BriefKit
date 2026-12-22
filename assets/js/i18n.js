/**
 * Internationalisation with namespaces.
 *
 * Two kinds of bundle, one file per language each:
 *   data/i18n/common/<lang>.json        the shared socle (shell, contact, budget,
 *                                       remarks, exports, errors, a11y)
 *   data/briefs/<id>/i18n/<lang>.json   everything that belongs to one brief
 *
 * A brief bundle may never redefine a key of the common bundle (tools/check-i18n
 * enforces it), so the two sets are disjoint and the lookup order below is
 * unambiguous:
 *
 *   brief[lang] -> common[lang] -> brief[en] -> common[en] -> the key itself
 *
 * English is the base language: the HTML already carries it, and it is loaded as
 * data once so the engine can fall back on it key by key. A missing translation
 * therefore never shows a raw key and never blanks the page.
 *
 * Namespace bundles are fetched in parallel, and a bundle is loaded only when the
 * view that needs it is opened: the home page never downloads a brief's strings.
 */

import { SITE } from "./site.js";

const STORAGE_KEY = "briefkit.lang";
export const SUPPORTED_LANGUAGES = ["en", "fr", "es", "de", "it", "pt"];
const FALLBACK_LANGUAGE = "en";
const PENDING_ATTRIBUTE = "data-i18n-pending";
const SAFETY_REVEAL_MS = 1200;
export const LANGUAGE_CHANGE_EVENT = "briefkit:languagechange";

/* Native names, deliberately independent of any translation file: the selector
   has to work even when the current bundle is unavailable. */
const LANGUAGE_NAMES = {
  en: "English",
  fr: "Français",
  es: "Español",
  de: "Deutsch",
  it: "Italiano",
  pt: "Português"
};

/** key: "<namespace>:<language>", value: bundle or null when unavailable. */
const bundles = new Map();
let activeLanguage = FALLBACK_LANGUAGE;
let activeBrief = null;

/* The English base text of every marked element, captured before the first
   translation so "back to English" restores exactly what the page shipped. */
const baseText = new WeakMap();
const baseAttributes = new WeakMap();
let baseCaptured = false;

function isSupported(code) {
  return SUPPORTED_LANGUAGES.includes(code);
}

function normalize(value) {
  return String(value || "").trim().toLowerCase().slice(0, 2);
}

export function getActiveLanguage() {
  return activeLanguage;
}

export function getSupportedLanguages() {
  return SUPPORTED_LANGUAGES.slice();
}

/** Currency of the active language: EUR for all six today (site.config.json). */
export function getCurrency() {
  return SITE.currencyByLanguage?.[activeLanguage] ?? SITE.currency ?? "EUR";
}

/** Resolves the language: ?lang= -> remembered -> browser -> English. */
export function resolveLanguage() {
  let fromUrl = "";
  try {
    fromUrl = normalize(new URLSearchParams(window.location.search).get("lang"));
  } catch {
    fromUrl = "";
  }
  if (isSupported(fromUrl)) {
    return fromUrl;
  }

  let stored = "";
  try {
    stored = normalize(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    stored = "";
  }
  if (isSupported(stored)) {
    return stored;
  }

  const list = navigator.languages?.length ? navigator.languages : [navigator.language || ""];
  for (const entry of list) {
    const code = normalize(entry);
    if (isSupported(code)) {
      return code;
    }
  }
  return FALLBACK_LANGUAGE;
}

/** @returns {string} the URL of a namespace bundle. */
function bundleUrl(namespace, language) {
  return namespace === "common"
    ? `/data/i18n/common/${language}.json`
    : `/data/briefs/${namespace}/i18n/${language}.json`;
}

/**
 * Downloads one bundle once and caches it, including a failure (so a missing
 * file is not requested again on every screen).
 * @param {string} namespace "common" or a brief id
 * @param {string} language
 * @returns {Promise<object|null>}
 */
export function loadNamespace(namespace, language) {
  const cacheKey = `${namespace}:${language}`;
  if (bundles.has(cacheKey)) {
    return Promise.resolve(bundles.get(cacheKey));
  }

  const pending = fetch(bundleUrl(namespace, language), { cache: "no-cache" })
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null)
    .then((bundle) => {
      const value = bundle && typeof bundle === "object" ? bundle : null;
      bundles.set(cacheKey, value);
      return value;
    });

  bundles.set(cacheKey, null);
  return pending;
}

/** Loads the common bundle and, when different, its English fallback. */
export async function loadLanguage(language) {
  const targets = [loadNamespace("common", language)];
  if (language !== FALLBACK_LANGUAGE) {
    targets.push(loadNamespace("common", FALLBACK_LANGUAGE));
  }
  await Promise.all(targets);
}

/**
 * Loads a brief's namespaces: its own bundle for the active language and for
 * English, plus the common bundle, all in parallel.
 * @param {string} briefId
 * @param {string} [language]
 */
export async function loadBrief(briefId, language = activeLanguage) {
  const jobs = [loadNamespace(briefId, language), loadLanguage(language)];
  if (language !== FALLBACK_LANGUAGE) {
    jobs.push(loadNamespace(briefId, FALLBACK_LANGUAGE));
  }
  await Promise.all(jobs);
  activeBrief = briefId;
}

/** Clears the active brief so its strings stop being used (back on the home page). */
export function clearActiveBrief() {
  activeBrief = null;
}

function lookup(bundle, key) {
  if (!bundle || typeof key !== "string" || key === "") {
    return undefined;
  }
  return key.split(".").reduce((value, part) => (value == null ? undefined : value[part]), bundle);
}

/**
 * The value of a key in one namespace, with the fallback chain.
 * @returns {unknown}
 */
function resolveFrom(namespace, key, language) {
  const order = namespace && namespace !== "common" ? [namespace, "common"] : ["common"];
  for (const ns of order) {
    const value = lookup(bundles.get(`${ns}:${language}`), key);
    if (value !== undefined && value !== "") {
      return value;
    }
  }
  return undefined;
}

function resolve(key, language) {
  const primary = resolveFrom(activeBrief, key, language);
  if (primary !== undefined) {
    return primary;
  }
  if (language !== FALLBACK_LANGUAGE) {
    return resolveFrom(activeBrief, key, FALLBACK_LANGUAGE);
  }
  return undefined;
}

function interpolate(text, variables) {
  return text.replace(/\{(\w+)\}/g, (match, name) =>
    Object.prototype.hasOwnProperty.call(variables, name) ? String(variables[name]) : match
  );
}

/**
 * Translates a key in the active language.
 * @param {string} key
 * @param {Record<string, string|number>} [variables]
 * @returns {string}
 */
export function t(key, variables = {}) {
  const value = resolve(key, activeLanguage);
  if (typeof value === "string") {
    return interpolate(value, variables);
  }
  return key;
}

/**
 * Reads a raw value (an option list is an object, not a sentence).
 * @param {string} key
 * @returns {unknown}
 */
export function tRaw(key) {
  return resolve(key, activeLanguage);
}

/**
 * Resolves a key in one already-loaded language. Used only to recognise the
 * original sample text of an old mockup, whichever of the loaded languages it
 * was created in.
 * @param {string} key
 * @param {string} language
 * @returns {unknown}
 */
export function tInLanguage(key, language) {
  const value = resolve(key, language);
  return typeof value === "string" ? value : key;
}

/**
 * Locale used by Intl. Every supported code is a valid BCP 47 tag; English uses
 * the European order, like the five other languages, so a date reads the same
 * way everywhere.
 */
function locale() {
  return activeLanguage === "en" ? "en-GB" : activeLanguage;
}

export function formatNumber(value, options = {}) {
  try {
    return new Intl.NumberFormat(locale(), options).format(value);
  } catch {
    return String(value);
  }
}

export function formatDate(value, options = { dateStyle: "long" }) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  try {
    return new Intl.DateTimeFormat(locale(), options).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Amount in the currency of the active language, no decimals by default. */
export function formatCurrency(value, options = { maximumFractionDigits: 0 }) {
  const currency = getCurrency();
  try {
    return new Intl.NumberFormat(locale(), { style: "currency", currency, ...options }).format(value);
  } catch {
    return `${value} ${currency}`;
  }
}

function captureBaseText(root) {
  if (baseCaptured) {
    return;
  }
  for (const element of root.querySelectorAll("[data-i18n]")) {
    baseText.set(element, element.textContent);
  }
  for (const element of root.querySelectorAll("[data-i18n-attr]")) {
    const attributes = new Map();
    for (const pair of element.getAttribute("data-i18n-attr").split(";")) {
      const [attribute] = pair.split(":").map((part) => part.trim());
      if (attribute && element.hasAttribute(attribute)) {
        attributes.set(attribute, element.getAttribute(attribute));
      }
    }
    baseAttributes.set(element, attributes);
  }
  baseCaptured = true;
}

function restoreBaseText(root) {
  for (const element of root.querySelectorAll("[data-i18n]")) {
    const original = baseText.get(element);
    if (typeof original === "string") {
      element.textContent = original;
    }
  }
  for (const element of root.querySelectorAll("[data-i18n-attr]")) {
    const attributes = baseAttributes.get(element);
    if (!attributes) {
      continue;
    }
    for (const [attribute, value] of attributes) {
      element.setAttribute(attribute, value);
    }
  }
}

/**
 * Applies the active language to the static markup:
 *   data-i18n="key"                     replaces the text
 *   data-i18n-attr="attr:key;attr2:key" replaces attributes
 * A key missing everywhere keeps the English base text of the page.
 */
export function applyTranslations(root = document) {
  captureBaseText(root);

  const hasAny = bundles.get(`common:${activeLanguage}`) || bundles.get(`common:${FALLBACK_LANGUAGE}`);
  if (!hasAny) {
    restoreBaseText(root);
    return;
  }

  for (const element of root.querySelectorAll("[data-i18n]")) {
    const key = element.getAttribute("data-i18n");
    const value = resolve(key, activeLanguage);
    if (typeof value === "string") {
      element.textContent = interpolate(value, {});
    } else if (baseText.has(element)) {
      element.textContent = baseText.get(element);
    }
  }

  for (const element of root.querySelectorAll("[data-i18n-attr]")) {
    for (const pair of element.getAttribute("data-i18n-attr").split(";")) {
      const [attribute, key] = pair.split(":").map((part) => part.trim());
      if (!attribute || !key) {
        continue;
      }
      const value = resolve(key, activeLanguage);
      if (typeof value === "string") {
        element.setAttribute(attribute, interpolate(value, {}));
      } else {
        const original = baseAttributes.get(element)?.get(attribute);
        if (typeof original === "string") {
          element.setAttribute(attribute, original);
        }
      }
    }
  }
}

function remember(language) {
  try {
    window.localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Storage blocked: the language still applies for this visit.
  }
}

function reveal() {
  document.documentElement.removeAttribute(PENDING_ATTRIBUTE);
}

/** Keeps the address bar shareable: ?lang=xx, without a history entry. */
function updateUrl(language) {
  try {
    const url = new URL(window.location.href);
    if (language === FALLBACK_LANGUAGE) {
      url.searchParams.delete("lang");
    } else {
      url.searchParams.set("lang", language);
    }
    window.history.replaceState(null, "", url);
  } catch {
    // History unavailable: the language still applies.
  }
}

function fillLanguageSelector(select) {
  if (!select) {
    return;
  }
  const existing = new Set();
  for (const option of select.options) {
    existing.add(option.value);
  }
  for (const code of SUPPORTED_LANGUAGES) {
    if (existing.has(code)) {
      continue;
    }
    const option = document.createElement("option");
    option.value = code;
    option.lang = code;
    option.textContent = LANGUAGE_NAMES[code] || code.toUpperCase();
    select.append(option);
  }
  select.value = activeLanguage;
}

/**
 * Applies a language to the whole page without reloading it.
 * @param {string} language
 * @returns {Promise<string>} the language actually applied
 */
export async function setLanguage(language) {
  const target = isSupported(language) ? language : FALLBACK_LANGUAGE;
  const previous = activeLanguage;

  if (activeBrief) {
    // A brief bundle must be loaded for the new language too: otherwise its
    // step titles and labels fall back to English while the common bundle has
    // already switched.
    await loadBrief(activeBrief, target);
  } else {
    await loadLanguage(target);
  }
  const available = Boolean(bundles.get(`common:${target}`));
  const applied = available ? target : FALLBACK_LANGUAGE;

  activeLanguage = applied;
  document.documentElement.setAttribute("lang", applied);
  remember(applied);
  updateUrl(applied);
  applyTranslations(document);

  const select = document.getElementById("language-select");
  if (select) {
    select.value = applied;
  }

  document.dispatchEvent(
    new CustomEvent(LANGUAGE_CHANGE_EVENT, { detail: { language: applied, previous } })
  );
  return applied;
}

/**
 * Resolves the language, loads the socle bundle, fills the selector, connects it
 * and reveals the page.
 * @returns {Promise<string>} the language actually applied
 */
export async function initI18n() {
  const language = resolveLanguage();
  await loadLanguage(language);

  const applied = bundles.get(`common:${language}`) ? language : FALLBACK_LANGUAGE;
  activeLanguage = applied;
  document.documentElement.setAttribute("lang", applied);
  remember(applied);
  applyTranslations(document);

  const select = document.getElementById("language-select");
  fillLanguageSelector(select);
  select?.addEventListener("change", () => {
    setLanguage(select.value);
  });

  reveal();
  window.setTimeout(reveal, SAFETY_REVEAL_MS);
  return activeLanguage;
}

/** Announces a language change to assistive technologies. */
export function announceLanguageChange() {
  const region = document.getElementById("language-announcer");
  if (!region) {
    return;
  }
  region.textContent = t("lang.changed");
  window.setTimeout(() => {
    region.textContent = "";
  }, 4000);
}
