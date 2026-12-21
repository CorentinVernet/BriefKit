/**
 * The written brief.
 *
 * data/briefs/<id>/document.json declares the sections of the document and, for
 * each one, which answers feed it. A section with no answer is dropped, and the
 * numbering is recomputed afterwards so the document never shows a gap.
 *
 * Everything here returns plain data ({ number, title, rows: [{ label, value }] })
 * so the recap, the PDF, the clipboard and the email body all share one shape.
 */

import { t, tRaw, formatDate, formatCurrency } from "./i18n.js";
import { hasMockupContent, mockupSummaryRows, normalizeMockup } from "./mockup.js";

/** Identity block at the top of the document. */
export function briefIdentity() {
  return {
    title: t("document.title"),
    subtitle: t("document.subtitle"),
    date: t("document.createdOn", { date: formatDate(new Date()) }),
    disclaimer: t("document.disclaimer"),
    nonContractual: t("summary.nonContractual")
  };
}

/** Human-readable label of one option value. */
function optionLabel(field, value) {
  const options = field.__options ?? tRaw(field.optionsKey);
  if (options && typeof options === "object" && options[value] !== undefined) {
    return String(options[value]);
  }
  // Never let a technical identifier reach the document: check-schema fails the
  // build when this can happen, and this guard keeps a broken dataset readable.
  return "";
}

/**
 * One answer as readable text.
 * @param {object} field
 * @param {object} answer
 * @param {(presetId: string) => string} presetName
 * @returns {string}
 */
export function answerText(field, answer, presetName) {
  if (!answer) {
    return "";
  }
  if (answer.unknown) {
    return field.unknownAllowed === false ? "" : t("questionnaire.unknown");
  }
  if (answer.value === undefined || answer.value === null || answer.value === "") {
    return "";
  }

  switch (field.type) {
    case "slider":
      return answer.noMaximum ? t("questionnaire.noMaximum") : formatCurrency(Number(answer.value));
    case "boolean":
      return answer.value === true ? t("summary.yes") : "";
    case "radio":
    case "select":
      return optionLabel(field, answer.value);
    case "checkbox-group":
      return (Array.isArray(answer.value) ? answer.value : [])
        .map((value) => optionLabel(field, value))
        .filter(Boolean)
        .join(", ");
    case "preset":
      return presetName ? presetName(answer.value) : "";
    case "repeat":
      return (Array.isArray(answer.value) ? answer.value : [])
        .map((item, index) => {
          const parts = (field.fields ?? [])
            .map((subField) => {
              const text = answerText(subField, item?.[subField.id], presetName);
              return text ? `${t(subField.labelKey)}: ${text}` : "";
            })
            .filter(Boolean)
            .join(", ");
          return parts ? `${t("questionnaire.repeatItem", { number: index + 1 })} — ${parts}` : "";
        })
        .filter(Boolean)
        .join("\n");
    case "mockup":
      return "";
    default:
      return String(answer.value);
  }
}

/**
 * Builds the sections of the brief.
 * @param {object} input
 * @param {object} input.document
 * @param {object[]} input.steps
 * @param {Record<string, object>} input.answers
 * @param {(step: object, section: object, field: object) => boolean} input.isVisible
 * @param {object[]} input.presets
 * @returns {Array<{ number: number, id: string, title: string, rows: Array<{ label: string, value: string }> }>}
 */
export function buildBriefSections({ document, steps, answers, isVisible, presets }) {
  const stepsById = new Map(steps.map((step) => [step.id, step]));
  const sections = [];

  for (const declared of document.sections ?? []) {
    const rows = [];
    let mockup = null;

    if (declared.openPoints === true) {
      for (const step of steps) {
        for (const section of step.sections ?? []) {
          for (const field of section.fields ?? []) {
            const answer = answers[`${step.id}.${section.id}.${field.id}`];
            if (answer?.unknown && field.unknownAllowed !== false && isVisible(step, section, field)) {
              rows.push({ label: `${t(step.titleKey)} — ${t(field.labelKey)}`, value: t("questionnaire.unknown") });
            }
          }
        }
      }
    } else {
      for (const reference of declared.fields ?? []) {
        const step = stepsById.get(reference.step);
        const section = step?.sections?.find((item) => item.id === reference.section);
        const field = section?.fields?.find((item) => item.id === reference.id);
        if (!step || !section || !field || !isVisible(step, section, field)) {
          continue;
        }
        const answer = answers[`${step.id}.${section.id}.${field.id}`];
        if (field.type === "mockup") {
          if (!hasMockupContent(answer?.value)) {
            continue;
          }
          mockup = normalizeMockup(answer.value);
          rows.push(...mockupSummaryRows(mockup));
          continue;
        }
        const text = answerText(field, answer, (id) => presetName(presets, id));
        if (text === "") {
          continue;
        }
        rows.push({ label: t(field.labelKey), value: text });
      }
    }

    if (rows.length === 0 && !mockup) {
      continue;
    }
    sections.push({
      number: sections.length + 1,
      id: declared.id,
      title: t(declared.titleKey),
      rows,
      ...(mockup ? { mockup } : {})
    });
  }

  return sections;
}

/** Translated name of a preset; empty when the value names an unknown preset. */
function presetName(presets, id) {
  const preset = (presets ?? []).find((item) => item.id === id);
  if (preset) {
    return t(preset.nameKey);
  }
  return id === "custom" ? t("questionnaire.customPreset") : "";
}

/** The brief as plain text, for the clipboard and the mailto: body. */
export function briefToText({ identity, sections }) {
  const lines = [identity.title, identity.date, identity.disclaimer, ""];

  for (const section of sections) {
    lines.push(`${section.number}. ${section.title}`, "");
    for (const row of section.rows) {
      if (row.value.includes("\n")) {
        lines.push(`${row.label}:`);
        for (const line of row.value.split("\n")) {
          lines.push(`  ${line}`);
        }
      } else {
        lines.push(`${row.label}: ${row.value}`);
      }
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

/**
 * File name of the PDF: the brief id and the local date, never personal data.
 * @param {string} briefId
 * @param {Date} [date]
 */
export function briefFileName(briefId, date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `briefkit-${briefId}-${year}-${month}-${day}.pdf`;
}

/** Sections ready for the PDF writer, numbered in the title. */
export function briefGroups(sections) {
  return sections.map((section) => ({
    title: `${section.number}. ${section.title}`,
    rows: section.rows,
    images: section.images ?? []
  }));
}
