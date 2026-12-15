/**
 * Local persistence.
 *
 * Two storages, on purpose:
 *  - **contact details** go to `localStorage` only when the visitor ticked
 *    "Remember my contact details", and they expire after the number of days set
 *    in site.config.json (30). Otherwise they live in `sessionStorage` and
 *    disappear when the tab closes. The choice itself is stored, so reopening a
 *    brief never silently re-enables persistence.
 *  - **a brief's answers** always live in `sessionStorage`, under a key of their
 *    own, so two briefs never read each other's answers.
 *
 * Nothing is ever sent anywhere. A storage failure (private mode, quota, blocked
 * storage) is swallowed: the questionnaire keeps working, it just forgets.
 */

import { SITE } from "./site.js";

const PREFIX = "briefkit.";
const CONTACT_KEY = `${PREFIX}contact`;
const THEME_KEY = `${PREFIX}theme`;
const LANGUAGE_KEY = `${PREFIX}lang`;
const ENVELOPE_VERSION = 1;

/** Key of one brief's answers. */
export function briefStorageKey(briefId) {
  return `${PREFIX}brief.${briefId}`;
}

function storageAvailable(storage) {
  try {
    const probe = `${PREFIX}probe`;
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

function readJson(storage, key) {
  try {
    const raw = storage.getItem(key);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeJson(storage, key, payload) {
  try {
    storage.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function safeRemove(storage, key) {
  try {
    storage.removeItem(key);
  } catch {
    // Nothing to do: the value is already unreachable.
  }
}

function isFresh(savedAt, days) {
  const time = Date.parse(savedAt);
  if (Number.isNaN(time)) {
    return false;
  }
  return Date.now() - time <= days * 86_400_000;
}

/* ---------- Contact details ---------- */

/**
 * Reads the remembered contact details, from either storage.
 * An entry kept on the device past its retention is deleted on the spot.
 * @returns {{ answers: Record<string, object>, remember: boolean } | null}
 */
export function loadContact() {
  const days = Number(SITE.contactStorageDays) || 30;

  const local = readJson(window.localStorage, CONTACT_KEY);
  if (local && local.v === ENVELOPE_VERSION) {
    if (isFresh(local.savedAt, days)) {
      return { answers: local.answers ?? {}, remember: Boolean(local.remember) };
    }
    safeRemove(window.localStorage, CONTACT_KEY);
  } else if (local) {
    safeRemove(window.localStorage, CONTACT_KEY);
  }

  const session = readJson(window.sessionStorage, CONTACT_KEY);
  if (session && session.v === ENVELOPE_VERSION) {
    return { answers: session.answers ?? {}, remember: Boolean(session.remember) };
  }
  if (session) {
    safeRemove(window.sessionStorage, CONTACT_KEY);
  }
  return null;
}

/**
 * Saves the contact details in the storage that matches the visitor's choice,
 * and removes the other copy so the choice is never ambiguous.
 * @param {{ answers: Record<string, object>, remember: boolean }} input
 */
export function saveContact({ answers, remember }) {
  const payload = {
    v: ENVELOPE_VERSION,
    savedAt: new Date().toISOString(),
    remember: Boolean(remember),
    answers: answers ?? {}
  };

  if (remember) {
    writeJson(window.localStorage, CONTACT_KEY, payload);
    safeRemove(window.sessionStorage, CONTACT_KEY);
  } else {
    writeJson(window.sessionStorage, CONTACT_KEY, payload);
    safeRemove(window.localStorage, CONTACT_KEY);
  }
}

/** Removes the contact details from both storages. */
export function forgetContact() {
  safeRemove(window.localStorage, CONTACT_KEY);
  safeRemove(window.sessionStorage, CONTACT_KEY);
}

/* ---------- One brief's answers ---------- */

/**
 * @returns {{ answers: Record<string, object>, currentStepId: string | null, schemaVersion: number } | null}
 */
export function loadBriefProgress(briefId) {
  const stored = readJson(window.sessionStorage, briefStorageKey(briefId));
  if (!stored || stored.v !== ENVELOPE_VERSION) {
    if (stored) {
      safeRemove(window.sessionStorage, briefStorageKey(briefId));
    }
    return null;
  }
  return {
    answers: stored.answers ?? {},
    currentStepId: stored.currentStepId ?? null,
    schemaVersion: Number(stored.schemaVersion) || 0
  };
}

/**
 * @param {string} briefId
 * @param {{ answers: Record<string, object>, currentStepId: string | null, schemaVersion: number }} progress
 */
export function saveBriefProgress(briefId, { answers, currentStepId, schemaVersion }) {
  writeJson(window.sessionStorage, briefStorageKey(briefId), {
    v: ENVELOPE_VERSION,
    savedAt: new Date().toISOString(),
    schemaVersion,
    currentStepId: currentStepId ?? null,
    answers: answers ?? {}
  });
}

export function clearBriefProgress(briefId) {
  safeRemove(window.sessionStorage, briefStorageKey(briefId));
}

/* ---------- Everything ---------- */

/** Removes every BriefKit key from both storages (theme and language included). */
export function clearAllData() {
  forgetContact();
  for (const storage of [window.localStorage, window.sessionStorage]) {
    if (!storageAvailable(storage)) {
      continue;
    }
    const keys = [];
    try {
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key && key.startsWith(PREFIX)) {
          keys.push(key);
        }
      }
    } catch {
      continue;
    }
    for (const key of keys) {
      safeRemove(storage, key);
    }
  }
}

export const storageKeys = { contact: CONTACT_KEY, theme: THEME_KEY, language: LANGUAGE_KEY };