#!/usr/bin/env node
/**
 * Navigation test (never deployed).
 *
 *   node tools/check-navigation.mjs
 *
 * Two layers:
 *  1. the route grammar, exhaustively: every shape, and what a mistyped link must
 *     do (fall back to the home page rather than show a half-rendered brief);
 *  2. a real boot in jsdom: the page is loaded with the actual data files, then
 *     driven through the routes. Exactly one view may be visible at any time, and
 *     each route must fill the view it shows.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { JSDOM, VirtualConsole } from "jsdom";
import { ROOT, Report } from "./lib/load.mjs";

const report = new Report("Navigation");

/* ---------- 1. Route grammar ---------- */

const { parseRoute, routes } = await import("../assets/js/router.js");
const { forgetContact, loadContact } = await import("../assets/js/store.js");

const cases = [
  ["#/", "home"],
  ["#", "home"],
  ["", "home"],
  ["#/demo", "brief"],
  ["#/pc", "brief"],
  ["#/demo/start", "start"],
  ["#/demo/step/need", "step"],
  ["#/demo/step/contact", "step"],
  ["#/demo/summary", "summary"],
  // Anything malformed lands on the home page instead of showing a broken brief.
  ["#/Demo", "home"],
  ["#/demo/", "brief"],
  ["#/demo/unknown", "home"],
  ["#/demo/step", "home"],
  ["#/demo/step/", "home"],
  ["#/a/b/c/d", "home"],
  ["#/../etc/passwd", "home"],
  ["#/%2e%2e/", "home"]
];

for (const [hash, expected] of cases) {
  const route = parseRoute(hash);
  if (route.name !== expected) {
    report.error(`parseRoute("${hash}") gave "${route.name}", expected "${expected}"`);
  }
}

const { lostCharacters } = await import("../assets/js/pdf.js");
const frenchAmount = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0
}).format(1750);
if (lostCharacters([frenchAmount, "1\u202F750\u202F€", "1\u2009750\u2009€"]).length > 0) {
  report.error("French narrow no-break spaces are still reported as lost in the PDF");
}

const built = {
  home: routes.home(),
  brief: routes.brief("demo"),
  start: routes.start("demo"),
  step: routes.step("demo", "need"),
  summary: routes.summary("demo")
};

const expectedRoutes = {
  home: "#/",
  brief: "#/demo",
  start: "#/demo/start",
  step: "#/demo/step/need",
  summary: "#/demo/summary"
};

for (const [key, value] of Object.entries(expectedRoutes)) {
  if (built[key] !== value) {
    report.error(`routes.${key}() gave "${built[key]}", expected "${value}"`);
  }
  if (parseRoute(value).name !== key) {
    report.error(`route "${value}" does not parse back to "${key}"`);
  }
}

// The PC step split migrates the old "customize" answer paths.
const { migrateProgress } = await import("../assets/js/migrate.js");
const {
  MOCKUP_BREAKPOINT_IDS,
  createMockupBlock,
  emptyMockup,
  createTemplateMockup,
  normalizeMockup,
  addMockupBlock,
  deleteMockupBlock,
  syncMockupContent,
  autoLayoutMockupPage,
  mockupPdfViews,
  mockupPreviewLayout
} = await import("../assets/js/mockup.js");
const oldPc = {
  schemaVersion: 1,
  answers: {
    "contact.identity.fullName": { value: "Camille" },
    "customize.performance.cpuLevel": { value: "high" },
    "customize.storage.storageType": { value: "ssd" },
    "customize.cooling.coolingLevel": { value: "quiet" },
    "customize.case.caseSize": { value: "mid" },
    "customize.connectivity.wireless": { value: ["wifi"] },
    "customize.software.osSystem": { value: "win11" }
  }
};
const migratedPc = migrateProgress("pc", oldPc, 2);
if (!migratedPc.compatible) {
  report.error("the PC v1 to v2 migration was reported as incompatible");
}
const expectedPcAnswers = {
  "performance.performance.cpuLevel": "high",
  "performance.storage.storageType": "ssd",
  "case.cooling.coolingLevel": "quiet",
  "case.case.caseSize": "mid",
  "connectivity.connectivity.wireless": ["wifi"],
  "software.software.osSystem": "win11"
};
for (const [path, value] of Object.entries(expectedPcAnswers)) {
  const actual = migratedPc.answers[path]?.value;
  if (JSON.stringify(actual) !== JSON.stringify(value)) {
    report.error(`PC migration did not map "${path}" correctly`);
  }
}
if (Object.keys(migratedPc.answers).some((path) => path.startsWith("customize."))) {
  report.error("the PC migration left a customize.* answer behind");
}


/* ---------- Shared mockup model ---------- */

const layoutIds = (page, breakpoint) => page.layouts[breakpoint].map((block) => block.id).sort();
const sharedIds = (page) => layoutIds(page, "desktop").join("|");
const blockById = (page, breakpoint, id) => page.layouts[breakpoint].find((block) => block.id === id);
const allLayouts = (page, id) =>
  MOCKUP_BREAKPOINT_IDS.every((breakpoint) => blockById(page, breakpoint, id));

