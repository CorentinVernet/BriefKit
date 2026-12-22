#!/usr/bin/env node
/**
 * Schema check (never deployed).
 *
 *   node tools/check-schema.mjs
 *
 * This is the guard that the two previous sites did not have. It fails the build
 * on any inconsistency that would reach the visitor as a raw identifier, an
 * impossible answer or a duplicated question:
 *
 *  1. a preset value that does not exist in the option list of its field
 *     (the real bug: `ssd-fast` instead of `ssdFast`, `quiet` instead of
 *     `silent`, which made the identifier itself appear in the PDF);
 *  2. a `showIf` clause naming a field or an option that does not exist;
 *  3. an option list that contains its own "I don't know" while the generic
 *     checkbox is also rendered — the duplicate found on 27 fields;
 *  4. a required field that the generic "I don't know" can bypass;
 *  5. an option list whose values have no label in one of the six languages,
 *     and a label/help key that does not exist;
 *  6. a document section pointing at a field that does not exist, or an answer
 *     that could be printed without a readable label.
 */

import path from "node:path";
import {
  LANGUAGES,
  loadBriefs,
  loadSocle,
  loadCommon,
  collectFields,
  lookup,
  Report
} from "./lib/load.mjs";

const report = new Report("Schema");

/** Field types the engine knows how to render. */
const FIELD_TYPES = new Set([
  "text", "email", "tel", "url", "number", "textarea",
  "radio", "checkbox-group", "select", "slider", "repeat", "boolean", "preset", "mockup", "notice"
]);

/** Types that cannot exist without an option list. */
const NEEDS_OPTIONS = new Set(["radio", "checkbox-group", "select"]);

/** Values that mean "I don't know" and must never appear inside an option list. */
const UNKNOWN_VALUES = new Set(["unknown", "advice", "noidea", "dontknow"]);

/** Resolves a key in the brief bundle first, then in the common bundle, for one language. */
function resolveKey(key, briefBundle, commonBundle) {
  if (typeof key !== "string" || key === "") {
    return undefined;
  }
  const fromBrief = lookup(briefBundle, key);
  if (fromBrief !== undefined) {
    return fromBrief;
  }
  return lookup(commonBundle, key);
}

const socle = await loadSocle();
const common = await loadCommon();
const { manifest, briefs } = await loadBriefs();
const socleSteps = socle.steps ?? [];

/** Option groups of the default language, used by field-level clauses. */
let currentOptionGroups = {};

/* ---------- Manifest ---------- */

const seenIds = new Set();
for (const entry of manifest.briefs ?? []) {
  if (!/^[a-z0-9-]+$/.test(entry.id ?? "")) {
    report.error(`data/briefs.json: invalid brief id "${entry.id}" (expected [a-z0-9-]+)`);
  }
  if (seenIds.has(entry.id)) {
    report.error(`data/briefs.json: duplicate brief id "${entry.id}"`);
  }
  seenIds.add(entry.id);

  if (!["active", "draft"].includes(entry.status)) {
    report.error(`data/briefs.json: brief "${entry.id}" has status "${entry.status}" (expected active or draft)`);
  }
  for (const language of LANGUAGES) {
    if (!entry.names?.[language]) {
      report.error(`data/briefs.json: brief "${entry.id}" has no name in "${language}"`);
    }
    if (!entry.summaries?.[language]) {
      report.error(`data/briefs.json: brief "${entry.id}" has no summary in "${language}"`);
    }
  }
}

/* ---------- Steps, order and fields ---------- */

