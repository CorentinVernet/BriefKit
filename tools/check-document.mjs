#!/usr/bin/env node
/**
 * Document coherence check (never deployed).
 *
 *   node tools/check-document.mjs
 *
 * data/briefs/<id>/document.json decides what the written brief shows. This
 * check verifies that the structure is coherent before anything is exported:
 *  - every section has a title in the six languages;
 *  - an `openPoints` section carries no fields, and a normal section carries some;
 *  - every `sources` entry names a step that exists, so the "Edit" link resolves;
 *  - every step of the brief is reachable from at least one section, so no answer
 *    is collected and then forgotten;
 *  - the document declares a title and a subtitle.
 */

import { LANGUAGES, loadBriefs, loadSocle, loadCommon, lookup, Report } from "./lib/load.mjs";

const report = new Report("Document");

const socle = await loadSocle();
const common = await loadCommon();
const { briefs } = await loadBriefs();

function resolveKey(key, briefBundle, commonBundle) {
  const fromBrief = lookup(briefBundle, key);
  return fromBrief !== undefined ? fromBrief : lookup(commonBundle, key);
}

for (const brief of briefs) {
  const label = `data/briefs/${brief.id}`;
  const document = brief.document;
  if (!document) {
    report.error(`${label}: document.json is missing`);
    continue;
  }

  const steps = [...(brief.questionnaire.steps ?? []), ...(socle.steps ?? [])];
  const stepIds = new Set(steps.map((step) => step.id));
  const sections = document.sections ?? [];

  if (sections.length === 0) {
    report.error(`${label}: document.json declares no section`);
  }

  for (const language of LANGUAGES) {
    if (!resolveKey(document.titleKey, brief.i18n[language], common[language])) {
      report.error(`${label}: document titleKey "${document.titleKey}" is missing in "${language}"`);
    }
    if (document.subtitleKey && !resolveKey(document.subtitleKey, brief.i18n[language], common[language])) {
      report.error(`${label}: document subtitleKey "${document.subtitleKey}" is missing in "${language}"`);
    }
    for (const section of sections) {
      if (!resolveKey(section.titleKey, brief.i18n[language], common[language])) {
        report.error(`${label}: section "${section.id}" titleKey "${section.titleKey}" is missing in "${language}"`);
      }
    }
  }

  let numberedSections = 0;
  for (const section of sections) {
    const where = `${label}: section "${section.id}"`;
    if (section.openPoints === true) {
      if (Array.isArray(section.fields) && section.fields.length > 0) {
        report.error(`${where}: an openPoints section must not reference fields`);
      }
    } else {
      numberedSections += 1;
      if (!Array.isArray(section.fields) || section.fields.length === 0) {
        report.error(`${where}: no field and not an openPoints section`);
      }
    }
    for (const source of section.sources ?? []) {
      if (!stepIds.has(source)) {
        report.error(`${where}: sources names unknown step "${source}"`);
      }
    }
  }

  if (numberedSections === 0) {
    report.error(`${label}: the document has no numbered section, only an openPoints block`);
  }

  // Every step must be reachable, otherwise its answers are collected for nothing.
  const reachable = new Set();
  for (const section of sections) {
    for (const source of section.sources ?? []) {
      reachable.add(source);
    }
    for (const reference of section.fields ?? []) {
      reachable.add(reference.step);
    }
  }
  for (const step of steps) {
    if (!reachable.has(step.id)) {
      report.error(`${label}: step "${step.id}" is never printed by document.json`);
    }
  }
}

report.finish(`${briefs.length} brief(s): sections, sources and six-language titles coherent`);