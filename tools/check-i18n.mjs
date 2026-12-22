#!/usr/bin/env node
/**
 * Translation check (never deployed).
 *
 *   node tools/check-i18n.mjs
 *
 * Fails when:
 *  - a language does not have exactly the same keys as English, in the common
 *    bundle or in any brief;
 *  - a brief bundle redefines a common key (the fallback would never apply and
 *    two contradictory texts would live side by side);
 *  - a value is empty, or a `{placeholder}` differs between languages;
 *  - the language lists of assets/js/i18n.js and assets/js/language-boot.js
 *    disagree, or a language has no native name in the selector.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { LANGUAGES, FALLBACK_LANGUAGE, ROOT, flatten, loadBriefs, loadCommon, Report } from "./lib/load.mjs";

const report = new Report("Translations");

const placeholders = (value) =>
  [...String(value).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

/** Compares one bundle set against the English reference. */
function compareSets(label, bundles) {
  const reference = bundles[FALLBACK_LANGUAGE];
  if (!reference) {
    report.error(`${label}: no English bundle to compare against`);
    return;
  }
  const referenceKeys = Object.keys(flatten(reference)).sort();
  if (referenceKeys.length === 0) {
    report.error(`${label}: the English bundle is empty`);
  }

  for (const language of LANGUAGES) {
    const bundle = bundles[language];
    if (!bundle) {
      report.error(`${label}: bundle "${language}" is missing`);
      continue;
    }
    const keys = Object.keys(flatten(bundle)).sort();
    const missing = referenceKeys.filter((key) => !keys.includes(key));
    const extra = keys.filter((key) => !referenceKeys.includes(key));

    for (const key of missing) {
      report.error(`${label}/${language}: missing key "${key}"`);
    }
    for (const key of extra) {
      report.error(`${label}/${language}: unknown key "${key}" (not in English)`);
    }

    const flat = flatten(bundle);
    for (const [key, value] of Object.entries(flat)) {
      if (typeof value === "string" && value.trim() === "") {
        report.error(`${label}/${language}: "${key}" is empty`);
      }
      const expected = placeholders(flatten(reference)[key] ?? "");
      const actual = placeholders(value);
      if (expected.join(",") !== actual.join(",")) {
        report.error(
          `${label}/${language}: "${key}" uses placeholders [${actual.join(", ")}] ` +
            `instead of [${expected.join(", ")}]`
        );
      }
    }
  }
}

/* ---------- Common bundle ---------- */

const common = await loadCommon();
compareSets("common", common);

// The contact notice must point to the remember option instead of promising an
// unconditional 30-day retention.
for (const language of LANGUAGES) {
  const notice = common[language]?.steps?.contact?.notice ?? "";
  const remember = common[language]?.steps?.contact?.remember ?? "";
  if (remember && !notice.includes(remember)) {
    report.error(`common/${language}: the contact notice does not mention the remember option`);
  }
}

// Choice order is data order: check the three lists whose order is part of the
// questionnaire contract, in every language.
const expectedOptionOrders = {
  "questionnaire.options.monthlyBudgets": ["0-10", "10-30", "30-75", "75-150", "150+"],
  "questionnaire.options.urgency": ["asap", "3months", "6months", "later"],
  "questionnaire.options.flexibility": ["fixed", "little", "flexible"]
};
const valueAt = (object, key) => key.split(".").reduce((value, part) => value?.[part], object);
for (const language of LANGUAGES) {
  for (const [key, expected] of Object.entries(expectedOptionOrders)) {
    const actual = Object.keys(valueAt(common[language], key) ?? {});
    if (actual.join(",") !== expected.join(",")) {
      report.error(
        `common/${language}: "${key}" order is [${actual.join(", ")}], expected [${expected.join(", ")}]`
      );
    }
  }
}

/* ---------- Brief bundles ---------- */

const { briefs } = await loadBriefs();
const commonKeys = new Set(Object.keys(flatten(common[FALLBACK_LANGUAGE])));

for (const brief of briefs) {
  compareSets(`briefs/${brief.id}`, brief.i18n);

  const briefKeys = Object.keys(flatten(brief.i18n[FALLBACK_LANGUAGE] ?? {}));
  for (const key of briefKeys) {
    if (commonKeys.has(key)) {
      report.error(
        `briefs/${brief.id}: key "${key}" is already defined in the common bundle; ` +
          `a brief must not redefine a shared key`
      );
    }
  }
}

/* ---------- Language lists ---------- */

const i18nSource = await readFile(path.join(ROOT, "assets", "js", "i18n.js"), "utf8");
const bootSource = await readFile(path.join(ROOT, "assets", "js", "language-boot.js"), "utf8");

const listFrom = (source, label) => {
  const match = /SUPPORTED_LANGUAGES\s*=\s*\[([^\]]*)\]/.exec(source);
  if (!match) {
    report.error(`${label}: SUPPORTED_LANGUAGES not found`);
    return [];
  }
  return [...match[1].matchAll(/"([a-z]{2})"/g)].map((item) => item[1]);
};

const engineList = listFrom(i18nSource, "assets/js/i18n.js");
const bootList = listFrom(bootSource, "assets/js/language-boot.js");

if (engineList.join(",") !== bootList.join(",")) {
  report.error(`language lists disagree: i18n.js [${engineList}] vs language-boot.js [${bootList}]`);
}
if (engineList.join(",") !== LANGUAGES.join(",")) {
  report.error(`language list [${engineList}] does not match the checked languages [${LANGUAGES}]`);
}

for (const language of LANGUAGES) {
  if (!new RegExp(`\\b${language}\\s*:`).test(i18nSource)) {
    report.error(`assets/js/i18n.js: no native name for "${language}" in LANGUAGE_NAMES`);
  }
  const bundle = common[language];
  if (!bundle) {
    report.error(`common/${language}.json is missing`);
  }
}

report.finish(
  `${LANGUAGES.length} languages, ${commonKeys.size} common keys, ${briefs.length} brief(s) checked`
);