for (const brief of briefs) {
  const label = `data/briefs/${brief.id}`;
  if (brief.missing.length > 0) {
    report.error(`${label}: missing file(s) ${brief.missing.join(", ")}`);
    continue;
  }

  const ownSteps = brief.questionnaire.steps ?? [];
  const ownIds = new Set();
  for (const step of ownSteps) {
    if (ownIds.has(step.id)) {
      report.error(`${label}: duplicate step id "${step.id}"`);
    }
    if (socleSteps.some((socleStep) => socleStep.id === step.id)) {
      report.error(`${label}: step "${step.id}" collides with a shared step of data/socle.json`);
    }
    ownIds.add(step.id);
  }

  const order = brief.questionnaire.order;
  if (order !== undefined) {
    if (!Array.isArray(order) || order.length === 0) {
      report.error(`${label}: "order" must be a non-empty array of step ids`);
    } else {
      for (const id of order) {
        if (!ownIds.has(id) && !socleSteps.some((step) => step.id === id)) {
          report.error(`${label}: "order" names unknown step "${id}"`);
        }
      }
      for (const id of ownIds) {
        if (!order.includes(id)) {
          report.warn(`${label}: step "${id}" is not listed in "order" (it will be appended last)`);
        }
      }
    }
  }

  const allSteps = [...ownSteps, ...socleSteps];
  const sharedOverrides = brief.questionnaire.sharedOverrides;
  if (sharedOverrides !== undefined) {
    if (!sharedOverrides || typeof sharedOverrides !== "object" || Array.isArray(sharedOverrides)) {
      report.error(`${label}: "sharedOverrides" must be an object keyed by shared step id`);
    } else {
      for (const [stepId, patches] of Object.entries(sharedOverrides)) {
        const step = socleSteps.find((item) => item.id === stepId);
        if (!step) {
          report.error(`${label}: sharedOverrides names unknown shared step "${stepId}"`);
          continue;
        }
        if (!patches || typeof patches !== "object" || Array.isArray(patches)) {
          report.error(`${label}: sharedOverrides["${stepId}"] must be an object keyed by section.field`);
          continue;
        }
        for (const [fieldPath, patch] of Object.entries(patches)) {
          const [sectionId, fieldId] = fieldPath.split(".");
          const field = step.sections?.find((item) => item.id === sectionId)?.fields?.find((item) => item.id === fieldId);
          if (!field) {
            report.error(`${label}: sharedOverrides["${stepId}"] names unknown field "${fieldPath}"`);
            continue;
          }
          if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
            report.error(`${label}: sharedOverrides["${stepId}.${fieldPath}"] must be an object`);
            continue;
          }
          for (const [property, value] of Object.entries(patch)) {
            if (!["hidden", "min", "max", "step", "allowNoMaximum"].includes(property)) {
              report.error(
                `${label}: sharedOverrides["${stepId}.${fieldPath}"] uses unsupported property "${property}"`
              );
            } else if (property === "hidden" || property === "allowNoMaximum") {
              if (typeof value !== "boolean") {
                report.error(`${label}: sharedOverrides["${stepId}.${fieldPath}"].${property} must be a boolean`);
              }
            } else if (!Number.isFinite(value)) {
              report.error(`${label}: sharedOverrides["${stepId}.${fieldPath}"].${property} must be a number`);
            }
          }
        }
      }
    }
  }
  const fields = collectFields(allSteps);
  const optionGroupsByLanguage = {};

  /* Option lists, per language. */
  for (const language of LANGUAGES) {
    optionGroupsByLanguage[language] = {};
    for (const { field } of fields) {
      if (!field.optionsKey) {
        continue;
      }
      const options = resolveKey(field.optionsKey, brief.i18n[language], common[language]);
      if (!options || typeof options !== "object") {
        report.error(
          `${label}: field "${field.id}" (${language}) has no option list for key "${field.optionsKey}"`
        );
        continue;
      }
      const values = Object.keys(options).filter((value) => UNKNOWN_VALUES.has(value.toLowerCase()));
      for (const value of values) {
        report.error(
          `${label}: option list "${field.optionsKey}" (${language}) contains "${value}": ` +
            `the generic "I don't know" checkbox is the single mechanism, so this is a duplicate`
        );
      }
      optionGroupsByLanguage[language][field.optionsKey] = Object.keys(options);
      for (const [value, text] of Object.entries(options)) {
        if (typeof text !== "string" || text.trim() === "") {
          report.error(`${label}: option "${field.optionsKey}.${value}" (${language}) has no label`);
        }
      }
    }
  }

  /* Field-level rules, checked once (language independent). */
  currentOptionGroups = optionGroupsByLanguage[LANGUAGES[0]] ?? {};
  for (const { field, step, section, path: fieldPath } of fields) {
    if (!FIELD_TYPES.has(field.type)) {
      report.error(`${label}: field "${fieldPath}" has unknown type "${field.type}"`);
      continue;
    }
    if (NEEDS_OPTIONS.has(field.type) && !field.optionsKey) {
      report.error(`${label}: field "${fieldPath}" of type ${field.type} has no optionsKey`);
    }
    if (field.type === "notice") {
      if (!field.textKey) {
        report.error(`${label}: notice "${fieldPath}" has no textKey`);
      }
      continue;
    }
    if (!field.labelKey) {
      report.error(`${label}: field "${fieldPath}" has no labelKey`);
    }

    // A required field must not be satisfiable by "I don't know": that is exactly
    // how a mandatory question becomes optional without anyone noticing.
    if (field.required === true && field.unknownAllowed !== false) {
      report.error(
        `${label}: field "${fieldPath}" is required but keeps the generic "I don't know" ` +
          `(set "unknownAllowed": false)`
      );
    }

    if (field.showIf) {
      checkShowIf(field.showIf, `${label}: field "${fieldPath}"`, step, section, allSteps);
    }

    for (const language of LANGUAGES) {
      const briefBundle = brief.i18n[language];
      if (!resolveKey(field.labelKey, briefBundle, common[language])) {
        report.error(`${label}: labelKey "${field.labelKey}" of "${fieldPath}" is missing in "${language}"`);
      }
      if (field.helpKey && !resolveKey(field.helpKey, briefBundle, common[language])) {
        report.error(`${label}: helpKey "${field.helpKey}" of "${fieldPath}" is missing in "${language}"`);
      }
      if (field.type === "notice" && field.textKey && !resolveKey(field.textKey, briefBundle, common[language])) {
        report.error(`${label}: textKey "${field.textKey}" of "${fieldPath}" is missing in "${language}"`);
      }
    }
  }

  /* Section-level conditions. */
  for (const step of ownSteps) {
    for (const section of step.sections ?? []) {
      if (!section.showIf) {
        continue;
      }
      const where = `${label}: section "${step.id}.${section.id}"`;
      if (typeof section.showIf === "string") {
        if (!fieldAt(allSteps, section.showIf)) {
          report.error(`${where}: showIf names unknown answer path "${section.showIf}"`);
        }
      } else if (Array.isArray(section.showIf.includes)) {
        const target = fieldAt(allSteps, section.showIf.field);
        if (!target) {
          report.error(`${where}: showIf names unknown field "${section.showIf.field}"`);
        } else if (target.field.type !== "checkbox-group") {
          report.error(`${where}: showIf.includes needs a checkbox-group, "${section.showIf.field}" is ${target.field.type}`);
        } else {
          const values = optionGroupsByLanguage[LANGUAGES[0]][target.field.optionsKey] ?? [];
          for (const value of section.showIf.includes) {
            if (!values.includes(value)) {
              report.error(`${where}: showIf.includes names unknown option "${value}" of "${section.showIf.field}"`);
            }
          }
        }
      } else if (Array.isArray(section.showIf.any)) {
        for (const clause of section.showIf.any) {
          checkClause(clause, where, step, section, allSteps, optionGroupsByLanguage[LANGUAGES[0]]);
        }
      } else {
        report.error(`${where}: unrecognised showIf shape`);
      }
    }
  }

  /* Presets: every value must exist in the option list of its field. */
  const presetTargets = new Set();
  for (const { field } of fields) {
    for (const target of field.applyToSteps ?? (field.applyToStep ? [field.applyToStep] : [])) {
      presetTargets.add(target);
    }
  }

  for (const preset of brief.presets?.presets ?? []) {
    const where = `${label}: preset "${preset.id}"`;
    if (!resolveKey(preset.nameKey, brief.i18n[LANGUAGES[0]], common[LANGUAGES[0]])) {
      report.error(`${where}: nameKey "${preset.nameKey}" is missing`);
    }
    if (!resolveKey(preset.summaryKey, brief.i18n[LANGUAGES[0]], common[LANGUAGES[0]])) {
      report.error(`${where}: summaryKey "${preset.summaryKey}" is missing`);
    }
    if (presetTargets.size === 0) {
      report.warn(`${where}: no field applies presets (applyToStep/applyToSteps), values will never be used`);
    }

    for (const [fieldId, value] of Object.entries(preset.values ?? {})) {
      const target = fields.find((item) => item.field.id === fieldId);
      if (!target) {
        report.error(`${where}: value for unknown field "${fieldId}"`);
        continue;
      }
      const options = target.field.optionsKey
        ? optionGroupsByLanguage[LANGUAGES[0]][target.field.optionsKey]
        : null;

      if (Array.isArray(value)) {
        if (target.field.type !== "checkbox-group") {
          report.error(`${where}: "${fieldId}" is a ${target.field.type}, expected a single value`);
          continue;
        }
        for (const item of value) {
          if (options && !options.includes(item)) {
            report.error(
              `${where}: value "${item}" does not exist in the options of "${fieldId}" ` +
                `(available: ${options.join(", ")})`
            );
          }
        }
      } else if (options) {
        if (!options.includes(String(value))) {
          report.error(
            `${where}: value "${value}" does not exist in the options of "${fieldId}" ` +
              `(available: ${options.join(", ")})`
          );
        }
      } else if (target.field.type === "boolean" && typeof value !== "boolean") {
        report.error(`${where}: "${fieldId}" is a boolean, value must be true or false`);
      } else if (["number", "slider"].includes(target.field.type) && typeof value !== "number") {
        report.error(`${where}: "${fieldId}" is numeric, value must be a number`);
      }
    }
  }

  /* Document references. */
  if (brief.document) {
    const seenSections = new Set();
    for (const section of brief.document.sections ?? []) {
      const where = `${label}: document section "${section.id}"`;
      if (seenSections.has(section.id)) {
        report.error(`${where}: duplicate section id`);
      }
      seenSections.add(section.id);
      if (!resolveKey(section.titleKey, brief.i18n[LANGUAGES[0]], common[LANGUAGES[0]])) {
        report.error(`${where}: titleKey "${section.titleKey}" is missing`);
      }
      if (section.openPoints !== true) {
        if (!Array.isArray(section.fields) || section.fields.length === 0) {
          report.error(`${where}: no fields and not an openPoints section`);
        }
        for (const reference of section.fields ?? []) {
          const target = fieldAt(allSteps, `${reference.step}.${reference.section}.${reference.id}`);
          if (!target) {
            report.error(
              `${where}: references unknown field "${reference.step}.${reference.section}.${reference.id}"`
            );
          }
        }
      }
    }

    // An answer that no section prints is an answer the visitor gave for nothing.
    const referenced = new Set();
    for (const section of brief.document.sections ?? []) {
      for (const reference of section.fields ?? []) {
        referenced.add(`${reference.step}.${reference.section}.${reference.id}`);
      }
    }
    for (const { field, path: fieldPath } of fields) {
      if (field.type === "notice" || field.preference === true || field.notPrinted === true) {
        continue;
      }
      if (!referenced.has(fieldPath)) {
        report.warn(`${label}: answer "${fieldPath}" is asked but never printed in the document`);
      }
    }
  } else {
    report.error(`${label}: document.json is required`);
  }
}