// An old-format mockup: different ids per format, one tablet-only button, one
// mobile-only image, a mobile-modified card and a desktop-modified text.
const oldDesktop = [
  createMockupBlock("card", "desktop", { id: "desk-card-0", x: 120, y: 300, w: 360, h: 220 }),
  createMockupBlock("card", "desktop", { id: "desk-card-1", x: 540, y: 300, w: 360, h: 220 }),
  createMockupBlock("text", "desktop", {
    id: "desk-text",
    x: 120,
    y: 560,
    w: 600,
    h: 140,
    text: "Texte bureau personnalisé"
  })
];
const oldTablet = [
  createMockupBlock("card", "tablet", { id: "tab-card-0", x: 48, y: 320, w: 210, h: 180 }),
  createMockupBlock("card", "tablet", { id: "tab-card-1", x: 279, y: 320, w: 210, h: 180 }),
  createMockupBlock("text", "tablet", {
    id: "tab-text",
    x: 48,
    y: 540,
    w: 672,
    h: 140,
    text: "Texte tablette"
  }),
  createMockupBlock("button", "tablet", {
    id: "tab-button",
    x: 284,
    y: 800,
    w: 200,
    h: 50,
    text: "Bouton tablette"
  })
];
const oldMobile = [
  createMockupBlock("card", "mobile", { id: "mob-card-0", x: 24, y: 300, w: 342, h: 150 }),
  createMockupBlock("card", "mobile", {
    id: "mob-card-1",
    x: 24,
    y: 470,
    w: 342,
    h: 150,
    title: "Titre mobile modifié",
    bg: "#FF0000"
  }),
  createMockupBlock("text", "mobile", {
    id: "mob-text",
    x: 24,
    y: 640,
    w: 342,
    h: 120,
    text: "Texte mobile"
  }),
  createMockupBlock("image", "mobile", {
    id: "mob-image",
    x: 24,
    y: 800,
    w: 342,
    h: 160,
    description: "Image mobile uniquement"
  })
];
const oldMockup = {
  version: 1,
  template: "blank",
  activePageId: "old-page",
  activeBreakpoint: "desktop",
  previewWidth: 1440,
  zoom: "fit",
  pages: [
    {
      id: "old-page",
      name: "Ancienne maquette",
      layouts: { desktop: oldDesktop, tablet: oldTablet, mobile: oldMobile }
    }
  ]
};
const migrated = normalizeMockup(oldMockup);
const migratedPage = migrated.pages[0];
if (migrated.version !== 2 || migratedPage.name !== "Ancienne maquette") {
  report.error("the old mockup did not keep its page data");
}
if (new Set(migratedPage.layouts.desktop.map((block) => block.id)).size !== 5) {
  report.error("the old mockup migration did not produce five shared blocks");
}
for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
  if (sharedIds(migratedPage) !== layoutIds(migratedPage, breakpoint).join("|")) {
    report.error(`the old mockup lost shared ids in ${breakpoint}`);
  }
  if (migratedPage.layouts[breakpoint].some((block) => !block.id)) {
    report.error(`the old mockup has an unnamed block in ${breakpoint}`);
  }
}
if (!allLayouts(migratedPage, "desk-card-1") || !allLayouts(migratedPage, "tab-button") || !allLayouts(migratedPage, "mob-image")) {
  report.error("a block that existed in only one old format was not shared");
}
if (blockById(migratedPage, "desktop", "desk-card-1")?.title !== "Titre mobile modifié" ||
    blockById(migratedPage, "mobile", "desk-card-1")?.title !== "Titre mobile modifié" ||
    blockById(migratedPage, "desktop", "desk-card-1")?.bg !== "#FF0000") {
  report.error("a modified mobile card did not replace the default desktop card");
}
if (blockById(migratedPage, "tablet", "desk-text")?.text !== "Texte bureau personnalisé" ||
    blockById(migratedPage, "mobile", "desk-text")?.text !== "Texte bureau personnalisé") {
  report.error("a modified desktop text did not win");
}
if (blockById(migratedPage, "desktop", "tab-button")?.text !== "Bouton tablette" ||
    blockById(migratedPage, "mobile", "tab-button")?.text !== "Bouton tablette") {
  report.error("the tablet-only button lost its text");
}
if (blockById(migratedPage, "desktop", "mob-image")?.description !== "Image mobile uniquement" ||
    blockById(migratedPage, "tablet", "mob-image")?.description !== "Image mobile uniquement") {
  report.error("the mobile-only image lost its description");
}
if (blockById(migratedPage, "tablet", "desk-card-0")?.x !== 48 ||
    blockById(migratedPage, "tablet", "desk-card-0")?.y !== 320 ||
    blockById(migratedPage, "mobile", "desk-card-1")?.y !== 470) {
  report.error("an old tablet/mobile position was lost");
}
if (blockById(migratedPage, "tablet", "desk-card-0")?.manual !== true ||
    blockById(migratedPage, "mobile", "tab-button")?.manual !== true) {
  report.error("old tablet/mobile blocks were not kept as manual positions");
}
const oldDesktopBottom = Math.max(...oldDesktop.map((block) => block.y + block.h));
if (blockById(migratedPage, "desktop", "tab-button")?.y <= oldDesktopBottom ||
    blockById(migratedPage, "desktop", "mob-image")?.y <= oldDesktopBottom) {
  report.error("a block that existed in only one old format was not added at the bottom");
}

// Old template fixtures: the old one-page/showcase model had different ids per
// format. The migration must not create overlaps, and a later automatic block
// must not cover a manual one.
const overlaps = (blocks) => {
  const found = [];
  for (let i = 0; i < blocks.length; i += 1) {
    for (let j = i + 1; j < blocks.length; j += 1) {
      const a = blocks[i];
      const b = blocks[j];
      if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) {
        found.push([a.type, a.id, b.type, b.id]);
      }
    }
  }
  return found;
};
const oldLayoutSpec = {
  "one-page": {
    desktop: [
      ["header", 0, 0, 1440, 80], ["hero", 120, 120, 1200, 320],
      ["heading", 120, 480, 560, 60], ["text", 120, 552, 560, 120],
      ["image", 720, 480, 600, 240], ["footer", 0, 816, 1440, 80]
    ],
    tablet: [
      ["header", 0, 0, 768, 72], ["hero", 48, 100, 672, 300],
      ["heading", 48, 440, 672, 60], ["text", 48, 512, 672, 120],
      ["image", 48, 650, 672, 220], ["footer", 0, 936, 768, 80]
    ],
    mobile: [
      ["header", 0, 0, 390, 64], ["hero", 24, 88, 342, 280],
      ["heading", 24, 392, 342, 60], ["text", 24, 464, 342, 110],
      ["image", 24, 592, 342, 160], ["footer", 0, 756, 390, 80]
    ]
  },
  showcase: {
    desktop: [
      ["header", 0, 0, 1440, 80], ["hero", 120, 120, 1200, 300],
      ["card", 120, 460, 360, 220], ["card", 540, 460, 360, 220],
      ["card", 960, 460, 360, 220], ["text", 120, 720, 1200, 80],
      ["footer", 0, 816, 1440, 80]
    ],
    tablet: [
      ["header", 0, 0, 768, 72], ["hero", 48, 100, 672, 280],
      ["card", 48, 420, 210, 180], ["card", 279, 420, 210, 180],
      ["card", 510, 420, 210, 180], ["text", 48, 640, 672, 100],
      ["footer", 0, 936, 768, 80]
    ],
    mobile: [
      ["header", 0, 0, 390, 64], ["hero", 24, 88, 342, 260],
      ["card", 24, 370, 342, 120], ["card", 24, 505, 342, 120],
      ["card", 24, 640, 342, 120], ["footer", 0, 756, 390, 80]
    ]
  }
};
const oldTemplate = (name) => ({
  version: 1,
  pages: [{
    id: `old-${name}`,
    name: `Old ${name}`,
    layouts: Object.fromEntries(MOCKUP_BREAKPOINT_IDS.map((breakpoint) => [
      breakpoint,
      oldLayoutSpec[name][breakpoint].map(([type, x, y, w, h], index) =>
        createMockupBlock(type, breakpoint, { id: `${breakpoint}-${type}-${index}`, x, y, w, h })
      )
    ]))
  }]
});
const oldOnePage = normalizeMockup(oldTemplate("one-page")).pages[0];
for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
  if (overlaps(oldOnePage.layouts[breakpoint]).length > 0) {
    report.error(`the migrated old one-page overlaps in ${breakpoint}`);
  }
}
const oldOnePageCard = addMockupBlock(oldOnePage, "card", "desktop");
for (const breakpoint of ["tablet", "mobile"]) {
  const autoCard = blockById(oldOnePage, breakpoint, oldOnePageCard.id);
  const manualBlocks = oldOnePage.layouts[breakpoint].filter((block) => block.manual === true);
  if (!autoCard || autoCard.manual === true ||
      overlaps([autoCard, ...manualBlocks]).some(([a, b]) => a === autoCard.id || b === autoCard.id)) {
    report.error(`a card added after migrating one-page covers a manual block in ${breakpoint}`);
  }
}
const oldShowcase = normalizeMockup(oldTemplate("showcase")).pages[0];
const oldShowcaseCard = addMockupBlock(oldShowcase, "card", "desktop");
for (const breakpoint of ["tablet", "mobile"]) {
  const autoCard = blockById(oldShowcase, breakpoint, oldShowcaseCard.id);
  const manualBlocks = oldShowcase.layouts[breakpoint].filter((block) => block.manual === true);
  if (!autoCard || autoCard.manual === true ||
      overlaps([autoCard, ...manualBlocks]).some(([a, b]) => a === autoCard.id || b === autoCard.id)) {
    report.error(`a card added after migrating showcase covers a manual block in ${breakpoint}`);
  }
}

