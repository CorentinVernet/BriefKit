/**
 * Theme switch: system preference by default, explicit choice on request.
 * The choice is remembered; the boot script applies it before the first paint.
 */

import { storageKeys } from "./store.js";

const DARK = "dark";
const LIGHT = "light";

function storedTheme() {
  try {
    const value = window.localStorage.getItem(storageKeys.theme);
    return value === DARK || value === LIGHT ? value : null;
  } catch {
    return null;
  }
}

function rememberTheme(theme) {
  try {
    window.localStorage.setItem(storageKeys.theme, theme);
  } catch {
    // Storage blocked: the theme still applies for this visit.
  }
}

/** @returns {"dark" | "light"} the theme currently in effect. */
export function getActiveTheme() {
  const explicit = storedTheme();
  if (explicit) {
    return explicit;
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? DARK : LIGHT;
}

/**
 * Wires the switch. The label is provided by the caller so it follows the
 * active language.
 * @param {HTMLButtonElement | null} button
 * @param {() => string} label
 * @returns {() => void} a function that refreshes the label
 */
export function initThemeToggle(button, label) {
  const refresh = () => {
    if (!button) {
      return;
    }
    const text = label();
    button.setAttribute("aria-label", text);
    const span = button.querySelector(".theme-toggle__label");
    if (span) {
      span.textContent = text;
    }
  };

  button?.addEventListener("click", () => {
    const next = getActiveTheme() === DARK ? LIGHT : DARK;
    document.documentElement.setAttribute("data-theme", next);
    rememberTheme(next);
    refresh();
  });

  refresh();
  return refresh;
}