/**
 * Validates one `showIf` clause: the field must exist, and every option it names
 * must exist in that field's list.
 */
function checkClause(clause, where, step, section, allSteps, optionGroups) {
  if (!clause || typeof clause !== "object" || !clause.field) {
    report.error(`${where}: a showIf clause has no "field"`);
    return;
  }
  const fullPath = clause.field.includes(".")
    ? clause.field
    : `${step.id}.${section.id}.${clause.field}`;
  const target = fieldAt(allSteps, fullPath);
  if (!target) {
    report.error(`${where}: showIf names unknown field "${clause.field}"`);
    return;
  }

  const candidates = [];
  if (Array.isArray(clause.in)) {
    candidates.push(...clause.in);
  }
  if (Array.isArray(clause.containsAny)) {
    candidates.push(...clause.containsAny);
  }
  if ("equals" in clause) {
    candidates.push(clause.equals);
  }
  if (candidates.length === 0) {
    return;
  }

  const options = target.field.optionsKey ? optionGroups[target.field.optionsKey] : null;
  if (!options) {
    return; // A free-text or numeric field: any value is legitimate.
  }
  for (const value of candidates) {
    if (!options.includes(String(value))) {
      report.error(
        `${where}: showIf names option "${value}" which does not exist in "${clause.field}" ` +
          `(available: ${options.join(", ")})`
      );
    }
  }
}

function checkShowIf(showIf, where, step, section, allSteps) {
  if (Array.isArray(showIf.all)) {
    for (const clause of showIf.all) {
      checkClause(clause, where, step, section, allSteps, currentOptionGroups);
    }
    return;
  }
  const clauses = Array.isArray(showIf.any) ? showIf.any : [showIf];
  for (const clause of clauses) {
    checkClause(clause, where, step, section, allSteps, currentOptionGroups);
  }
}

/** Finds a field by its answer path. */
function fieldAt(steps, fullPath) {
  const [stepId, sectionId, ...rest] = fullPath.split(".");
  const fieldId = rest.join(".");
  const step = steps.find((item) => item.id === stepId);
  const section = step?.sections?.find((item) => item.id === sectionId);
  const field = section?.fields?.find((item) => item.id === fieldId);
  return field ? { step, section, field } : null;
}

report.finish(
  `${briefs.length} brief(s), ${socleSteps.length} shared step(s), ${new Set(briefs.flatMap((brief) => (brief.questionnaire?.steps ?? []).map((step) => `${brief.id}/${step.id}`))).size} own step(s)`
);
