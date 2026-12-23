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
| Translations | 6 languages × 324 common keys; brief bundles website 269, PC 170, demo 29, skeleton 11 keys; key parity, no brief redefining a shared key, placeholders identical |
| Schema | 4 briefs, 3 shared steps, 16 own steps; every preset value resolves, every `showIf` resolves, no duplicated "I don't know", no bypassable required field |
| Document | every section, source and six-language title coherent for all four briefs |
| Security | 17 scripts, 4 pages, 9 stylesheets, 1 vendored file whose SHA-256 matches the manifest |
| Headers | 9 directives asserted in `_headers` |
| Accessibility (static) | 3 pages, 50 ids, labels, one `<h1>` per view/page, 12 contrast pairs × 2 themes |
| Navigation | 17 route cases (6 malformed), one boot, both active briefs reachable, clickable step list with `aria-current` and a collapsed mobile menu, mockup step rendered, French/English step and recap language changes, one complete PC journey with step migration, shared budget override, draft storage and gated exports |
| `npm audit` | 0 vulnerabilities |

## PDF export in a real browser — 20/12/2026

Chrome 159.0.8154.112 on Linux, headless, site served by `node tools/serve.mjs`,
driven through the Chrome DevTools Protocol. Both real briefs were completed
from the first step to the summary; the "Download the PDF" button was clicked,
the resulting blob was saved, then inspected with `pdfinfo` and `pdftotext`.
The cover has a royal-blue band, the BriefKit logo mark, a title block and a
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
| `/legal?lang=fr` | title « Mentions légales — BriefKit », publisher, director, Cloudflare host and GitHub link present |
| `/privacy?lang=fr` | title « Confidentialité — BriefKit », 30-day contact retention and the consent wording present |
| Footer current link | `/legal` on the legal page, `/privacy` on the privacy page |
| Home footer | links to `/privacy` and `/legal` |
| Brand mark | new checklist symbol rendered, with different computed fills for the sheet and the checks |
| Live language switch | the privacy page switched from French to English without a reload |
| Theme switch | the static page switched its `data-theme` |
| Logo assets | `logo.svg`, `logo-white.svg` and `favicon.svg` served with HTTP 200 |
| JavaScript exceptions | **0** |

## Mockup editor in a real browser — 21/12/2026

Chrome 159.0.8154.112 on Linux, headless, viewport 1440 × 1200 then
320 × 800, site served by `node tools/serve.mjs` and driven through the Chrome
DevTools Protocol.

| Observation | Result |
|---|---|
| Activation | the builder section stays hidden until "I want to create a mockup" is ticked |
| Desktop layout | no horizontal overflow; the sticky inspector is beside the scrollable canvas pane; the colour dialog fits the viewport |
| Blocks | a hero block and its edited title are stored; the background colour is set to `#FF0000` through the colour wheel |
| Canvas | real pointer drag changes the block position; the bottom-right handle changes its size; hover cursors are `move`, `nwse-resize` and `grab` |
| Keyboard | selecting a block from the list keeps keyboard focus; the Right arrow moves it by 8 px; Delete removes it |
| Width handle | a pointer drag reduces the viewport width; keyboard arrows cross the 1024 px and 600 px thresholds and switch to the tablet, then mobile layout |
| Zoom | 50 % is stored and "Fit" is restored; the width handle remains visible in fit mode |
| Responsive layouts | adding a block from Mobile or Tablet now shares the same id and content with Desktop; a position moved by hand on Tablet or Mobile survives; "Re-adapt automatically" resets only the current format |
| Pages | a second page is stored; the one-page template fills desktop, tablet and mobile; a second page with a gallery block added afterwards reaches the recap |
| Vertical flow | eight text blocks are placed below the lowest existing block; the page grows from 900 px to 2032 px and the canvas pane scrolls vertically |
| Full-screen | two page tabs and three breakpoints; the active desktop page is rendered at 1440 × 2032 at 100 %, the home page at 900 px high, then the mobile home page is 390 px wide; the preview scrolls |
| Recap | three mockup figures: two desktop pages and the Mobile home page |
| PDF | 5 pages, about 334 KB, 3 embedded images: 2880 × 1800 (Home — Desktop), 2880 × 4064 (Page 2 — Desktop, tall page scaled to fit) and 780 × 1688 (Home — Mobile), plus the row "Page 2 — Gallery" |
| Narrow inspector | below 1024 px the settings panel is a fixed bottom sheet, hidden behind a Settings toggle; selecting a block opens it automatically; closing and reopening with the toggle works |
| Reset | "Reset everything" returns to a single empty home page, template blank, desktop viewport at 1440 px and fit zoom |
| Narrow viewport | no horizontal overflow at 320 px in the editor, the bottom-sheet inspector or the recap |
| Optional step | unchecking the switch lets the visitor move from Design and content to Technical choices without filling the mockup |
| JavaScript exceptions | **0** |

