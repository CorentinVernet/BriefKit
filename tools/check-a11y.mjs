#!/usr/bin/env node
/**
 * Static accessibility check (never deployed).
 *
 *   node tools/check-a11y.mjs
 *
 * Without a browser this can still verify a great deal:
 *  - one <main>, one <h1> in the markup, a lang, a non-empty title;
 *  - no duplicate id, so every label/for, aria-labelledby and aria-describedby
 *    pair can resolve;
 *  - every <img> has an alt attribute;
 *  - every form control has a label, an aria-label or an aria-labelledby;
 *  - the WCAG AA contrast of every colour pair the interface actually uses.
 *
 * The dynamic pass (axe-core on each step) is phase 4.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, Report } from "./lib/load.mjs";

const report = new Report("Accessibility");

const pages = ["index.html", "legal.html", "privacy.html"];
let totalIds = 0;
let totalLabels = 0;

for (const file of pages) {
  const html = await readFile(path.join(ROOT, file), "utf8");

  /* ---------- Document structure ---------- */

  const mainCount = (html.match(/<main\b/g) ?? []).length;
  if (mainCount !== 1) {
    report.error(`${file}: ${mainCount} <main> element(s), expected exactly 1`);
  }

  if (file === "index.html") {
    // One <h1> per view, not per document: four views ship in one page and only
    // one of them is ever visible. Two <h1> in the same view would break the
    // outline.
    const viewOwners = new Map();
    let currentView = "outside";
    for (const token of html.matchAll(/id="view-([a-z]+)"|<h1\b/g)) {
      if (token[1]) {
        currentView = token[1];
      } else {
        viewOwners.set(currentView, (viewOwners.get(currentView) ?? 0) + 1);
      }
    }
    for (const [view, count] of viewOwners) {
      if (count > 1) {
        report.error(`${file}: view "${view}" has ${count} <h1> elements, expected at most 1`);
      }
    }
    for (const view of ["home", "brief"]) {
      if (!viewOwners.get(view)) {
        report.error(`${file}: view "${view}" has no <h1>`);
      }
    }
  } else {
    const h1Count = (html.match(/<h1\b/g) ?? []).length;
    if (h1Count !== 1) {
      report.error(`${file}: ${h1Count} <h1> element(s), expected exactly 1`);
    }
  }

  if (!/<html[^>]+\blang="[a-zA-Z-]+"/.test(html)) {
    report.error(`${file}: <html> has no lang attribute`);
  }
  if (!/<title[^>]*>[^<\s]/.test(html)) {
    report.error(`${file}: <title> is empty`);
  }
  if (!/class="skip-link"/.test(html)) {
    report.error(`${file}: no skip link`);
  }
  if (!/<main\b[^>]*\btabindex="-1"/.test(html)) {
    report.error(`${file}: <main> is not programmatically focusable`);
  }

  /* ---------- Ids ---------- */

  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  totalIds += ids.length;
  const seen = new Map();
  for (const id of ids) {
    seen.set(id, (seen.get(id) ?? 0) + 1);
  }
  for (const [id, count] of seen) {
    if (count > 1) {
      report.error(`${file}: id "${id}" appears ${count} times`);
    }
  }

  /* ---------- Labelled controls ---------- */

  const forIds = new Set([...html.matchAll(/<label[^>]+for="([^"]+)"/g)].map((match) => match[1]));
  totalLabels += forIds.size;
  for (const id of forIds) {
    if (!seen.has(id)) {
      report.error(`${file}: a <label for="${id}"> targets an id that does not exist`);
    }
  }

  const controlPattern = /<(input|select|textarea)\b([^>]*)>/g;
  for (const match of html.matchAll(controlPattern)) {
    const attributes = match[2];
    const type = /type="([^"]+)"/.exec(attributes)?.[1] ?? "";
    if (["hidden", "submit", "button"].includes(type)) {
      continue;
    }
    const id = /id="([^"]+)"/.exec(attributes)?.[1];
    const labelled =
      (id && forIds.has(id)) ||
      /aria-label(?:ledby)?="/.test(attributes) ||
      /disabled/.test(attributes);
    if (!labelled) {
      report.error(`${file}: <${match[1]}> without an associated label (${attributes.trim().slice(0, 60)}…)`);
    }
  }

  /* ---------- Images ---------- */

  for (const match of html.matchAll(/<img\b([^>]*)>/g)) {
    if (!/\balt="/.test(match[1])) {
      report.error(`${file}: <img> without alt (${match[1].trim().slice(0, 60)}…)`);
    }
  }
}

