# BriefKit

One static website that turns a short questionnaire into a **complete written
brief** — a specification document you can hand to a professional.

It hosts two real briefs — a **desktop PC** build (fixed configuration) and a
**website** project — plus a hidden demonstration brief kept for engine tests.
The visitor picks the brief that matches the project on the home page. The
architecture is built so a new brief is a folder of data, never a change to the
engine.

The site sells nothing, uses **no AI** and sends **no data**: everything happens
in the browser.

- **Live site:** <https://briefkit.corentin-informatique89.workers.dev/>
- **Licence:** MIT.
- No backend, no database, no account, no build step.

## Stack

| Item | Choice |
|---|---|
| HTML / CSS / JS | Vanilla, ES modules, **no build step**: the files at the repository root *are* the site |
| Runtime dependency | `pdf-lib` 1.17.1 (MIT, self-hosted, SHA-256 pinned, loaded on the first PDF export only) |
| Data | JSON files under `data/`, one folder per brief |
| Translations | Home-made i18n with namespaces, six languages |
| Storage | `sessionStorage` for the answers, `localStorage` for the optional 30-day draft, the contact details **with consent**, the theme and the language |
| Hosting | Cloudflare Workers (static assets), deploy on every push to `main` |

## Structure

```
.
├─ index.html                the four views: home, brief, questionnaire, summary
├─ privacy.html  legal.html  static information pages, linked from the footer
├─ 404.html                  error page, assets loaded from the root
├─ _headers                  CSP and the other security headers
├─ robots.txt  sitemap.xml   indexing, one address to change
├─ site.config.json          published address, currency, retention
├─ wrangler.jsonc            deployment (Worker name, published directory)
├─ .assetsignore             what is never published
├─ assets/
│  ├─ css/                   tokens, base, layout, components, form, summary, mockup, pages, print
│  ├─ js/                    theme, language, i18n, router, store, migrate, fields,
│  │                         questionnaire, document, pdf, mockup, briefs, app, pages, skip-link
│  ├─ icons/  vendor/        favicon and logo; pdf-lib with its licence and manifest
├─ data/
│  ├─ briefs.json            the list of briefs (the only list)
│  ├─ socle.json             the shared steps: contact, budget/schedule, remarks
│  ├─ i18n/common/           the socle text, one file per language
│  └─ briefs/<id>/           questionnaire, document, presets, i18n
├─ docs/                     this is not published
└─ tools/                    development checks, not published
```

## Local test

ES modules and `fetch()` do not work over `file://`:

```powershell
node tools/serve.mjs 8000     # then open http://127.0.0.1:8000/
```

## Checks

```powershell
npm install      # once: jsdom, a development dependency used by the navigation test
npm run check    # translations, schema, document, security, headers, accessibility
npm test         # routes, then a full boot in jsdom
```

| Script | What it verifies |
|---|---|
| `check-i18n.mjs` | the six languages have identical keys, a brief never redefines a shared key, placeholders match, the language lists agree |
| `check-schema.mjs` | every preset value exists in its field's options; every `showIf` names a real field and real options; no option list duplicates the generic "I don't know"; no required field can be bypassed; every answer is printed with a readable label |
| `check-document.mjs` | every document section has its title in six languages, every source names a real step, every step is reachable |
| `check-security.mjs` | no injection sink, no `eval`, no inline code, no external resource, no secret, and every vendored file matches its pinned SHA-256 |
| `check-headers.mjs` | `_headers` really carries the CSP, HSTS and the rest, asserted directive by directive |
| `check-a11y.mjs` | one `<h1>` per view, one `<main>`, labels, unique ids, `alt`, and the WCAG AA contrast of every colour pair |

The dynamic accessibility pass (axe-core on each step) is phase 4.

## Briefs

| Id | Name | Source |
|---|---|---|
| `website` | Website brief | adapted from the former `BriefMyWebSite` questionnaire |
| `pc` | PC build brief (desktop only) | adapted from the former `BriefMyPC` questionnaire |
| `demo` | Demonstration brief, `draft` | engine test fixture, hidden from the home page |
| `skeleton` | Skeleton brief, `draft` | copy target for a new brief |

The two real briefs use the shared contact, budget/schedule and remarks steps.
Their presets keep the indicative budget ranges supplied by the source
repositories; the ranges stay marked provisional until a professional validates
them. No price is invented.

The website brief also has an optional **mockup** step: a page editor with
desktop, tablet and mobile formats, draggable and resizable blocks, a colour
wheel per block, a resizable responsive viewport, auto-extending pages, cursor
feedback, three starting templates, image placeholders and a full-screen 100 %
preview. It also supports arrow-key movement, Delete/Backspace and a reset to an
empty home page.

Blocks are shared across the three formats: adding, renaming, colouring or
deleting a block applies to the same id in Desktop, Tablet and Mobile. Tablet
and Mobile are derived from Desktop, with 24 px side margins: Mobile stacks
blocks full width in reading order, Tablet keeps a row when every block stays at
least 160 px wide, and derived block heights grow with their text. A position
moved or resized on Tablet or Mobile becomes manual and survives later
recalculations; "Re-adapt automatically" resets only the current format. Older
mockups are migrated in place without losing pages or blocks; Desktop content
wins unless it is still default while a derived format was edited. The PDF keeps
every page in Desktop and the home page in Mobile.