The images were listed with `pdfimages -list` and the captions with `pdftotext`.
The standard PDF measurements above remain unchanged when no mockup is made.

## Shared mockup and old-format migration — 22/12/2026

Chrome 159.0.8154.112 on Linux, 1440 × 1200, headless, site served locally.

| Observation | Result |
|---|---|
| Shared add | a Text block added from Tablet has the same id in Desktop, Tablet and Mobile; Tablet and Mobile keep their placed position as manual |
| Manual position and re-adapt | a tablet position set to x = 100 is reset by "Re-adapt automatically" to x = 24, w = 720; Mobile keeps its manual flag, so the button is limited to the current format |
| Long text | with a real canvas, the same long text grows the tablet block to 188 px and the mobile block to 272 px (defaults 140 and 120) |
| Old format | a version-1 mockup with different ids per format is migrated without losing pages or blocks; a modified mobile card replaces its default desktop version, a desktop text still wins, extra tablet/mobile blocks are added at the bottom of the other formats and the old tablet/mobile positions stay manual |
| Manual obstacles | a migrated one-page no longer overlaps on Tablet; a card added after migrating one-page or showcase, an image added after moving a Mobile title, and an automatic footer all move below the manual block without moving it |
| PDF views | every page is rendered in Desktop and the home page also in Mobile; a second page adds one Desktop image and no Tablet image |

The old-format fixture, the count/row/minimum-width assertions and the PDF view
list are also part of `npm test`.

## Checkbox help alignment — 23/12/2026

Chrome 159.0.8154.112 on Linux, 320 × 1200, 375 × 1200 and 1920 × 1200, headless.

| Width | Result |
|---|---|
| 320 px | the question wraps to two lines, both starting at the text column (49.4 px); checkbox centre 1519.6 px against first-line centre 1520 px; help 8 px after "device", 24 × 24 px |
| 375 px | the prefix is one line and "device" moves to a second line at the text column; checkbox centre 1429.1 px against 1429.5 px; help 8 px after the last word |
| 1920 px | one line; checkbox centre 1415.8 px against 1416.3 px; help 8 px after the last word |
| Label | the checkbox input is labelled by the two text parts "Remember my contact details on this" and "device"; the help button stays outside labels and legends |

## Wide mockup preview — 22/12/2026

Chrome 159.0.8154.112 on Linux, 1920 × 1200, headless, site served locally.

| Observation | Result |
|---|---|
| Step width | the mockup questionnaire is 1600 px wide (100rem) at a 1920 px viewport |
| Wide preview | at 1920 px the canvas artboard is 1920 × 900 (ratio 2.134); the 1118 px rendered preview exactly fits the 1118 px available frame |
| Centring and full-width chrome | in the wide preview the header/footer span 1920 px and the hero sits 240 px further right than in the 1440 px layout, keeping the original content frame centred |
| Wide drag | moving the hero in the wide preview changes its stored 1440 px x from 120 to 240 and keeps the preview width at 1920 px |
| PDF | two images at 2880 × 1800 (desktop) and 780 × 1968 (mobile home); no tablet and no 1920 px PDF render |

## Mockup drag performance in a real browser — 22/12/2026

Chrome 159.0.8154.112 on Linux, headless, 1440 × 1200, CPU throttled **4×**
with the DevTools protocol. The test page contains **40 text blocks** and the
drag sends **100 mouse movements**. The editor draws synchronously in
`pointermove` before this change; after the change it draws in a
`requestAnimationFrame` callback. The draw time is therefore measured in the
place where the draw actually runs, not only around `pointermove`.

| Measurement | Before | After |
|---|---|---|
| Pointermove processing | 13.77 ms average, 16.60 ms p95 | 0.46 ms average, 0.90 ms p95 (scheduling only) |
| Drawing work | included in the 13.77 ms above | 1.17 ms average, 1.70 ms p95 in the animation-frame callback |
| Frames per second | 9.8 | 29.1 |
| 100 movements, total | 11.1 s | 3.8 s |

The after run recorded 83 `pointermove` events and 111 frames: the browser
coalesced some movements, and the editor produced at most one draw per frame
(100 animation-frame draws for 111 frames).

