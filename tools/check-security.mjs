#!/usr/bin/env node
/**
 * Static security check (never deployed).
 *
 *   node tools/check-security.mjs
 *
 * Fails on:
 *  - an HTML injection sink (innerHTML, insertAdjacentHTML, document.write…);
 *  - dynamic code execution (eval, new Function);
 *  - a deprecated clipboard path (document.execCommand);
 *  - an inline script, inline style or inline event handler, which the CSP forbids;
 *  - a resource loaded from another origin;
 *  - a `target="_blank"` without `rel="noopener noreferrer"`;
 *  - a committed secret;
 *  - a vendored file whose SHA-256 does not match assets/vendor/manifest.json.
 */

import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { ROOT, Report } from "./lib/load.mjs";

const report = new Report("Security");

const JS_PATTERNS = [
  { regex: /\.innerHTML\s*=/, message: "innerHTML assignment (use textContent)" },
  { regex: /\.outerHTML\s*=/, message: "outerHTML assignment" },
  { regex: /insertAdjacentHTML/, message: "insertAdjacentHTML" },
  { regex: /document\.write\s*\(/, message: "document.write" },
  { regex: /\beval\s*\(/, message: "eval()" },
  { regex: /new\s+Function\s*\(/, message: "new Function()" },
  { regex: /document\.execCommand/, message: "document.execCommand (use navigator.clipboard)" },
  { regex: /javascript:/i, message: "javascript: URL" }
];

const SECRET_PATTERNS = [
  { regex: /gh[pousr]_[A-Za-z0-9]{20,}/, message: "GitHub token pattern" },
  { regex: /sk-[A-Za-z0-9]{20,}/, message: "API key pattern" },
  { regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, message: "private key block" }
];

async function lines(filePath) {
  const content = await readFile(filePath, "utf8");
  return content.split(/\r?\n/);
}

const jsDir = path.join(ROOT, "assets", "js");
const cssDir = path.join(ROOT, "assets", "css");
const vendorDir = path.join(ROOT, "assets", "vendor");
const htmlFiles = (await readdir(ROOT)).filter((file) => file.endsWith(".html"));

let jsCount = 0;
for (const file of (await readdir(jsDir)).filter((name) => name.endsWith(".js"))) {
  jsCount += 1;
  const relative = `assets/js/${file}`;
  for (const [index, line] of (await lines(path.join(jsDir, file))).entries()) {
    // A comment that names a forbidden API is documentation, not a call.
    const isComment = /^\s*(\*|\/\/|\/\*)/.test(line);
    if (isComment) {
      continue;
    }
    for (const { regex, message } of [...JS_PATTERNS, ...SECRET_PATTERNS]) {
      if (regex.test(line)) {
        report.error(`${relative}:${index + 1}: ${message}`);
      }
    }
    // A literal external URL in the engine means a resource would leave the site.
    if (/["'`]https?:\/\//.test(line) && !/^\s*(\*|\/\/)/.test(line)) {
      report.error(`${relative}:${index + 1}: absolute external URL in JavaScript`);
    }
  }
}

for (const file of htmlFiles) {
  for (const [index, line] of (await lines(path.join(ROOT, file))).entries()) {
    if (/\son[a-z]+\s*=\s*"/i.test(line)) {
      report.error(`${file}:${index + 1}: inline event handler (CSP forbids it)`);
    }
    if (/\sstyle\s*=\s*"/i.test(line)) {
      report.error(`${file}:${index + 1}: inline style attribute (CSP forbids it)`);
    }
    if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(line)) {
      report.error(`${file}:${index + 1}: inline <script> (CSP forbids it)`);
    }
    if (/<style[\s>]/i.test(line)) {
      report.error(`${file}:${index + 1}: inline <style> block (CSP forbids it)`);
    }
    if (/target\s*=\s*"_blank"/i.test(line) && !/rel\s*=\s*"[^"]*noopener/.test(line)) {
      report.error(`${file}:${index + 1}: target="_blank" without rel="noopener noreferrer"`);
    }
    // Only a link, the canonical URL and the Open Graph metadata may name another
    // origin: none of them is fetched by the browser.
    for (const match of line.matchAll(/<(?!a\b)([a-z]+)\b[^>]*?(?:src|href|content)\s*=\s*"https?:\/\/[^"]*"[^>]*>/gi)) {
      if (/rel\s*=\s*"[^"]*canonical/i.test(match[0]) || /\bproperty\s*=\s*"og:/i.test(match[0])) {
        continue;
      }
      report.error(`${file}:${index + 1}: external resource loaded by <${match[1]}>`);
    }
  }
}

for (const file of (await readdir(cssDir)).filter((name) => name.endsWith(".css"))) {
  for (const [index, line] of (await lines(path.join(cssDir, file))).entries()) {
    if (/url\(\s*['"]?https?:\/\//i.test(line)) {
      report.error(`assets/css/${file}:${index + 1}: external URL in CSS`);
    }
  }
}

/* ---------- Vendored files: integrity, not trust ---------- */

const manifestPath = path.join(vendorDir, "manifest.json");
let manifest = null;
try {
  manifest = JSON.parse(await readFile(manifestPath, "utf8"));
} catch {
  report.error("assets/vendor/manifest.json is missing: vendored files cannot be verified");
}

if (manifest) {
  for (const [file, expected] of Object.entries(manifest.files ?? {})) {
    const full = path.join(vendorDir, file);
    let content;
    try {
      content = await readFile(full);
    } catch {
      report.error(`assets/vendor/${file} is listed in the manifest but missing`);
      continue;
    }
    const actual = createHash("sha256").update(content).digest("hex");
    if (actual !== expected.sha256) {
      report.error(
        `assets/vendor/${file}: SHA-256 ${actual} does not match the manifest (${expected.sha256})`
      );
    }
    if (expected.version && !expected.license) {
      report.error(`assets/vendor/${file}: version recorded without its licence`);
    }
  }

  const listed = new Set(Object.keys(manifest.files ?? {}));
  for (const file of (await readdir(vendorDir)).filter((name) => name.endsWith(".js"))) {
    if (!listed.has(file)) {
      report.error(`assets/vendor/${file} is not recorded in the manifest (no integrity check)`);
    }
  }
  if (!manifest.files?.["pdf-lib.esm.min.js"]) {
    report.error("assets/vendor/manifest.json does not pin pdf-lib");
  }
}

/* ---------- Deployment ignore list ---------- */

const assetsIgnore = await readFile(path.join(ROOT, ".assetsignore"), "utf8");
for (const pattern of [".env", ".env.*"]) {
  if (!assetsIgnore.split(/\r?\n/).includes(pattern)) {
    report.error(`.assetsignore does not exclude "${pattern}"`);
  }
}

const cssCount = (await readdir(cssDir)).filter((name) => name.endsWith(".css")).length;
const vendorCount = Object.keys(manifest?.files ?? {}).length;

report.finish(
  `${jsCount} script(s), ${htmlFiles.length} page(s), ${cssCount} stylesheet(s), ${vendorCount} vendored file(s) verified`
);