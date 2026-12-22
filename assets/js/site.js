/**
 * Site configuration, read once from site.config.json.
 *
 * The published address, the currency and the default language live in that one
 * file so a change never has to be hunted through the HTML (see
 * tools/set-domain.mjs). This module only exposes the loaded values.
 */

const CONFIG_URL = "/site.config.json";

const DEFAULTS = {
  name: "BriefKit",
  url: "",
  defaultLanguage: "en",
  currency: "EUR",
  currencyByLanguage: {},
  contactStorageDays: 30,
  draftStorageDays: 30
};

export let SITE = { ...DEFAULTS };

/**
 * Loads site.config.json. A failure is not fatal: the defaults keep the site
 * working (the amount of contact retention is the only value with a real effect).
 * @returns {Promise<object>}
 */
export async function loadSite() {
  try {
    const response = await fetch(CONFIG_URL, { cache: "no-cache" });
    if (response.ok) {
      const data = await response.json();
      SITE = { ...DEFAULTS, ...data };
    }
  } catch {
    // Keep the defaults.
  }
  return SITE;
}

/** The published address without its trailing slash, for canonical URLs. */
export function siteOrigin() {
  return String(SITE.url || "").replace(/\/+$/, "");
}
