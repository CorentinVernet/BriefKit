/**
 * Shared loader for the check scripts (never deployed).
 *
 * Reads the data files and the i18n bundles from disk so a check can reason about
 * the whole project without a browser.
 */

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

export const LANGUAGES = ["en", "fr", "es", "de", "it", "pt"];
export const FALLBACK_LANGUAGE = "en";

export const ROOT = process.cwd();
export const DATA = path.join(ROOT, "data");

export async function readJson(filePath) {
  const raw = await readFile(filePath, "utf8");
  return JSON.parse(raw);
}

export async function exists(filePath) {
  try {
    await readFile(filePath, "utf8");
    return true;
  } catch {
    return false;
  }
}

/** Flattens a bundle to dotted keys, ignoring objects that hold an option list. */
export function flatten(value, prefix = "", out = {}) {
  for (const [key, child] of Object.entries(value)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (child && typeof child === "object" && !Array.isArray(child)) {
      flatten(child, full, out);
    } else {
      out[full] = child;
    }
  }
  return out;
}

/** Dotted lookup, the same rule the runtime uses. */
export function lookup(bundle, key) {
  return key.split(".").reduce((value, part) => (value == null ? undefined : value[part]), bundle);
}

/**
 * Every brief declared in data/briefs.json, with its data and its six bundles.
 * A brief whose files are missing is returned with `missing` describing what is
 * absent, so a check can report it instead of crashing.
 */
export async function loadBriefs() {
  const manifest = await readJson(path.join(DATA, "briefs.json"));
  const briefs = [];

  for (const entry of manifest.briefs ?? []) {
    const dir = path.join(DATA, "briefs", entry.id);
    const brief = { entry, id: entry.id, dir, missing: [] };

    for (const file of ["questionnaire.json", "document.json", "presets.json"]) {
      const full = path.join(dir, file);
      if (await exists(full)) {
        brief[file.replace(".json", "")] = await readJson(full);
      } else {
        brief[file.replace(".json", "")] = null;
        brief.missing.push(file);
      }
    }

    brief.i18n = {};
    for (const language of LANGUAGES) {
      const full = path.join(dir, "i18n", `${language}.json`);
      brief.i18n[language] = (await exists(full)) ? await readJson(full) : null;
      if (!brief.i18n[language]) {
        brief.missing.push(`i18n/${language}.json`);
      }
    }

    briefs.push(brief);
  }

  return { manifest, briefs };
}

/** The six common bundles. */
export async function loadCommon() {
  const common = {};
  for (const language of LANGUAGES) {
    common[language] = await readJson(path.join(DATA, "i18n", "common", `${language}.json`));
  }
  return common;
}

/** data/socle.json */
export async function loadSocle() {
  return readJson(path.join(DATA, "socle.json"));
}

/**
 * Every field of a brief, with its step, section and answer path.
 * Shared steps come from socle.json, so they are checked once for all briefs.
 */
export function collectFields(steps) {
  const fields = [];
  for (const step of steps) {
    for (const section of step.sections ?? []) {
      for (const field of section.fields ?? []) {
        fields.push({ field, step, section, path: `${step.id}.${section.id}.${field.id}` });
      }
    }
  }
  return fields;
}

/** Recursively lists the JSON files of a directory (non-recursive here). */
export async function listFiles(dir, extension) {
  try {
    return (await readdir(dir)).filter((file) => file.endsWith(extension));
  } catch {
    return [];
  }
}

/** Collects a readable report and exits non-zero when it holds an error. */
export class Report {
  constructor(title) {
    this.title = title;
    this.errors = [];
    this.warnings = [];
  }

  error(message) {
    this.errors.push(message);
  }

  warn(message) {
    this.warnings.push(message);
  }

  finish(summary) {
    if (this.errors.length === 0) {
      console.log(`✓ ${this.title}: ${summary}`);
      for (const warning of this.warnings) {
        console.warn(`  ! ${warning}`);
      }
      return true;
    }
    console.error(`✗ ${this.title}: ${this.errors.length} problem(s) found.`);
    for (const error of this.errors) {
      console.error(`  - ${error}`);
    }
    for (const warning of this.warnings) {
      console.warn(`  ! ${warning}`);
    }
    process.exitCode = 1;
    return false;
  }
}