#!/usr/bin/env node
/**
 * Security headers check (never deployed).
 *
 *   node tools/check-headers.mjs
 *
 * The site is only as strict as _headers, and that file is easy to weaken by
 * accident. This check reads it as a document and asserts every directive the
 * project promises, instead of trusting that nobody touched it.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, Report } from "./lib/load.mjs";

const report = new Report("Headers");

let raw = "";
try {
  raw = await readFile(path.join(ROOT, "_headers"), "utf8");
} catch {
  report.error("_headers is missing");
}

/** name (lowercase) -> value */
const headers = new Map();
let currentBlock = null;

for (const line of raw.split(/\r?\n/)) {
  const trimmed = line.trim();
  if (trimmed === "" || trimmed.startsWith("#")) {
    continue;
  }
  // A rule prelude starts at column 0 ("/*", "/assets/*"); a header line is
  // indented inside its block. Comments were skipped just above.
  if (!line.startsWith(" ") && !line.startsWith("\t")) {
    currentBlock = trimmed.replace(/:$/, "");
    continue;
  }
  if (currentBlock) {
    const index = trimmed.indexOf(":");
    if (index > 0) {
      headers.set(trimmed.slice(0, index).trim().toLowerCase(), trimmed.slice(index + 1).trim());
    }
  }
}

if (!currentBlock) {
  report.error("_headers has no rule block (expected a `/*` block)");
} else if (currentBlock !== "/*") {
  report.error(`_headers: the first rule block is "${currentBlock}", every page must inherit from "/*"`);
}

const csp = headers.get("content-security-policy");
if (!csp) {
  report.error("_headers: no Content-Security-Policy");
} else {
  const required = [
    "default-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'"
  ];
  for (const directive of required) {
    if (!csp.includes(directive)) {
      report.error(`_headers: CSP is missing "${directive}"`);
    }
  }
  for (const forbidden of ["unsafe-inline", "unsafe-eval", "'unsafe-hashes'", "*", "data:"]) {
    if (csp.includes(forbidden)) {
      report.error(`_headers: CSP contains "${forbidden}"`);
    }
  }
}

const expectations = [
  ["x-content-type-options", "nosniff"],
  ["referrer-policy", "no-referrer"],
  ["x-frame-options", "DENY"],
  ["x-permitted-cross-domain-policies", "none"],
  ["cross-origin-opener-policy", "same-origin"],
  ["cross-origin-resource-policy", "same-origin"]
];

for (const [name, expected] of expectations) {
  const value = headers.get(name);
  if (!value) {
    report.error(`_headers: missing "${name}"`);
  } else if (value.toLowerCase() !== expected.toLowerCase()) {
    report.error(`_headers: "${name}" is "${value}", expected "${expected}"`);
  }
}

const hsts = headers.get("strict-transport-security");
if (!hsts) {
  report.error("_headers: missing Strict-Transport-Security");
} else {
  const maxAge = /max-age=(\d+)/.exec(hsts);
  if (!maxAge || Number(maxAge[1]) < 31_536_000) {
    report.error(`_headers: HSTS max-age is too short ("${hsts}")`);
  }
  if (!/includeSubDomains/i.test(hsts)) {
    report.error("_headers: HSTS does not include subdomains");
  }
}

const permissions = headers.get("permissions-policy");
if (!permissions) {
  report.error("_headers: missing Permissions-Policy");
} else {
  for (const feature of ["camera", "microphone", "geolocation", "payment", "usb"]) {
    if (!new RegExp(`${feature}=\\(\\)`).test(permissions)) {
      report.error(`_headers: Permissions-Policy does not disable "${feature}"`);
    }
  }
}

report.finish(`${headers.size} header(s) asserted: CSP, HSTS, nosniff, COOP/CORP, Referrer-Policy, Permissions-Policy`);