// A title moved by hand on Mobile must not be covered by a later automatic image.
const titleProbe = createTemplateMockup("one-page");
const probePage = titleProbe.pages[0];
const probeImage = addMockupBlock(probePage, "image", "desktop");
const autoImageY = blockById(probePage, "mobile", probeImage.id)?.y;
const titleModel = createTemplateMockup("one-page");
const titlePage = titleModel.pages[0];
const mobileTitle = titlePage.layouts.mobile.find((block) => block.type === "heading");
mobileTitle.manual = true;
mobileTitle.x = 24;
mobileTitle.y = autoImageY;
const titleImage = addMockupBlock(titlePage, "image", "desktop");
const autoImage = blockById(titlePage, "mobile", titleImage.id);
const movedTitle = blockById(titlePage, "mobile", mobileTitle.id);
if (!autoImage || !movedTitle || autoImage.manual === true || movedTitle.y !== autoImageY ||
    overlaps([autoImage, movedTitle]).length > 0) {
  report.error("an automatic image covers a title moved by hand on Mobile");
}

// The automatic footer itself must also yield to a manual block.
const footerModel = createTemplateMockup("showcase");
const footerPage = footerModel.pages[0];
const automaticFooter = footerPage.layouts.mobile.find((block) => block.type === "footer");
const manualText = footerPage.layouts.mobile.find((block) => block.type === "text");
manualText.manual = true;
manualText.y = automaticFooter.y;
const footerPageNormalized = normalizeMockup({
  version: 2,
  pages: [{ id: footerPage.id, name: footerPage.name, layouts: footerPage.layouts }]
}).pages[0];
const footerAfter = blockById(footerPageNormalized, "mobile", automaticFooter.id);
const manualAfter = blockById(footerPageNormalized, "mobile", manualText.id);
if (!footerAfter || footerAfter.manual === true || !manualAfter ||
    manualAfter.y !== manualText.y || overlaps([footerAfter, manualAfter]).length > 0) {
  report.error("an automatic footer covers a manual block on Mobile");
}

// A new block added from a derived format goes to the bottom of all formats.
const newPage = emptyMockup().pages[0];
const firstBlock = addMockupBlock(newPage, "text", "desktop");
if (!allLayouts(newPage, firstBlock.id)) {
  report.error("a desktop-added block is missing from a format");
}
const beforeSecond = Object.fromEntries(
  MOCKUP_BREAKPOINT_IDS.map((breakpoint) => [
    breakpoint,
    Math.max(0, ...newPage.layouts[breakpoint].map((block) => block.y + block.h))
  ])
);
const secondBlock = addMockupBlock(newPage, "text", "tablet");
for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
  const added = blockById(newPage, breakpoint, secondBlock.id);
  if (!added) {
    report.error(`the tablet-added block is missing from ${breakpoint}`);
    continue;
  }
  if (added.y < beforeSecond[breakpoint]) {
    report.error(`the tablet-added block was not placed at the bottom of ${breakpoint}`);
  }
}
if (blockById(newPage, "tablet", secondBlock.id)?.manual !== true ||
    blockById(newPage, "mobile", secondBlock.id)?.manual !== true ||
    blockById(newPage, "desktop", firstBlock.id)?.manual === true) {
  report.error("the added block has the wrong manual flags");
}
secondBlock.text = "Modifié depuis tablette";
secondBlock.bg = "#123456";
syncMockupContent(newPage, "tablet");
for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
  const block = blockById(newPage, breakpoint, secondBlock.id);
  if (block?.text !== "Modifié depuis tablette" || block?.bg !== "#123456") {
    report.error(`the edited tablet content was not shared with ${breakpoint}`);
  }
}
deleteMockupBlock(newPage, firstBlock.id);
if (MOCKUP_BREAKPOINT_IDS.some((breakpoint) => blockById(newPage, breakpoint, firstBlock.id))) {
  report.error("deleting a block in one format did not remove it from the others");
}

// Template layouts keep the same ids and content in every format.
const showcase = createTemplateMockup("showcase");
const showcasePage = showcase.pages[0];
if (new Set(showcasePage.layouts.desktop.map((block) => block.id)).size !==
    showcasePage.layouts.desktop.length ||
    MOCKUP_BREAKPOINT_IDS.some((breakpoint) =>
      sharedIds(showcasePage) !== layoutIds(showcasePage, breakpoint).join("|"))) {
  report.error("a fresh template does not share its block ids");
}
const tabletCards = showcasePage.layouts.tablet.filter((block) => block.type === "card");
if (tabletCards.length !== 3 ||
    new Set(tabletCards.map((block) => block.y)).size !== 1 ||
    tabletCards.some((block) => block.w < 160) ||
    tabletCards.some((block, index) => index > 0 && block.x <= tabletCards[index - 1].x)) {
  report.error("the tablet card row was not preserved");
}
const mobileCards = showcasePage.layouts.mobile.filter((block) => block.type === "card");
if (mobileCards.length !== 3 ||
    mobileCards.some((block) => block.x !== 24 || block.w !== 342) ||
    mobileCards.some((block, index) => index > 0 && block.y <= mobileCards[index - 1].y)) {
  report.error("the mobile cards were not stacked full width in reading order");
}

// A row that becomes narrower than 160 px is split into stacked blocks.
const narrowCards = Array.from({ length: 5 }, (_, index) =>
  createMockupBlock("card", "desktop", {
    id: `narrow-${index}`,
    x: 120 + index * 280,
    y: 200,
    w: 240,
    h: 220
  })
);
const narrowPageInput = {
  version: 2,
  pages: [
    {
      id: "narrow-page",
      name: "Narrow",
      layouts: {
        desktop: narrowCards,
        tablet: narrowCards.map((block) => {
          const copy = createMockupBlock("card", "tablet", { id: block.id });
          for (const key of ["title", "text", "bg", "fg"]) copy[key] = block[key];
          return copy;
        }),
        mobile: narrowCards.map((block) => {
          const copy = createMockupBlock("card", "mobile", { id: block.id });
          for (const key of ["title", "text", "bg", "fg"]) copy[key] = block[key];
          return copy;
        })
      }
    }
  ]
};
const narrowPage = normalizeMockup(narrowPageInput).pages[0];
const narrowTablet = narrowPage.layouts.tablet;
if (narrowTablet.some((block) => block.x !== 24 || block.w !== 720) ||
    new Set(narrowTablet.map((block) => block.y)).size !== 5) {
  report.error("an unreadable tablet row was not split into full-width blocks");
}

