/**
 * Small entry point for the static privacy and legal pages.
 *
 * They share the header, the footer, the language switch and the theme switch
 * with the questionnaire, but they do not boot the questionnaire router.
 */

import { loadSite } from "./site.js";
import { initI18n, announceLanguageChange, LANGUAGE_CHANGE_EVENT, t } from "./i18n.js";
import { initThemeToggle, getActiveTheme } from "./theme.js";
import { clearAllData } from "./store.js";
import { initSkipLink } from "./skip-link.js";

async function boot() {
  initSkipLink();
  await loadSite();
  await initI18n();

  const refreshThemeLabel = initThemeToggle(
    document.getElementById("theme-toggle"),
    () => (getActiveTheme() === "dark" ? t("header.themeLight") : t("header.darkTheme"))
  );

  document.addEventListener(LANGUAGE_CHANGE_EVENT, () => {
    refreshThemeLabel();
    announceLanguageChange();
  });

  const erase = () => {
    if (!window.confirm(t("dialog.message"))) {
      return;
    }
    clearAllData();
    window.location.href = "/";
  };

  document.getElementById("clear-data")?.addEventListener("click", erase);
  document.getElementById("clear-data-inline")?.addEventListener("click", erase);
}

boot();