| Additional check | Result |
|---|---|
| Canvas size | display width 949 px at DPR 1 gives an intrinsic 949 × 593 canvas; the context survives a redraw when the size does not change |
| Memory cap | with a 6000 px high page and DPR 2 at 934 px display width, the three-canvas budget caps the scale at 1.076: the visible canvas and both drag caches are 1549 × 6455, for 30 million pixels across three canvases |
| Stacking order | lower red, moving green and upper blue blocks sampled during the drag: red, green and blue stayed at their expected positions; green moved from x = 100 to x = 192 |
| Mobile pan | at 390 × 844, a 120 px drag scrolled only the preview; a longer drag reached the preview maximum (364 px), then scrolled the questionnaire page from 765 px to 901 px |
| Targets | all visible mockup-editor controls are at least 24 px; the width handle is 24 px wide; a press 10 px outside a block corner at fit zoom starts a resize (300 × 200 → 328 × 232) |

## Gated recap and PDF in a real browser — 22/12/2026

Chrome 159.0.8154.112, headless, local server. A PC brief was loaded with one
filled optional section and missing required answers, then with the required
contact details and preset supplied.

| State | Result |
|---|---|
| Incomplete | the missing-answer list is shown, 2 filled sections remain visible, all 5 export buttons are disabled |
| Complete | no missing-answer list, 4 sections, all export buttons enabled |
| PDF | clicking "Download the PDF" produced a 12 433-byte file starting with `%PDF-` |

## Help buttons in a real browser — 22/12/2026

Chrome 159.0.8154.112, 1440 × 1200, local server.

| Observation | Result |
|---|---|
| Text field help | 8 px between the question and the button; button 24 × 24 px |
| Checkbox help | 8 px after the last word, with the checkbox in its own column; button 24 × 24 px |
| Radio group help | 8 px between the heading and the button; button 24 × 24 px |
| Mobile wrap | at 320, 375 and 1920 px, the last word and the help button share a line; 8 px gap, button 24 × 24 px, outside labels and legends |
| Mockup step | no help buttons; the two help texts are inline, muted and smaller than the step intro (15 px against 16 px) |

## Mobile step menu in a real browser — 22/12/2026

Chrome 159.0.8154.112, 320 × 800 then 1440 × 1200, site served locally.

| Observation | Result |
|---|---|
| Initial mobile | `aria-expanded="false"`, the list is `display: none`, and the step title is visible without scrolling (top 283.5 px, bottom 313.5 px in an 800 px viewport, `scrollY = 0`) |
| Open and choose | the list opens; choosing Project closes the menu and the new step title is visible without scrolling |
| Desktop | the toggle is hidden and the full list is displayed again |

## Language switch in a real browser — 21/12/2026

Chrome 159.0.8154.112, headless, local server, driven through the Chrome DevTools
Protocol. The home page and the website brief page were opened in French, the
mockup step was filled in French, then the language was switched to English, to
German, and the recap was switched back to French while visible.

| Observation | Result |
|---|---|
| Home page | French title and two brief cards; no raw translation key |
| Website brief page | French title "Cahier des charges — site web"; no raw key |
| Mockup step | step title, create switch, palette, templates, breakpoints and inspector labels follow French → English → German |
| Brief bundle | German palette "Navigationsleiste" and step title "Maquette (optional)" loaded from the brief bundle, not only the common bundle |
| Recap | the website recap switched to French while visible (title "Cahier des charges — site web", "1. Maquette", "Modifier") |
| Raw keys | **none** in the home page, brief page, mockup step, German summary or French summary |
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
| Theme | system → dark, `body` background `rgb(18,22,29)`, accent `#A5B4FC` |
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
| Group marker | `<legend>` carries the asterisk and the hidden "Required" text for required checkbox groups; radios carry `required`; no `aria-required` on the `fieldset` |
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
- **Mockup visuals**: the editor, its colour wheel and the rendered PDF pages were
  verified through DOM geometry, stored data and the PDF structure, not by
  looking at screenshots. A human should check the canvas readability and the
  touch drag on a phone.
- **Mockup accessibility**: the canvas is hidden from assistive technologies and
  the block list, inspector and hex field are the keyboard path, but axe-core
  was not run on this dynamic editor.
- **PDF appearance**: the file is structurally valid and paginates, but its
  visual layout (cover, table of contents, headers) was not inspected as an
  image.
- **Real phone**: 320 px was emulated with device metrics; a real device should
  confirm the touch behaviour and the on-screen keyboard.
- **Share sheet**: `navigator.share()` is hidden on desktop by design; it can only
  be checked on a phone.
- **Print**: the print stylesheet is applied by `media="print"`; the paper result
  was not produced in this session.