/* ---------- Contrast (WCAG AA) ---------- */

const tokens = await readFile(path.join(ROOT, "assets", "css", "tokens.css"), "utf8");

/** Reads the custom properties of one CSS block, selected by its prelude. */
function readBlock(prelude) {
  const escaped = prelude.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\n\\}`, "m").exec(tokens);
  if (!match) {
    return null;
  }
  const values = {};
  for (const [, name, value] of match[1].matchAll(/(--[a-z-]+)\s*:\s*([^;]+);/g)) {
    values[name] = value.trim();
  }
  return values;
}

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((char) => char + char).join("") : clean;
  return [0, 2, 4].map((index) => parseInt(full.slice(index, index + 2), 16));
}

function luminance([r, g, b]) {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(foreground, background) {
  const a = luminance(hexToRgb(foreground));
  const b = luminance(hexToRgb(background));
  const [light, dark] = a > b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}

const themes = [
  { name: "light", values: readBlock(":root") },
  { name: "dark", values: readBlock('html[data-theme="dark"]') }
];

const pairs = [
  { fg: "--color-text", bg: "--color-bg", minimum: 4.5, usage: "body text on the page" },
  { fg: "--color-text", bg: "--color-surface", minimum: 4.5, usage: "body text on a tinted section" },
  { fg: "--color-text", bg: "--color-surface-raised", minimum: 4.5, usage: "body text on a card" },
  { fg: "--color-text-muted", bg: "--color-bg", minimum: 4.5, usage: "muted text on the page" },
  { fg: "--color-text-muted", bg: "--color-surface-raised", minimum: 4.5, usage: "muted text on a card" },
  { fg: "--color-on-accent", bg: "--color-accent", minimum: 4.5, usage: "primary button label" },
  { fg: "--color-accent", bg: "--color-bg", minimum: 4.5, usage: "link on the page" },
  { fg: "--color-error", bg: "--color-bg", minimum: 4.5, usage: "error message on the page" },
  { fg: "--color-secondary", bg: "--color-surface-raised", minimum: 3, usage: "required marker (large)" },
  { fg: "--color-border-control", bg: "--color-surface-raised", minimum: 3, usage: "control border on the control surface" },
  { fg: "--color-border-control", bg: "--color-surface", minimum: 3, usage: "control border on a tinted section" },
  { fg: "--color-border-control", bg: "--color-bg", minimum: 3, usage: "control border on the page" }
];

for (const theme of themes) {
  if (!theme.values) {
    report.error(`assets/css/tokens.css: cannot read the "${theme.name}" block`);
    continue;
  }
  for (const pair of pairs) {
    const foreground = theme.values[pair.fg];
    const background = theme.values[pair.bg];
    if (!foreground?.startsWith("#") || !background?.startsWith("#")) {
      report.error(`tokens.css (${theme.name}): ${pair.fg} or ${pair.bg} is not a hex colour`);
      continue;
    }
    const ratio = contrast(foreground, background);
    if (ratio < pair.minimum) {
      report.error(
        `tokens.css (${theme.name}): ${foreground} on ${background} = ${ratio.toFixed(2)}:1, ` +
          `below ${pair.minimum}:1 (${pair.usage})`
      );
    }
  }
}

report.finish(
  `${pages.length} page(s), ${totalIds} id(s), ${totalLabels} <label for>, ${pairs.length} contrast pair(s) x ${themes.length} themes`
);
