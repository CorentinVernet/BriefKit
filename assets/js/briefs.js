/**
 * The brief registry.
 *
 * data/briefs.json is the only list of briefs: adding one is adding an entry
 * there plus a folder under data/briefs/<id>/. Nothing here knows any brief by
 * name, and no route is registered per brief.
 *
 * A brief never redeclares a shared step: data/socle.json holds the contact,
 * budget/schedule and remarks steps, and a brief only lists the order in which
 * its own steps and the shared ones appear.
 */

const MANIFEST_URL = "/data/briefs.json";
const SOCLE_URL = "/data/socle.json";
const BRIEF_BASE = "/data/briefs";

let manifestPromise = null;
let soclePromise = null;
const briefCache = new Map();

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`${url}: HTTP ${response.status}`);
  }
  return response.json();
}

/** @returns {Promise<object[]>} every brief declared by the manifest. */
export async function loadManifest() {
  manifestPromise ??= fetchJson(MANIFEST_URL).then((data) => (Array.isArray(data.briefs) ? data.briefs : []));
  return manifestPromise;
}

/** @returns {Promise<object[]>} the briefs the home page may list, in order. */
export async function loadActiveBriefs() {
  const briefs = await loadManifest();
  return briefs
    .filter((brief) => brief.status === "active")
    .slice()
    .sort((left, right) => (left.order ?? 0) - (right.order ?? 0));
}

/** @returns {object | undefined} the manifest entry of one brief. */
export async function findBrief(briefId) {
  const briefs = await loadManifest();
  return briefs.find((brief) => brief.id === briefId);
}

/** @returns {Promise<object>} data/socle.json */
export function loadSocle() {
  soclePromise ??= fetchJson(SOCLE_URL);
  return soclePromise;
}

/**
 * Composes the step list of a brief: its own steps plus the shared ones, in the
 * order the brief declares. Without an order, the shared contact step comes
 * first and the shared schedule and remarks come last.
 * @param {object[]} ownSteps
 * @param {object[]} socleSteps
 * @param {string[] | undefined} order
 * @returns {object[]}
 */
export function composeSteps(ownSteps, socleSteps, order) {
  const ownById = new Map(ownSteps.map((step) => [step.id, step]));
  const socleById = new Map(socleSteps.map((step) => [step.id, step]));

  const resolve = (id) => ownById.get(id) ?? socleById.get(id) ?? null;

  const defaultOrder = () => {
    const first = socleSteps.filter((step) => step.id === "contact");
    const last = socleSteps.filter((step) => step.id !== "contact");
    return [...first, ...ownSteps, ...last].map((step) => step.id);
  };

  const ids = Array.isArray(order) && order.length > 0 ? order : defaultOrder();
  const steps = [];
  const seen = new Set();

  for (const id of ids) {
    if (seen.has(id)) {
      continue;
    }
    const step = resolve(id);
    if (!step) {
      continue;
    }
    seen.add(id);
    steps.push(step);
  }

  // A step declared but forgotten in `order` is still part of the brief: it is
  // appended rather than silently lost.
  for (const step of [...ownSteps, ...socleSteps]) {
    if (!seen.has(step.id)) {
      seen.add(step.id);
      steps.push(step);
    }
  }

  return steps;
}

/**
 * A brief may override a few properties of a shared field (for example a slider
 * range or a hidden question) without redeclaring the shared step. The override
 * targets one shared step; its keys are "section.field".
 * @param {object[]} steps
 * @param {Record<string, Record<string, object>> | undefined} overrides
 * @returns {object[]}
 */
function applySharedOverrides(steps, overrides) {
  if (!overrides || typeof overrides !== "object") {
    return steps;
  }
  return steps.map((step) => {
    const patches = overrides[step.id];
    if (!patches || typeof patches !== "object") {
      return step;
    }
    const copy = structuredClone(step);
    for (const section of copy.sections ?? []) {
      for (const field of section.fields ?? []) {
        const patch = patches[`${section.id}.${field.id}`];
        if (patch && typeof patch === "object") {
          Object.assign(field, patch);
        }
      }
    }
    return copy;
  });
}

/**
 * Loads and composes one brief.
 * @param {string} briefId
 * @returns {Promise<{ id: string, questionnaire: object, document: object, presets: object, steps: object[], schemaVersion: number }>}
 */
export async function loadBriefData(briefId) {
  if (briefCache.has(briefId)) {
    return briefCache.get(briefId);
  }

  const promise = (async () => {
    const [entry, socle, questionnaire, document, presets] = await Promise.all([
      findBrief(briefId),
      loadSocle(),
      fetchJson(`${BRIEF_BASE}/${briefId}/questionnaire.json`),
      fetchJson(`${BRIEF_BASE}/${briefId}/document.json`).catch(() => null),
      fetchJson(`${BRIEF_BASE}/${briefId}/presets.json`).catch(() => null)
    ]);

    if (!entry) {
      throw new Error(`Unknown brief: ${briefId}`);
    }

    const steps = applySharedOverrides(
      composeSteps(questionnaire.steps ?? [], socle.steps ?? [], questionnaire.order),
      questionnaire.sharedOverrides
    );

    return {
      id: briefId,
      questionnaire,
      document,
      presets: presets ?? { presets: [] },
      steps,
      schemaVersion: Number(questionnaire.schemaVersion ?? entry.schemaVersion ?? 1)
    };
  })();

  briefCache.set(briefId, promise);
  return promise;
}

/** Number of steps of a brief, for the home page and its own page. */
export async function briefStepCount(briefId) {
  const data = await loadBriefData(briefId);
  return data.steps.length;
}