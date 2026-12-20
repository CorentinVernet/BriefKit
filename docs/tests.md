# Tests and measurements

Everything below was executed, not assumed. Where something could not be
automated it is listed as **to check by hand**, with what to look at.

## Automated suites

```powershell
npm run check   # 6 checks, all green
npm test        # routes + a full boot + one complete journey in jsdom
```

| Check | Result |
|---|---|
| Translations | 6 languages × 214 common keys; brief bundles website 262, PC 169, demo 29, skeleton 11 keys; key parity, no brief redefining a shared key, placeholders identical |
| Schema | 4 briefs, 3 shared steps, 12 own steps; every preset value resolves, every `showIf` resolves, no duplicated "I don't know", no bypassable required field |
| Document | every section, source and six-language title coherent for all four briefs |
| Security | 15 scripts, 4 pages, 8 stylesheets, 1 vendored file whose SHA-256 matches the manifest |
| Headers | 9 directives asserted in `_headers` |
| Accessibility (static) | 3 pages, 49 ids, labels, one `<h1>` per view/page, 9 contrast pairs × 2 themes |
| Navigation | 17 route cases (6 malformed), one boot, both active briefs reachable, one complete PC journey |
| `npm audit` | 0 vulnerabilities |

## PDF export in a real browser — 20/12/2026

Chrome 159.0.8154.112 on Linux, headless, site served by `node tools/serve.mjs`,
driven through the Chrome DevTools Protocol. Both real briefs were completed
from the first step to the summary; the "Download the PDF" button was clicked,
the resulting blob was saved, then inspected with `pdfinfo` and `pdftotext`.
The cover has an indigo band, the BriefKit logo mark, a title block and a
footer; the table of contents uses dot leaders and the body sections start with
a short accent rule.

| Brief | Pages | Size | Title | Subject | Header |
|---|---|---|---|---|---|
| PC | 4 | 23 805 bytes | PC build brief | Written brief to hand to a PC builder or shop | `%PDF-` |
| Website | 3 | 12 833 bytes | Website brief | Written brief to hand to a web professional | `%PDF-` |

Both files are A4 (595.28 × 841.89 pt), not encrypted and not tagged (PDF/UA
remains a known limitation). The extracted text contains the numbered sections,
the section titles and the answers. The test answers included the accented names
"Élodie Martin" and "Boulangerie artisanale à Lyon"; both extracts preserve the
accents.

## Legal and privacy pages in a real browser — 20/12/2026

Chrome 159.0.8154.112, headless, both static pages served by
`node tools/serve.mjs` and driven through the Chrome DevTools Protocol.

| Observation | Result |
|---|---|
| `/legal.html?lang=fr` | title « Mentions légales — BriefKit », publisher, director, Cloudflare host and GitHub link present |
| `/privacy.html?lang=fr` | title « Confidentialité — BriefKit », 30-day contact retention and the consent wording present |
| Footer current link | `/legal.html` on the legal page, `/privacy.html` on the privacy page |
| Home footer | links to `/privacy.html` and `/legal.html` |
| Brand mark | new checklist symbol rendered, with different computed fills for the sheet and the checks |
| Live language switch | the privacy page switched from French to English without a reload |
| Theme switch | the static page switched its `data-theme` |
| Logo assets | `logo.svg`, `logo-white.svg` and `favicon.svg` served with HTTP 200 |
| JavaScript exceptions | **0** |

## Previous browser session — 15/12/2026 (demonstration brief)

This session predates the two real briefs. It remains the record of the
engine's accessibility, responsive and storage measurements. The demonstration
brief is now `draft` and hidden from the home page.

Chrome 158.0.8127.108 on Windows, site served by `node tools/serve.mjs`, page
driven through the Chrome DevTools Protocol. The model used for this session
cannot read screenshots, so every observation below comes from the rendered DOM:
computed styles, element boxes, accessible names and the exported file itself.

### Home page

| Observation | Value |
|---|---|
| Detected language | `fr` (browser language), no flash: `data-i18n-pending` removed |
| Document title | « BriefKit — un cahier des charges complet pour votre projet » |
| Visible views | exactly 1 (`home`) |
| Brief cards | 1 — « Cahier de démonstration », French summary, link `#/demo` |
| Language selector | 6 options, value `fr` |
| Theme | system → dark, `body` background `rgb(11,16,32)`, accent `#A5B4FC` |
| `<h1>` visible | exactly 1 |
| Skip link | « Aller au contenu principal » |
| Console errors / exceptions | **0 / 0** |

