/**
 * Schema versioning of the stored answers.
 *
 * Each brief declares a `schemaVersion` in data/briefs.json, and its
 * data/briefs/<id>/questionnaire.json repeats it. When the shape of a brief
 * changes, a migration is registered here, under the brief id: the key is the
 * version being migrated *from*, and the function returns the answers at the
 * next version.
 *
 * Rules:
 *  - an answer that no longer matches a field is dropped, never guessed. What is
 *    dropped is reported back so the caller can tell the visitor (the wording is
 *    in the socle, so the engine stays the only owner of this behaviour);
 *  - stored data from a newer version than the code is discarded rather than
 *    half-understood: a downgraded deployment must not corrupt a visitor's work;
 *  - an unknown brief is discarded, so a renamed brief cannot inherit how it
 *    used to be answered.
 */

/**
 * @typedef {(answers: Record<string, object>) => Record<string, object>} Migration
 */

/** @type {Record<string, Record<number, Migration>>} */
const MIGRATIONS = {
  demo: {},
  pc: {
    1: (answers) => {
      const stepBySection = {
        performance: "performance",
        storage: "performance",
        cooling: "case",
        case: "case",
        connectivity: "connectivity",
        software: "software"
      };
      const migrated = {};

      for (const [path, answer] of Object.entries(answers)) {
        if (!path.startsWith("customize.")) {
          migrated[path] = answer;
          continue;
        }
        const [, section, ...rest] = path.split(".");
        const step = stepBySection[section];
        if (!step || rest.length === 0) {
          continue;
        }
        migrated[`${step}.${section}.${rest.join(".")}`] = answer;
      }

      return migrated;
    }
  }
};

/**
 * Applies the migration chain of one brief.
 * @param {string} briefId
 * @param {{ answers: Record<string, object>, schemaVersion: number }} stored
 * @param {number} targetVersion
 * @returns {{ answers: Record<string, object>, migrated: boolean, compatible: boolean }}
 */
export function migrateProgress(briefId, stored, targetVersion) {
  const from = Number(stored.schemaVersion) || 0;
  const target = Number(targetVersion) || 0;

  if (from === target) {
    return { answers: stored.answers ?? {}, migrated: false, compatible: true };
  }
  if (from > target) {
    return { answers: {}, migrated: false, compatible: false };
  }

  const chain = MIGRATIONS[briefId];
  if (!chain) {
    return { answers: {}, migrated: false, compatible: false };
  }

  let answers = { ...(stored.answers ?? {}) };
  for (let version = from; version < target; version += 1) {
    const step = chain[version];
    if (typeof step !== "function") {
      return { answers: {}, migrated: false, compatible: false };
    }
    answers = step(answers);
  }
  return { answers, migrated: true, compatible: true };
}

/**
 * Keeps only the answers that still have a field, and whose value still exists
 * in the field's option list. This is what stops a removed option from being
 * exported as a raw identifier, and what turns a preset pointing at a vanished
 * value into something check-schema reports at build time.
 *
 * @param {Record<string, object>} answers keyed by "step.section.field"
 * @param {Map<string, object>} fieldsByPath
 * @returns {{ answers: Record<string, object>, dropped: string[] }}
 */
export function pruneAnswers(answers, fieldsByPath) {
  const kept = {};
  const dropped = [];

  for (const [path, answer] of Object.entries(answers ?? {})) {
    const field = fieldsByPath.get(path);
    if (!field || !answer || typeof answer !== "object") {
      dropped.push(path);
      continue;
    }

    const pruned = { ...answer };
    if (Array.isArray(pruned.value)) {
      pruned.value = pruned.value.filter((value) => optionExists(field, value));
      if (pruned.value.length === 0 && answer.value.length > 0) {
        dropped.push(path);
        continue;
      }
    } else if (typeof pruned.value === "string" && pruned.value !== "") {
      if (!optionExists(field, pruned.value)) {
        dropped.push(path);
        continue;
      }
    }

    if (field.unknownAllowed === false && pruned.unknown) {
      pruned.unknown = false;
      pruned.value = pruned.value ?? "";
    }
    kept[path] = pruned;
  }

  return { answers: kept, dropped };
}

/**
 * A free-text or numeric field accepts anything; only a list of options can
 * invalidate a stored value.
 */
function optionExists(field, value) {
  if (!field.optionsKey) {
    return true;
  }
  const options = field.__options;
  if (!options || typeof options !== "object") {
    return true;
  }
  return Object.prototype.hasOwnProperty.call(options, value);
}