// A manual position survives, and only the re-adapted format is recalculated.
const manualShowcase = createTemplateMockup("showcase").pages[0];
const manualTabletCard = manualShowcase.layouts.tablet.find((block) => block.type === "card");
const manualMobileCard = manualShowcase.layouts.mobile.find((block) => block.type === "card");
manualTabletCard.manual = true;
manualTabletCard.x = 10;
manualTabletCard.y = 20;
manualTabletCard.w = 250;
manualMobileCard.manual = true;
manualMobileCard.x = 7;
const manualNormalized = normalizeMockup({
  version: 2,
  pages: [{ id: manualShowcase.id, name: manualShowcase.name, layouts: manualShowcase.layouts }]
}).pages[0];
if (blockById(manualNormalized, "tablet", manualTabletCard.id)?.x !== 10 ||
    blockById(manualNormalized, "tablet", manualTabletCard.id)?.y !== 20 ||
    blockById(manualNormalized, "tablet", manualTabletCard.id)?.w !== 250) {
  report.error("a manual tablet position was overwritten");
}
for (const block of manualNormalized.layouts.tablet) delete block.manual;
autoLayoutMockupPage(manualNormalized, "tablet");
if (blockById(manualNormalized, "tablet", manualTabletCard.id)?.x === 10 ||
    blockById(manualNormalized, "mobile", manualMobileCard.id)?.manual !== true ||
    blockById(manualNormalized, "mobile", manualMobileCard.id)?.x !== 7) {
  report.error("re-adapting tablet changed the mobile overrides or kept the old tablet position");
}

// Long text grows a derived block instead of being cut off.
const longText = "Un texte très long qui doit tenir sur plusieurs lignes dans une colonne étroite et qui doit faire grandir le bloc pour ne jamais être coupé. ".repeat(4);
const longPage = normalizeMockup({
  version: 2,
  pages: [
    {
      id: "long-page",
      name: "Long",
      layouts: {
        desktop: [createMockupBlock("text", "desktop", { id: "long-text", x: 120, y: 120, w: 600, h: 140, text: longText })],
        tablet: [createMockupBlock("text", "tablet", { id: "long-text", x: 48, y: 120, w: 672, h: 140, text: longText })],
        mobile: [createMockupBlock("text", "mobile", { id: "long-text", x: 24, y: 120, w: 342, h: 120, text: longText })]
      }
    }
  ]
}).pages[0];
if (longPage.layouts.tablet[0].h <= 140 || longPage.layouts.mobile[0].h <= 120) {
  report.error("the tablet/mobile block height did not grow for a long text");
}

// The PDF receives every desktop page plus the mobile home page.
const twoPage = createTemplateMockup("one-page");
twoPage.pages.push({
  id: "second-page",
  name: "Deuxième page",
  layouts: { desktop: [createMockupBlock("text", "desktop", { id: "second-text" })], tablet: [], mobile: [] }
});
const pdfViews = mockupPdfViews(twoPage);
if (
  pdfViews.length !== 3 ||
  pdfViews[0].breakpoint !== "desktop" ||
  pdfViews[0].page.id !== twoPage.pages[0].id ||
  pdfViews[1].breakpoint !== "desktop" ||
  pdfViews[1].page.id !== "second-page" ||
  pdfViews[2].breakpoint !== "mobile" ||
  pdfViews[2].page.id !== twoPage.pages[0].id
) {
  report.error("the PDF views are not all desktop pages plus the mobile home page");
}

// The wide preview centres the original 1440 px content and stretches the
// header/footer, while the PDF renderer keeps its 1440 px artboard.
const widePage = createTemplateMockup("one-page").pages[0];
const widePreview = mockupPreviewLayout(widePage, "desktop", 1920);
if (!widePreview.wide || widePreview.width !== 1920 || widePreview.offset !== 240) {
  report.error("the wide desktop preview does not widen and centre the 1440 px frame");
}
const wideHeader = widePreview.blocks.find((block) => block.type === "header");
const wideFooter = widePreview.blocks.find((block) => block.type === "footer");
const wideHero = widePreview.blocks.find((block) => block.type === "hero");
const desktopHero = widePage.layouts.desktop.find((block) => block.type === "hero");
if (wideHeader?.x !== 0 || wideHeader?.w !== 1920 || wideFooter?.x !== 0 || wideFooter?.w !== 1920) {
  report.error("the wide preview header/footer do not span the full page");
}
if (!wideHero || !desktopHero || wideHero.x !== desktopHero.x + 240 || wideHero.w !== desktopHero.w) {
  report.error("the wide preview does not keep the content centred and at its 1440 px width");
}
const normalPreview = mockupPreviewLayout(widePage, "desktop", 1440);
if (normalPreview.wide || normalPreview.width !== 1440 || normalPreview.offset !== 0) {
  report.error("the normal desktop preview changed");
}

/* ---------- 2. Boot in jsdom ---------- */

const html = await readFile(path.join(ROOT, "index.html"), "utf8");
const virtualConsole = new VirtualConsole();
virtualConsole.on("jsdomError", (error) => {
  // jsdom has no canvas implementation; the mockup editor's fallback path is
  // what the static test exercises, and the browser session covers the drawing.
  if (String(error?.message ?? "").includes("HTMLCanvasElement")) {
    return;
  }
  console.error(error);
});
virtualConsole.on("error", (...args) => console.error(...args));
virtualConsole.on("warn", (...args) => console.warn(...args));
const dom = new JSDOM(html, {
  url: "https://briefkit.test/",
  runScripts: "outside-only",
  pretendToBeVisual: true,
  virtualConsole
});

dom.window.scrollTo = () => {};
if (!dom.window.matchMedia) {
  dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
}

/** Serves files from the repository, the way the static server would. */
async function stubFetch(input) {
  const url = new URL(String(input), "https://briefkit.test/");
  const relative = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const full = path.join(ROOT, relative);
  try {
    const body = await readFile(full, "utf8");
    return {
      ok: true,
      status: 200,
      async json() {
        return JSON.parse(body);
      }
    };
  } catch {
    return { ok: false, status: 404, async json() { return null; } };
  }
}

const install = () => {
  const define = (name, value) => {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  };
  define("window", dom.window);
  define("document", dom.window.document);
  define("navigator", dom.window.navigator);
  define("localStorage", dom.window.localStorage);
  define("sessionStorage", dom.window.sessionStorage);
  define("CustomEvent", dom.window.CustomEvent);
  define("Element", dom.window.Element);
  define("Node", dom.window.Node);
  define("HTMLElement", dom.window.HTMLElement);
  define("File", dom.window.File);
  define("Blob", dom.window.Blob);
  define("Event", dom.window.Event);
  define("fetch", stubFetch);
  globalThis.window.fetch = stubFetch;
};

const tick = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

/** @returns {{ name: string, visible: number }} the view currently shown. */
function visibleViews() {
  const names = ["home", "brief", "questionnaire", "summary"];
  const visible = names.filter((name) => {
    const element = dom.window.document.getElementById(`view-${name}`);
    return element && !element.hasAttribute("hidden");
  });
  return { visible: visible.length, names: visible };
}

async function go(hash) {
  dom.window.location.hash = hash;
  await tick(120);
}