### The four views

| Route | Visible view | Notes |
|---|---|---|
| `#/` | home | 1 card |
| `#/demo` | brief | title filled from the manifest |
| `#/demo/step/contact` | questionnaire | « Étape 1 sur 5 » |
| `#/demo/start` | questionnaire | resumes at the last step actually used (verified: resumed on `need`) |
| `#/demo/summary` | summary | 3 sections |
| `#/does-not-exist/step/nope` | home | malformed route falls back, nothing half-rendered |

### Validation, measured

| Observation | Value |
|---|---|
| Empty submit on the required step | stays on the step |
| Message | « Ce champ est obligatoire. » |
| `aria-invalid` on the control | `true` |
| Focus after the failure | the invalid field |
| Live region | « Certaines réponses demandent votre attention. » |

### Accessibility, measured in the browser

| Observation | Value |
|---|---|
| Required input | `required` + `aria-required="true"` |
| Asterisk | `aria-hidden="true"` |
| Error node | present from the start, `role="alert"`, empty, **in the layout flow** |
| Group marker | `<legend>` carries the same asterisk; `aria-required` on the `fieldset` when required |
| « * obligatoire » note | shown on the contact step, **hidden** on the step with no required field |
| Budget slider | range input `aria-hidden="true"`, `tabindex="-1"`; the number input carries the label and `aria-describedby` including the formatted amount |

### Responsive and touch targets

Measured at **320 px** and **1280 px**, on the home page, the brief page and the
four questionnaire steps:

| Measurement | 320 px | 1280 px |
|---|---|---|
| Horizontal overflow | none on any view | none |
| Elements overflowing the viewport | none | none |
| Interactive targets under 44 px | none | none |
| Visible `<h1>` | exactly 1 per view | exactly 1 |

Two real defects were found and fixed during this pass: the footer buttons
(36 px) and the compact "I don't know" row (40 px) were under the 44 px target.

### The exported PDF, measured

Generated in the browser from 20 sections (60 rows, one 300-character URL, one
paragraph repeated three times), then **reloaded with pdf-lib** to read its
metadata:

| Observation | Value |
|---|---|
| Build time | 257 ms |
| Size / pages | 11 338 bytes, 7 pages, A4 595.28 × 841.89 pt |
| Title | « Cahier de démonstration » |
| Author / Creator | BriefKit |
| Subject | « Cahier rédigé produit par le module de démonstration » |
| Keywords | « BriefKit cahier des charges » |
| Catalog `/Lang` | `fr` |
| Producer | `pdf-lib (https://github.com/Hopding/pdf-lib)` — written by the library itself on save |

### Unicode, measured

`lostCharacters()` on the real strings:

| Input | Detected as lost |
|---|---|
| `Łukasz Żółć` | `Ł Ż ł ć` |
| `Ελληνικά`, `Кириллица`, `日本語`, `🎉` | every character |

The warning therefore names exactly what the PDF would drop, before the export.
Transliterable characters (curly quotes, dashes, `€`) are replaced silently and
readably, as documented.

### Storage, measured

After a journey with "remember my contact details" left unchecked:

| Key | Storage |
|---|---|
| `briefkit.lang` | `localStorage` |
| `briefkit.contact` | `sessionStorage` |
| `briefkit.brief.demo` | `sessionStorage` |

Nothing was written to `localStorage` for the answers or the contact details,
which is the consent behaviour the privacy page will describe.

## To check by hand

- **Visual design**: the palette, spacing and dark/light rendering were verified
  through computed styles, not by looking at pixels. A human eye should confirm
  the result on the deployed site.
- **PDF appearance**: the file is structurally valid and paginates, but its
  visual layout (cover, table of contents, headers) was not inspected as an
  image.
- **Real phone**: 320 px was emulated with device metrics; a real device should
  confirm the touch behaviour and the on-screen keyboard.
- **Share sheet**: `navigator.share()` is hidden on desktop by design; it can only
  be checked on a phone.
- **Print**: the print stylesheet is applied by `media="print"`; the paper result
  was not produced in this session.
