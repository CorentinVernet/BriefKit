# Security notes

BriefKit is a static site. There is no backend, no account, no database and no
API call: everything happens in the visitor's browser. This document records what
that promise costs and what enforces it.

## Headers

`_headers` is applied to every path by Cloudflare Workers (static assets), and
`tools/check-headers.mjs` asserts its content, so a weakened file fails the
build rather than shipping quietly.

| Header | Value | Why |
|---|---|---|
| `Content-Security-Policy` | `default-src 'self'` … | No inline script or style, no third-party origin at all |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` | HTTPS only |
| `X-Content-Type-Options` | `nosniff` | No content-type guessing |
| `Referrer-Policy` | `no-referrer` | No address leaks to another site |
| `Cross-Origin-Opener-Policy` | `same-origin` | No cross-origin window handle |
| `Cross-Origin-Resource-Policy` | `same-origin` | Nobody else can embed the assets |
| `Permissions-Policy` | every feature empty | Camera, microphone, geolocation… all refused |
| `X-Frame-Options` | `DENY` | The site cannot be framed |
| `X-Permitted-Cross-Domain-Policies` | `none` | No Flash or PDF cross-domain policy file |

### The one documented deviation: `connect-src 'self'`

The brief is data-driven, so the page reads `data/*.json` with `fetch()`. A
`fetch()` is a `connect` request even to the same origin, so `connect-src 'none'`
would break the site. `'self'` allows exactly that and nothing else: no
third-party origin is reachable, and no answer ever leaves the browser. The
Network tab shows only same-origin requests to `data/`.

## Code rules, enforced

`tools/check-security.mjs` fails on:

- an injection sink: `innerHTML`, `outerHTML`, `insertAdjacentHTML`,
  `document.write`;
- dynamic code execution: `eval`, `new Function`;
- the deprecated clipboard path: `document.execCommand`;
- an inline `<script>`, `<style>`, `style="…"` or `on…="…"` handler;
- a resource loaded from another origin (a plain `<a href>` is a link, not a
  resource, and is allowed);
- a `target="_blank"` without `rel="noopener noreferrer"`;
- a committed secret (token, API key, private key);
- a vendored file whose SHA-256 does not match `assets/vendor/manifest.json`.

Everything in the DOM is built with `createElement` and `textContent`. User data
is never parsed as HTML.

## Vendored files

| File | Version | Licence | Integrity |
|---|---|---|---|
| `assets/vendor/pdf-lib.esm.min.js` | 1.17.1 | MIT (licence file kept alongside) | SHA-256 pinned in `assets/vendor/manifest.json`, recomputed by `check-security.mjs` |

`pdf-lib` is the only runtime dependency. It is loaded by a dynamic `import()`
**on the first PDF export only**: a visitor who never exports never downloads it,
and the strict CSP (`script-src 'self'`) allows it because it is same-origin.

## What the site stores, and for how long

| Data | Where | Duration |
|---|---|---|
| Answers of one brief | `sessionStorage`, key `briefkit.brief.<id>`; or `localStorage`, key `briefkit.draft.<id>` when the visitor ticked **"Keep my draft on this device"** | until the tab closes; a kept draft expires after 30 days |
| Optional draft choice | stored inside the draft envelope, never in the contact details | as long as the draft |
| Contact details | `localStorage` **only if the visitor ticked "Remember my contact details"**; otherwise `sessionStorage` | 30 days when remembered, otherwise the tab |
| Theme, language | `localStorage` | until erased |

The mockup editor stores only its JSON model (pages, blocks, text and colours)
with the other answers: in `sessionStorage`, or in the optional local draft. The
draft never includes contact details. The PNG images are rendered on demand for
the recap and the PDF; they are never uploaded or stored separately.

The remember-contact choice is stored with the contact details and the
keep-draft choice inside the draft, so reopening a brief never turns persistence
back on by itself. Unchecking "Keep my draft on this device" deletes the draft.
Two buttons exist, in the footer and on the recap: **Forget my contact details**
removes only the contact details and leaves an optional draft, **Delete my
data** removes everything including the draft, both behind the native `<dialog>`
confirmation.

## Known limitation: the PDF is not tagged

`pdf-lib` cannot produce a tagged PDF (PDF/UA), so the exported file has no
guaranteed reading order for a screen reader. Until that changes:

- the printable page keeps the full document in reading order, and is the
  accessible alternative (`assets/css/print.css`);
- the recap on screen contains the same text and can be copied;
- characters the standard PDF font cannot encode are reported **before** the
  export, never dropped silently. Phase 4 adds a self-hosted Unicode font
  (Noto Sans, OFL) that removes the limitation for Greek and Cyrillic.
- a mockup is embedded as a PNG: its text is not selectable, but the page list
  and the descriptions of the future images remain in the PDF text.

## Nothing is invented

The legal pages are written from facts only. The publisher confirmed the
identity used there — Corentin VERNET, individual project, the contact email,
the publication director and the absence of a published postal address. Hosting
logs are described as processed by Cloudflare under its own policies; no
retention period is invented.
