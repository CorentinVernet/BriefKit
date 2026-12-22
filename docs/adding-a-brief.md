# Adding a brief

BriefKit hosts several written-brief questionnaires. Adding one is a data job: no
file of the engine has to change, and no route has to be registered.

The recipe below is exactly what `data/briefs/skeleton/` contains. Copy that
folder, and `npm run check` tells you what is still missing.

## 1. Create the folder

```
data/briefs/<id>/
├─ questionnaire.json   your steps, sections and fields
├─ document.json        the sections of the written brief
├─ presets.json         starting points (may be empty)
└─ i18n/
   ├─ en.json  fr.json  es.json  de.json  it.json  pt.json
```

`<id>` is lower case, digits and dashes only (`pc`, `website`, `kitchen`): it
becomes the URL `#/<id>` and the `sessionStorage` key, so it must be stable.

## 2. Declare it in `data/briefs.json`

```json
{
  "id": "kitchen",
  "status": "draft",
  "order": 20,
  "minutes": 10,
  "schemaVersion": 1,
  "names": { "en": "Kitchen brief", "fr": "Cahier cuisine", "…": "…" },
  "summaries": { "en": "One line for the home page.", "…": "…" }
}
```

- `status: "draft"` keeps the brief out of the home page while you write it; flip
  it to `"active"` when the content is ready. The checks validate draft briefs
  too, so a half-written brief cannot silently rot.
- `names` and `summaries` are needed **in all six languages**: the home page lists
  them before loading any brief bundle, so they live in the manifest rather than
  in the translation files.
- `minutes` is the rough time the home page shows.
- `schemaVersion` is the version of the *answers* (see step 6).

## 3. Write `questionnaire.json`

```json
{
  "id": "kitchen",
  "schemaVersion": 1,
  "order": ["contact", "layout", "schedule", "remarks"],
  "steps": [ { "id": "layout", "titleKey": "steps.layout.title", "sections": [ … ] } ]
}
```

- `order` mixes **your** step ids with the **shared** ones and nothing else; the
  shared steps are defined once in `data/socle.json`:

  | Shared step | What it holds |
  |---|---|
  | `contact` | name, organisation, email, phone, preferred contact, availability, "remember my contact details" |
  | `schedule` | budget, monthly budget, flexibility, target date, urgency |
  | `remarks` | one free-text field |

  Never redeclare them: `check-schema.mjs` fails on a step id that collides with
  a shared step, and on an id in `order` that exists nowhere. A brief may override
  a single shared field without redeclaring the step, using `section.field` keys:

  ```json
  "sharedOverrides": {
    "schedule": {
      "money.monthly": { "hidden": true },
      "money.amount": { "min": 300, "max": 5000, "step": 50 }
    }
  }
  ```

  The allowed override properties are `hidden`, `min`, `max`, `step` and
  `allowNoMaximum`; `check-schema.mjs` checks the target step, field and types.
- A step holds `sections`, a section holds `fields`. Field types:
  `text`, `email`, `tel`, `url`, `number`, `textarea`, `radio`,
  `checkbox-group`, `select`, `slider`, `repeat`, `boolean`, `preset`, `mockup`,
  `notice`.
- `notice` is information, not an answer: it needs `textKey`, not `labelKey`.
- `mockup` renders the optional website mockup editor. Its answer is an object
  (pages, breakpoints and blocks) stored with the other answers; it does not
  accept an upload. Pair it with a boolean activation field carrying
  `"notPrinted": true` and a section-level `showIf`, as the website brief does.

### The rules the checker enforces

| Rule | Why |
|---|---|
| A preset value must exist in the option list of its field | The historical bug wrote `ssd-fast` where the option was `ssdFast`, and the PDF printed the identifier |
| A `showIf` must name an existing field and existing options | Otherwise the question never appears, or appears for the wrong answer |
| An option list must not contain `unknown` or `advice` | The generic "I don't know" checkbox is the single mechanism; both at once is the duplicate found on 27 fields |
| A required field must set `"unknownAllowed": false` | Otherwise "I don't know" satisfies a mandatory question |
| Every `labelKey`, `helpKey`, `textKey`, `optionsKey` must exist in all six languages | A missing translation would print the key |
| Every answer must be printed by some section of `document.json` | An answer asked and never shown is wasted work for the visitor |
| A control field marked `"notPrinted": true` is stored but not printed | Activation checkboxes (for example the mockup switch) are controls, not answers |

## 4. Write `document.json`

```json
{
  "titleKey": "document.title",
  "subtitleKey": "document.subtitle",
  "sections": [
    { "id": "kitchen", "titleKey": "document.sections.kitchen.title",
      "sources": ["layout"],
      "fields": [{ "step": "layout", "section": "main", "id": "roomCount" }] },
    { "id": "open-points", "titleKey": "document.openPointsTitle",
      "openPoints": true, "fields": [] }
  ]
}
```

- Sections are numbered at render time: a section with no answer is dropped and
  the numbering is recomputed, so the document never has a gap.
- `sources` is what the "Edit" link of the recap points at.
- `openPoints: true` collects every "I don't know" answer into one section. Keep
  that section last, and give it no fields.
- A section that references a `mockup` field is kept even when it has no text
  rows: the page summary and the descriptions of the future images become rows,
  and the rendered pages are added to the recap and the PDF.

## 5. Write the translations

`data/briefs/<id>/i18n/<code>.json`, one file per language, with **exactly the
same keys** in all six. Two rules:

- a brief key must **not** exist in `data/i18n/common/` — the shared bundle is
  the socle, and redefining a key there would break the fallback;
- the fallback order is your brief, then the common bundle, then both in English,
  so a missing translation degrades to English rather than to a raw key.

Option lists live here too, under any key you like (`options.rooms`), and a field
points at them with `"optionsKey": "options.rooms"`.

## 6. Versioning the answers

`schemaVersion` describes the shape of the **stored answers**. Bump it when you
rename or remove a field, or remove an option, then register the migration in
`assets/js/migrate.js`:

```js
const MIGRATIONS = {
  kitchen: {
    1: (answers) => {           // from version 1 to version 2
      if (answers["layout.main.rooms"]) {
        answers["layout.main.roomCount"] = answers["layout.main.rooms"];
        delete answers["layout.main.rooms"];
      }
      return answers;
    }
  }
};
```

A stored answer whose field or option no longer exists is dropped, never guessed.
Without a registered migration the answers are discarded rather than half-read.

## 7. Check, then activate

```powershell
npm run check     # translations, schema, document, security, headers, a11y
npm test          # routes, and a full boot in jsdom
node tools/serve.mjs 8000   # then open http://127.0.0.1:8000/
```

Then set `"status": "active"` in `data/briefs.json`. The brief appears on the
home page, gets `#/<id>`, `#/<id>/start`, `#/<id>/step/<stepId>` and
`#/<id>/summary` without a line of code.

## Prices

A budget range is data, never a guess. Put it in `presets.json` as
`budgetMin`/`budgetMax` only when the person responsible has supplied it, keep
`"provisional": true` while it is unconfirmed, and set it to `false` once a
professional has validated it — the interface swaps the "provisional" badge for
the update date on its own.