try {
  install();
  await import("../assets/js/app.js");
  await tick(200);
  const doc = dom.window.document;

  const home = visibleViews();
  if (home.visible !== 1 || home.names[0] !== "home") {
    report.error(`on #/ the visible view(s) are [${home.names.join(", ")}], expected [home]`);
  }

  const cards = [...doc.querySelectorAll("#brief-list .brief-card")];
  if (cards.length !== 2) {
    report.error(`#/ lists ${cards.length} brief card(s), expected 2 active briefs`);
  }
  const cardLinks = cards.map((card) => card.querySelector("a")?.getAttribute("href"));
  for (const expected of ["#/website", "#/pc"]) {
    if (!cardLinks.includes(expected)) {
      report.error(`#/ does not offer the brief "${expected}"`);
    }
  }

  // The skip link moves focus to <main> and must not be routed as "#main".
  const skipLink = doc.querySelector(".skip-link");
  const skipHash = dom.window.location.hash;
  skipLink.click();
  await tick(20);
  if (dom.window.location.hash !== skipHash) {
    report.error(`the skip link changed the hash to "${dom.window.location.hash}"`);
  }
  if (doc.activeElement !== doc.getElementById("main")) {
    report.error("the skip link did not move focus to the main content");
  }

  // The wrong preference key written by an older version must disappear from
  // both contact envelopes when they are read.
  const legacyContact = {
    v: 1,
    savedAt: new Date().toISOString(),
    remember: false,
    answers: { "contact.identity.undefined": { value: true } }
  };
  dom.window.localStorage.setItem("briefkit.contact", JSON.stringify(legacyContact));
  dom.window.sessionStorage.setItem("briefkit.contact", JSON.stringify({ ...legacyContact, remember: true }));
  loadContact();
  for (const [label, storage] of [
    ["localStorage", dom.window.localStorage],
    ["sessionStorage", dom.window.sessionStorage]
  ]) {
    const envelope = storage.getItem("briefkit.contact");
    const answers = envelope ? JSON.parse(envelope).answers ?? {} : {};
    if (Object.prototype.hasOwnProperty.call(answers, "contact.identity.undefined")) {
      report.error(`loadContact did not remove contact.identity.undefined from ${label}`);
    }
  }
  forgetContact();

  // "Forget my contact details" must work before any brief has been opened.
  const contactEnvelope = (answers) => ({
    v: 1,
    savedAt: new Date().toISOString(),
    remember: true,
    answers
  });
  dom.window.localStorage.setItem(
    "briefkit.contact",
    JSON.stringify(contactEnvelope({ "contact.identity.fullName": { value: "Local Contact" } }))
  );
  dom.window.sessionStorage.setItem(
    "briefkit.contact",
    JSON.stringify(contactEnvelope({ "contact.identity.email": { value: "session@example.com" } }))
  );
  const originalConfirm = dom.window.confirm;
  dom.window.confirm = () => true;
  doc.getElementById("forget-contact").click();
  await tick(120);
  dom.window.confirm = originalConfirm;
  if (
    dom.window.localStorage.getItem("briefkit.contact") !== null ||
    dom.window.sessionStorage.getItem("briefkit.contact") !== null
  ) {
    report.error("Forget my contact details did not clear both stores without an open questionnaire");
  }

  await go("#/website");
  const brief = visibleViews();
  if (brief.visible !== 1 || brief.names[0] !== "brief") {
    report.error(`on #/website the visible view(s) are [${brief.names.join(", ")}], expected [brief]`);
  }
  const briefTitle = doc.getElementById("brief-title")?.textContent ?? "";
  if (!briefTitle.trim()) {
    report.error("#/website did not fill the brief title");
  }

  await go("#/website/start");
  const questionnaire = visibleViews();
  if (questionnaire.visible !== 1 || questionnaire.names[0] !== "questionnaire") {
    report.error(
      `on #/website/start the visible view(s) are [${questionnaire.names.join(", ")}], expected [questionnaire]`
    );
  }
  const firstStep = doc.getElementById("step-title")?.textContent ?? "";
  if (!firstStep.trim()) {
    report.error("#/website/start rendered no step title");
  }
  if (dom.window.location.hash !== "#/website/step/contact") {
    report.error(`#/website/start must rewrite the address to the first step, got "${dom.window.location.hash}"`);
  }
  const contactSection = doc.querySelector('.field[data-path="contact.identity.email"]')?.closest(".step__section");
  const contactPairNotice = [...(contactSection?.querySelectorAll(".notice") ?? [])].find((notice) =>
    notice.textContent.includes("Email or phone: at least one of the two.")
  );
  const emailField = doc.querySelector('.field[data-path="contact.identity.email"]');
  if (
    !contactPairNotice ||
    !emailField ||
    !(contactPairNotice.compareDocumentPosition(emailField) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING)
  ) {
    report.error("the email-or-phone notice is not above the email and phone fields");
  }
  const navToggle = doc.querySelector("#step-nav .step-nav__toggle");
  if (
    !navToggle ||
    navToggle.getAttribute("aria-expanded") !== "false" ||
    navToggle.getAttribute("aria-controls") !== "step-nav-list" ||
    !doc.getElementById("step-nav-list")
  ) {
    report.error("the step menu toggle does not control its list correctly");
  }
  navToggle?.click();
  await tick(20);
  if (navToggle?.getAttribute("aria-expanded") !== "true") {
    report.error("the step menu toggle did not open");
  }
  doc.querySelector('#step-nav a[href="#/website/step/contact"]')?.click();
  await tick(20);
  if (navToggle?.getAttribute("aria-expanded") !== "false") {
    report.error("the step menu did not close after choosing a step");
  }
  const siteNavLinks = [...doc.querySelectorAll("#step-nav a")];
  const siteCurrent = [...doc.querySelectorAll('#step-nav [aria-current="step"]')];
  if (siteNavLinks.length !== 9) {
    report.error(`the website step list shows ${siteNavLinks.length} link(s), expected 9`);
  }
  if (siteCurrent.length !== 1 || siteCurrent[0].getAttribute("href") !== "#/website/step/contact") {
    report.error("the step list does not mark the current contact step with aria-current");
  }

  await go("#/website/step/project");
  const secondStep = doc.getElementById("step-title")?.textContent ?? "";
  if (!secondStep.trim() || secondStep === firstStep) {
    report.error("#/website/step/project did not render the second step");
  }
  const projectCurrent = doc.querySelector('#step-nav [aria-current="step"]');
  if (projectCurrent?.getAttribute("href") !== "#/website/step/project") {
    report.error("the step list does not follow navigation to the project step");
  }
  doc.querySelector('#step-nav a[href="#/website/step/contact"]')?.click();
  await tick(120);
  if (!dom.window.location.hash.includes("/step/contact")) {
    report.error("clicking a step in the step list did not navigate");
  }
  await go("#/website/step/project");
  const projectDescription = doc.getElementById("f-project-context-description");
  if (!projectDescription) {
    report.error("the project description field is missing");
  } else {
    projectDescription.value = "Un projet à décrire";
    projectDescription.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  }

  // The optional mockup step must render its editor in the static test too.
  await go("#/website/step/mockup");
  if (!doc.getElementById("f-mockup-choice-create")) {
    report.error("#/website/step/mockup did not render the mockup activation control");
  }
  if (!doc.querySelector(".mockup-editor")) {
    report.error("#/website/step/mockup did not render the mockup editor");
  }
  if (doc.querySelector("#step-content .help-toggle")) {
    report.error("the mockup step still shows help buttons");
  }
  if (
    !doc.querySelector('.field[data-path="mockup.choice.create"] .field__help-inline') ||
    !doc.querySelector('.field[data-path="mockup.builder.design"] .field__help-inline')
  ) {
    report.error("the mockup step does not show both help texts inline");
  }
  const reflowButton = doc.querySelector(".mockup-reflow");
  if (!reflowButton || !reflowButton.disabled) {
    report.error("the mockup re-adapt button must start disabled on desktop");
  } else {
    const breakpointButton = (label) =>
      [...doc.querySelectorAll(".mockup-breakpoint")].find((button) => button.textContent === label);
    breakpointButton("Tablet")?.click();
    await tick(30);
    if (reflowButton.disabled) {
      report.error("the mockup re-adapt button must be enabled on tablet");
    }
    breakpointButton("Desktop")?.click();
    await tick(30);
    if (!reflowButton.disabled) {
      report.error("the mockup re-adapt button must be disabled again on desktop");
    }
  }

  // A language change must re-render the visible step and load the brief's
  // bundle for the new language, not only the shared bundle.
  const switchLanguage = async (code, expectedTitle) => {
    const select = doc.getElementById("language-select");
    if (!select) {
      return false;
    }
    select.value = code;
    select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    const started = Date.now();
    while (Date.now() - started < 2500) {
      if ((doc.getElementById("step-title")?.textContent ?? "") === expectedTitle) {
        return true;
      }
      await tick(50);
    }
    return false;
  };
  if (!(await switchLanguage("fr", "Maquette (facultatif)"))) {
    report.error("the questionnaire step did not follow a language change to French");
  }
  if (!(await switchLanguage("en", "Mockup (optional)"))) {
    report.error("the questionnaire step did not follow a language change back to English");
  }

  // The shared schedule lists must follow the questionnaire's documented order.
  await go("#/website/step/schedule");
  const valuesFor = (path) =>
    [...doc.querySelectorAll(`.field[data-path="${path}"] input[type="radio"]`)].map((input) => input.value);
  const expectedValues = [
    ["schedule.money.monthly", ["0-10", "10-30", "30-75", "75-150", "150+"]],
    ["schedule.money.flexibility", ["fixed", "little", "flexible"]],
    ["schedule.timing.urgency", ["asap", "3months", "6months", "later"]]
  ];
  for (const [path, expected] of expectedValues) {
    const actual = valuesFor(path);
    if (actual.join(",") !== expected.join(",")) {
      report.error(`"${path}" is displayed as [${actual.join(", ")}], expected [${expected.join(", ")}]`);
    }
  }

  await go("#/website/summary");
  const summary = visibleViews();
  if (summary.visible !== 1 || summary.names[0] !== "summary") {
    report.error(`on #/website/summary the visible view(s) are [${summary.names.join(", ")}], expected [summary]`);
  }
  if (!doc.getElementById("summary-content")?.children.length) {
    report.error("#/website/summary rendered an empty recap");
  }
  const websiteMissing = doc.querySelector("#summary-content .summary__missing");
  if (!websiteMissing) {
    report.error("the incomplete website recap does not list the missing answers");
  }
  if (!doc.querySelector("#summary-content .summary__section")) {
    report.error("the incomplete website recap hides the filled sections");
  }
  const websiteExports = [...doc.querySelectorAll("#summary-actions [data-export]")];
  if (websiteExports.length !== 5 || websiteExports.some((button) => !button.disabled)) {
    report.error("the incomplete website recap does not disable every export");
  }
  const firstMissingLink = websiteMissing?.querySelector(".summary__missing-link");
  const expectedMissingHref = firstMissingLink?.getAttribute("href");
  if (!firstMissingLink || !expectedMissingHref) {
    report.error("the missing-answer list has no link to a field");
  } else {
    firstMissingLink.click();
    await tick(150);
    if (dom.window.location.hash !== expectedMissingHref) {
      report.error(`the missing-field link navigated to "${dom.window.location.hash}", expected "${expectedMissingHref}"`);
    }
    if (doc.activeElement?.id !== "f-contact-identity-fullName") {
      report.error(`the missing-field link did not focus the name field: ${doc.activeElement?.id}`);
    }
    await go("#/website/summary");
  }

  // The shop section appears for a shop page, the "sell online" goal, or the
  // online-payment feature.
  await go("#/website/step/pages");
  const shopVisible = () => {
    const wrapper = doc.querySelector('.field[data-path="pages.shop.productCount"]')?.closest(".section-wrapper");
    return Boolean(wrapper && !wrapper.hidden);
  };
  if (shopVisible()) {
    report.error("the shop section should start hidden when no shop trigger is checked");
  }
  doc.getElementById("f-pages-structure-pages-shop")?.click();
  await tick(80);
  if (!shopVisible()) {
    report.error("the shop section did not appear for a Shop page");
  }
  doc.getElementById("f-pages-structure-pages-shop")?.click();
  await tick(80);

  await go("#/website/step/project");
  doc.getElementById("f-project-context-goals-sell")?.click();
  await tick(80);
  await go("#/website/step/pages");
  if (!shopVisible()) {
    report.error("the shop section did not appear for the Sell online goal");
  }
  await go("#/website/step/project");
  doc.getElementById("f-project-context-goals-sell")?.click();
  await tick(80);
  await go("#/website/step/pages");

  // A required checkbox group has no native "required" on each checkbox: the
  // legend must announce it, and the fieldset must not carry aria-required.
  doc.getElementById("f-pages-features-features-payment")?.click();
  await tick(100);
  if (!shopVisible()) {
    report.error("the shop section did not appear for online payment");
  }
  const paymentGroup = doc.querySelector('.field[data-path="pages.shop.paymentMethods"] fieldset');
  const paymentLegend = paymentGroup?.querySelector("legend");
  const hiddenRequired = paymentLegend?.querySelector(".visually-hidden");
  if (!paymentGroup || paymentGroup.hasAttribute("aria-required")) {
    report.error("the required checkbox group should not carry aria-required on its fieldset");
  }
  if (!hiddenRequired || hiddenRequired.textContent.trim() !== "Required" || hiddenRequired.hasAttribute("aria-hidden")) {
    report.error("the required checkbox group legend should announce Required");
  }
  doc.getElementById("f-pages-features-features-payment")?.click();
  await tick(80);
  if (shopVisible()) {
    report.error("the shop section stayed visible after all shop triggers were unchecked");
  }

  await go("#/pc");
  if (visibleViews().names[0] !== "brief" || !(doc.getElementById("brief-title")?.textContent ?? "").trim()) {
    report.error("#/pc did not render the PC brief page");
  }
  await go("#/pc/start");
  if (!dom.window.location.hash.startsWith("#/pc/step/")) {
    report.error(`#/pc/start did not open the PC questionnaire, hash is "${dom.window.location.hash}"`);
  }

  await go("#/does-not-exist/step/nope");
  const fallback = visibleViews();
  if (fallback.visible !== 1 || fallback.names[0] !== "home") {
    report.error(`an unknown route showed [${fallback.names.join(", ")}], expected [home]`);
  }

  /* ---------- 3. A complete journey, validation included ---------- */

  const submit = () => {
    doc.getElementById("questionnaire-form").dispatchEvent(
      new dom.window.Event("submit", { bubbles: true, cancelable: true })
    );
  };
  const clickById = (id) => {
    const element = doc.getElementById(id);
    if (!element) {
      report.error(`missing control #${id}`);
      return false;
    }
    element.click();
    return true;
  };
  const fill = (id, value) => {
    const element = doc.getElementById(id);
    if (!element) {
      report.error(`missing control #${id}`);
      return false;
    }
    element.value = value;
    element.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    return true;
  };

  await go("#/pc/step/contact");

  const assertHelp = async (fieldPath) => {
    const field = doc.querySelector(`.field[data-path="${fieldPath}"]`);
    const toggle = field?.querySelector(".help-toggle");
    const panel = field?.querySelector(".help-panel");
    if (!toggle || !panel || toggle.getAttribute("aria-expanded") !== "false" || !panel.hidden) {
      report.error(`the help panel for "${fieldPath}" does not start closed and controlled`);
      return;
    }
    if (toggle.getAttribute("aria-controls") !== panel.id) {
      report.error(`the help toggle for "${fieldPath}" does not control its panel`);
    }
    if (toggle.closest("label, legend")) {
      report.error(`the help toggle for "${fieldPath}" is still inside a label or legend`);
    }
    if (!toggle.parentElement?.classList.contains("field__tail")) {
      report.error(`the help toggle for "${fieldPath}" is not kept with the last word`);
    }
    if (!(toggle.getAttribute("aria-label") ?? "").startsWith("Help: ")) {
      report.error(`the help toggle for "${fieldPath}" has no question-specific accessible name`);
    }
    toggle.click();
    await tick(20);
    if (toggle.getAttribute("aria-expanded") !== "true" || panel.hidden) {
      report.error(`the help panel for "${fieldPath}" did not open`);
    }
    toggle.click();
    await tick(20);
    if (toggle.getAttribute("aria-expanded") !== "false" || !panel.hidden) {
      report.error(`the help panel for "${fieldPath}" did not close`);
    }
  };
  await assertHelp("contact.identity.availability");
  await assertHelp("contact.identity.rememberContact");
  const rememberField = doc.querySelector('.field[data-path="contact.identity.rememberContact"]');
  const rememberInput = rememberField?.querySelector(".field__inline-row > .option__control");
  const rememberText = rememberField?.querySelector(".field__checkbox-text");
  const rememberLabels = rememberField
    ? [...rememberField.querySelectorAll(".field__checkbox-text label[for]")]
    : [];
  if (
    !rememberInput ||
    !rememberText ||
    rememberInput.closest("label") ||
    rememberLabels.length !== 2 ||
    rememberLabels.some((label) => label.getAttribute("for") !== rememberInput.id)
  ) {
    report.error("a checkbox with help does not keep its checkbox and complete label in separate columns");
  }
  if (doc.querySelector("details.help")) {
    report.error("the old details-based help panel is still rendered");
  }

  // Submitting an empty required step must show an error and stay put.
  submit();
  await tick(80);
  const errorText = doc.querySelector(".field--invalid .field__error")?.textContent ?? "";
  if (!errorText.trim()) {
    report.error("submitting the required step with no answer showed no error message");
  }
  if (!dom.window.location.hash.includes("/step/contact")) {
    report.error(`an invalid step must not navigate, hash became "${dom.window.location.hash}"`);
  }

  fill("f-contact-identity-fullName", "Camille Martin");
  fill("f-contact-identity-email", "camille@example.com");
  clickById("f-contact-identity-rememberContact");
  await tick(350);
  const savedContact = JSON.parse(dom.window.localStorage.getItem("briefkit.contact") ?? "null");
  if (!savedContact?.remember || savedContact.answers?.["contact.identity.rememberContact"]?.value !== true) {
    report.error("Remember my contact details was not saved under contact.identity.rememberContact");
  }
  if (
    savedContact?.answers &&
    Object.prototype.hasOwnProperty.call(savedContact.answers, "contact.identity.undefined")
  ) {
    report.error("The legacy contact.identity.undefined key was stored with the remembered contact");
  }

  // The draft is opt-in, contains no contact details, stores its own choice,
  // and unchecking it deletes it.
  const keepDraft = doc.getElementById("f-contact-identity-keepDraft");
  if (!keepDraft || keepDraft.checked || dom.window.localStorage.getItem("briefkit.draft.pc") !== null) {
    report.error("the keep-draft option must start unchecked without a stored draft");
  }
  clickById("f-contact-identity-keepDraft");
  await tick(350);
  const draft = JSON.parse(dom.window.localStorage.getItem("briefkit.draft.pc") ?? "null");
  if (!draft || draft.answers?.["contact.identity.keepDraft"]?.value !== true) {
    report.error("the keep-draft choice was not stored with the draft");
  }
  const draftContactKeys = Object.keys(draft?.answers ?? {}).filter(
    (path) => path.startsWith("contact.identity.") && path !== "contact.identity.keepDraft"
  );
  if (draftContactKeys.length > 0) {
    report.error(`the draft contains contact answers: ${draftContactKeys.join(", ")}`);
  }
  const contactAfterDraft = JSON.parse(dom.window.localStorage.getItem("briefkit.contact") ?? "null");
  if (contactAfterDraft?.answers && "contact.identity.keepDraft" in contactAfterDraft.answers) {
    report.error("the keep-draft choice was stored with the contact details");
  }
  const { BriefSession } = await import("../assets/js/questionnaire.js");
  const draftSession = new BriefSession("pc", {});
  await draftSession.load();
  if (!draftSession.keepDraft() || draftSession.answers["contact.identity.keepDraft"]?.value !== true) {
    report.error("the saved draft was not restored as a kept draft");
  }
  clickById("f-contact-identity-keepDraft");
  await tick(350);
  if (dom.window.localStorage.getItem("briefkit.draft.pc") !== null) {
    report.error("unchecking keep-draft did not delete the draft");
  }
  submit();
  await tick(150);

  if (!dom.window.location.hash.includes("/step/usage")) {
    report.error(`after the contact step the hash is "${dom.window.location.hash}", expected the usage step`);
  }

  // A required radio group must block an empty step.
  submit();
  await tick(80);
  if (!dom.window.location.hash.includes("/step/usage")) {
    report.error(`an empty required usage step must not navigate, hash became "${dom.window.location.hash}"`);
  }
  await assertHelp("usage.usage.primary");
  const stepHelpButtons = [...doc.querySelectorAll("#step-content .field[data-path] .help-toggle")];
  const stepHelpNames = stepHelpButtons.map((button) => button.getAttribute("aria-label"));
  if (new Set(stepHelpNames).size !== stepHelpNames.length) {
    report.error("some help buttons on the step share the same accessible name");
  }
  if (doc.querySelector("#step-content legend .help-toggle")) {
    report.error("a help button is still inside a legend");
  }
  const { renderField } = await import("../assets/js/fields.js");
  const probeAnswer = { value: "" };
  const probe = renderField(
    {
      id: "probe",
      type: "text",
      labelKey: "steps.contact.availability",
      unknownAllowed: true
    },
    "probe.section.text",
    { get: () => probeAnswer, set: (patch) => Object.assign(probeAnswer, patch) },
    {}
  );
  doc.body.append(probe);
  const probeRow = probe.querySelector(".field__control-row");
  const probeUnknown = probe.querySelector('input[type="checkbox"]');
  const probeInput = probe.querySelector('input[type="text"]');
  if (!probeRow || !probeUnknown || !probeInput || !probeRow.contains(probeUnknown) || !probeRow.contains(probeInput)) {
    report.error('"I don\'t know" is not on the same line as a text input');
  }
  probe.remove();
  const primaryGroup = doc.querySelector('.field[data-path="usage.usage.primary"] fieldset');
  if (!primaryGroup || primaryGroup.hasAttribute("aria-required")) {
    report.error("the required radio group should not carry aria-required on its fieldset");
  }
  const primaryRadios = [...(primaryGroup?.querySelectorAll('input[type="radio"]') ?? [])];
  if (primaryRadios.length === 0 || !primaryRadios.every((radio) => radio.hasAttribute("required"))) {
    report.error("the radios of a required group should carry the required attribute");
  }
  clickById("f-usage-usage-primary-gaming");
  await tick(60);
  const resolutionOptions = doc.querySelector('.field[data-path="usage.usage.gamingResolution"] .field__options');
  const resolutionUnknown = doc.getElementById("f-usage-usage-gamingResolution-unknown");
  if (
    !resolutionOptions ||
    resolutionUnknown?.closest(".field__options") !== resolutionOptions ||
    resolutionOptions.lastElementChild !== resolutionUnknown?.closest("label")
  ) {
    report.error('"I don\'t know" is not the last option of the radio group');
  }
  // The generic "I don't know" is the only mechanism left on this optional field.
  clickById("f-usage-usage-gamingResolution-unknown");
  await tick(60);
  submit();
  await tick(150);

  if (!dom.window.location.hash.includes("/step/preset")) {
    report.error(`after the usage step the hash is "${dom.window.location.hash}", expected the preset step`);
  }
  clickById("f-preset-choice-preset-office");
  await tick(60);
  submit();
  await tick(150);

  // Performance/storage, case/cooling, connectivity, software, peripherals,
  // schedule and remarks have no required answer.
  for (const expected of ["case", "connectivity", "software", "peripherals", "schedule"]) {
    submit();
    await tick(150);
    if (!dom.window.location.hash.endsWith(`/step/${expected}`)) {
      report.error(`the PC journey ended on "${dom.window.location.hash}", expected step "${expected}"`);
    }
    if (expected === "software") {
      const win10 = doc.getElementById("f-software-software-osSystem-win10");
      const win10Label = win10?.closest("label")?.querySelector(".option__text")?.textContent ?? "";
      if (!win10Label.includes("standard support ended")) {
        report.error(`Windows 10 does not mention the end of standard support: "${win10Label}"`);
      }
    }
  }
  const monthlyField = doc.querySelector('.field[data-path="schedule.money.monthly"]');
  if (!monthlyField?.hidden) {
    report.error("the PC budget still displays the monthly budget");
  }
  const amountInput = doc.getElementById("f-schedule-money-amount");
  const amountRange = doc.getElementById("f-schedule-money-amount-range");
  const noMaximum = doc.getElementById("f-schedule-money-amount-nomax");
  for (const input of [amountInput, amountRange]) {
    if (!input || input.min !== "300" || input.max !== "5000" || input.step !== "50") {
      report.error("the PC budget slider is not 300 to 5000 by 50");
    }
  }
  if (!noMaximum) {
    report.error("the PC budget has no No maximum option");
  }
  for (const path of ["schedule.timing.targetDate", "schedule.timing.urgency", "schedule.money.flexibility"]) {
    if (doc.querySelector(`.field[data-path="${path}"]`)?.hidden !== false) {
      report.error(`the PC budget hid the field "${path}"`);
    }
  }
  submit();
  await tick(150);
  submit();
  await tick(200);

  if (!dom.window.location.hash.endsWith("/summary")) {
    report.error(`the journey ended on "${dom.window.location.hash}", expected the summary`);
  }
  const sections = doc.querySelectorAll("#summary-content .summary__section");
  if (sections.length < 2) {
    report.error(`the recap shows ${sections.length} section(s), expected the answered ones`);
  }
  if (doc.querySelector("#summary-content .summary__missing")) {
    report.error("the complete PC recap still lists missing answers");
  }
  const pcExports = [...doc.querySelectorAll("#summary-actions [data-export]")];
  if (pcExports.length !== 5 || pcExports.some((button) => button.disabled)) {
    report.error("the complete PC recap did not re-enable every export");
  }
  const recap = doc.getElementById("summary-content")?.textContent ?? "";
  if (!recap.includes("Office and internet")) {
    report.error("the recap does not show the chosen preset by name (a raw identifier would be shown instead)");
  }
  if (!recap.includes("Gaming")) {
    report.error("the recap does not show the option label of the answered question");
  }
  if (!recap.includes("Points to define with the provider")) {
    report.error('the recap does not collect the "I don\'t know" answer in the open points section');
  }

  // The recap must follow a language change too, using the brief's new bundle.
  const switchLanguageOnSummary = async (code, expectedTitle) => {
    const select = doc.getElementById("language-select");
    if (!select) {
      return false;
    }
    select.value = code;
    select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    const started = Date.now();
    while (Date.now() - started < 2500) {
      if ((doc.querySelector(".summary__title")?.textContent ?? "") === expectedTitle) {
        return true;
      }
      await tick(50);
    }
    return false;
  };
  if (!(await switchLanguageOnSummary("fr", "Cahier des charges — PC fixe"))) {
    report.error("the recap did not follow a language change to French");
  }
  if (!(await switchLanguageOnSummary("en", "PC build brief"))) {
    report.error("the recap did not follow a language change back to English");
  }

  // Forgetting contact details while the recap is visible must repaint that
  // recap, not the hidden questionnaire step.
  const recapBeforeForget = doc.getElementById("summary-content")?.textContent ?? "";
  if (!recapBeforeForget.includes("Camille Martin") || !recapBeforeForget.includes("camille@example.com")) {
    report.error("the recap does not show the contact details before forgetting them");
  }
  const recapConfirmOriginal = dom.window.confirm;
  dom.window.confirm = () => true;
  doc.getElementById("summary-forget")?.click();
  await tick(200);
  dom.window.confirm = recapConfirmOriginal;
  const afterForget = visibleViews();
  if (afterForget.visible !== 1 || afterForget.names[0] !== "summary") {
    report.error(`forgetting contact details changed the visible view to [${afterForget.names.join(", ")}]`);
  }
  const recapAfterForget = doc.getElementById("summary-content")?.textContent ?? "";
  if (recapAfterForget.includes("Camille Martin") || recapAfterForget.includes("camille@example.com")) {
    report.error("the visible recap still shows contact details after forgetting them");
  }
  if (
    dom.window.localStorage.getItem("briefkit.contact") !== null ||
    dom.window.sessionStorage.getItem("briefkit.contact") !== null
  ) {
    report.error("forgetting contact details from the recap left a contact store behind");
  }

  // Delete my data also removes an optional draft.
  dom.window.localStorage.setItem(
    "briefkit.draft.pc",
    JSON.stringify({
      v: 1,
      savedAt: new Date().toISOString(),
      schemaVersion: 2,
      currentStepId: "contact",
      answers: { "contact.identity.keepDraft": { value: true } }
    })
  );
  const clearConfirmOriginal = dom.window.confirm;
  dom.window.confirm = () => true;
  doc.getElementById("summary-clear")?.click();
  await tick(200);
  dom.window.confirm = clearConfirmOriginal;
  if (dom.window.localStorage.getItem("briefkit.draft.pc") !== null) {
    report.error("Delete my data did not remove the optional draft");
  }
  const afterClear = visibleViews();
  if (afterClear.visible !== 1 || afterClear.names[0] !== "home") {
    report.error(`Delete my data did not return to the home page: [${afterClear.names.join(", ")}]`);
  }
} catch (error) {
  report.error(`the jsdom boot failed: ${error.message}`);
}

report.finish(
  `${cases.length} route case(s), one full boot, and one journey from the first step to the recap`
);