On a wide screen the mockup step can grow to 100rem. When the live preview is
wider than 1440 px, the simulated page widens while the original 1440 px content
frame stays centred, the header and footer span the full width, and the whole
page is fitted into the editor frame; the PDF stays at 1440 px. The mockup is a
plain JSON answer; no image is uploaded. During a block drag, the static blocks
are cached and the canvas is painted at most once per animation frame; on a
narrow screen, dragging empty space scrolls the preview first, then the
questionnaire page.

## Rules the engine keeps

- **Everything is data.** Adding a question, a section or a whole brief never
  touches `assets/js/`.
- **A brief never redeclares a shared step.** `data/socle.json` holds contact,
  budget/schedule and remarks once for all briefs. A brief may override single
  shared fields with `sharedOverrides` (hide a question, change a slider range).
- **A hidden field is neither validated nor exported**, and its stale error is
  cleared.
- **"I don't know" is a first-class answer**: the control is disabled, the step
  can be validated, and the answer is collected in "Points to define with the
  provider".
- **A preset only fills what is still empty**: a deliberate answer is never
  overwritten, and a checkbox group only gains options.
- **A mockup is an answer, not an upload**: its pages are rendered in the
  browser and embedded as PNG in the PDF; the model stays with the other answers
  (`sessionStorage`, or the optional local draft).
- **No raw identifier ever reaches the document.** `check-schema.mjs` fails the
  build when a value has no label.

## Internationalisation

Six languages: `en` (base), `fr`, `es`, `de`, `it`, `pt`. The order is
`?lang=` → remembered choice → browser language → English.

Two kinds of bundle, loaded in parallel and only when needed:

- `data/i18n/common/<code>.json` — the socle;
- `data/briefs/<id>/i18n/<code>.json` — one brief.

Lookup order: brief, then common, then both in English, then the key. Opening the
home page never downloads a brief's strings.

Changing the language reloads the common bundle and the active brief's bundle,
then re-renders the visible questionnaire step or recap without losing the
answers. Mockup text (page names, block content, template sample text) is the
visitor's content: it stays in the language it was written in, while the editor
labels and document captions follow the active language.

## Accessibility

WCAG 2.2 AA is the target. Required controls carry native `required`; a radio
group puts `required` on each radio, and a required checkbox group announces
"Required" in its legend. An asterisk hidden from assistive technologies and a
translated "* Required" note complete the visual cue. Error messages live in a permanent
`role="alert"` node so they are announced when they fill. Help opens from a
compact question-mark button (24 px target) carrying `aria-expanded` and a
question-specific accessible name (for example "Help: What is your budget?");
the button sits outside labels and legends, 8 px after the question and stays
with the last word when the question wraps on a small screen. Checkbox rows
with help use a hanging indent: the checkbox is centred on the first line and
the following lines start at the label, not under the checkbox. On the mockup
step, the two help texts are shown inline in small muted type instead of
buttons. The step list is a navigation landmark whose current link carries
`aria-current`; below 600 px it is behind a Steps toggle. The budget slider is
decorative (the number input is the keyboard path), the confirmation uses the
native `<dialog>`, focus moves to the step title, `prefers-reduced-motion` is
respected and most touch targets are at least 44 px while the compact help
buttons keep a 24 px target.

The mockup editor uses a canvas for the visual preview. The block list, the
inspector fields and the hex field of the colour dialog are the keyboard path;
the colour wheel and the responsive width handle also respond to arrow keys.
The canvas is a labelled application surface with a focus outline; arrow keys
move the selected block and Delete/Backspace removes it. The full-screen preview
is a labelled image in a modal dialog. The settings panel is a sticky side panel
on wide screens and a closed bottom sheet with a Settings toggle on narrower
ones; selecting a block opens it automatically.

## Deployment

Cloudflare Workers serves the repository root as static assets; Workers Builds
deploys on every push to `main`. No domain is registered, so the published
address is the `workers.dev` one. `site.config.json` is the single source for
that address.

## Roadmap

- [x] Phase 0 — Scope and decisions (local notes, never pushed)
- [x] Phase 1 — Socle: engine, routing, storage, i18n, exports, home page, checks
- [x] Phase 2 — The website brief
- [x] Phase 3 — The PC brief (desktop only)
- [ ] Phase 4 — Dynamic accessibility, PDF and Unicode, security, privacy
- [ ] Phase 5 — Publication: README, About, legal pages, deployment (legal pages done)
- [ ] Phase 6 — Handover plan for the two previous sites

## Known limitations

- The PDF is **not tagged** (PDF/UA): `pdf-lib` cannot produce one. Printing and
  the on-screen recap are the accessible alternatives.
- The mockup is a **static rendering**: the PDF embeds it as an image, not a
  clickable prototype. The descriptions of the future images stay in the text
  of the PDF.
- Greek and Cyrillic characters are reported before the export instead of being
  rendered; the self-hosted Unicode font arrives in phase 4.
- The demonstration brief carries **no budget range on purpose**. The two real
  briefs carry the indicative ranges of their source repositories; those ranges
  are still marked provisional until a professional validates them.
