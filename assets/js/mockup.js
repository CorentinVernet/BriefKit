/**
 * The optional website mockup.
 *
 * The data model is deliberately plain JSON: it is stored with the other
 * answers in sessionStorage and rendered again for the recap and the PDF. A
 * mockup has pages; a page has one layout per breakpoint; a layout is a list of
 * positioned blocks.
 *
 * The visual editor is a canvas, because the CSP forbids inline styles and
 * because the same renderer is used to produce the PNG embedded in the PDF. The
 * accessible editing path is the block list and the inspector: the canvas is a
 * visual accelerator, not the only way to move or resize a block.
 */

import { t, tInLanguage, SUPPORTED_LANGUAGES } from "./i18n.js";

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
const GRID = 8;
const MIN_WIDTH = 40;
const MIN_HEIGHT = 30;
const PDF_SCALE = 2;
const PAGE_BOTTOM_MARGIN = 80;
const MAX_PAGE_HEIGHT = 6000;
const MIN_PREVIEW_WIDTH = 280;
const MAX_PREVIEW_WIDTH = 1920;
const WIDTH_HANDLE_WIDTH = 24;
const MAX_CANVAS_PIXELS = 30_000_000;
const MOCKUP_VERSION = 2;
const RESPONSIVE_MARGIN = 24;
const RESPONSIVE_GAP = 24;
const MIN_ROW_BLOCK_WIDTH = 160;
const MOCKUP_TEXT_FIELDS = ["site", "links", "title", "subtitle", "button", "text", "description"];
const MOCKUP_SHARED_FIELDS = [...MOCKUP_TEXT_FIELDS, "bg", "fg"];

export const MOCKUP_BREAKPOINTS = {
  desktop: { width: 1440, height: 900, labelKey: "mockup.breakpoint.desktop" },
  tablet: { width: 768, height: 1024, labelKey: "mockup.breakpoint.tablet" },
  mobile: { width: 390, height: 844, labelKey: "mockup.breakpoint.mobile" }
};

export const MOCKUP_BREAKPOINT_IDS = ["desktop", "tablet", "mobile"];

/** Width thresholds used by the live responsive viewport. */
export function mockupBreakpointForWidth(width) {
  const value = Number(width) || 0;
  if (value >= 1024) {
    return "desktop";
  }
  if (value >= 600) {
    return "tablet";
  }
  return "mobile";
}

/** The page grows when a block extends below its breakpoint's base height. */
export function mockupPageHeight(page, breakpoint) {
  const bp = MOCKUP_BREAKPOINTS[breakpoint] ?? MOCKUP_BREAKPOINTS.desktop;
  const blocks = page?.layouts?.[breakpoint] ?? [];
  const bottom = blocks.reduce((maximum, block) => Math.max(maximum, block.y + block.h), 0);
  if (bottom <= bp.height) {
    return bp.height;
  }
  return clamp(
    Math.ceil(Math.max(bp.height, bottom + PAGE_BOTTOM_MARGIN)),
    bp.height,
    MAX_PAGE_HEIGHT
  );
}

export const MOCKUP_BLOCK_TYPES = [
  "header",
  "hero",
  "heading",
  "text",
  "image",
  "gallery",
  "button",
  "card",
  "form",
  "footer"
];

const TEMPLATE_IDS = ["blank", "one-page", "showcase", "shop"];

const DEFAULT_COLORS = {
  header: { bg: "#FFFFFF", fg: "#16181F" },
  hero: { bg: "#E9EAFB", fg: "#16181F" },
  heading: { bg: "#FFFFFF", fg: "#16181F" },
  text: { bg: "#FFFFFF", fg: "#5A6070" },
  image: { bg: "#F2F3F8", fg: "#5A6070" },
  gallery: { bg: "#F2F3F8", fg: "#5A6070" },
  button: { bg: "#4338CA", fg: "#FFFFFF" },
  card: { bg: "#FFFFFF", fg: "#16181F" },
  form: { bg: "#F2F3F8", fg: "#16181F" },
  footer: { bg: "#16181F", fg: "#FFFFFF" }
};

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function snap(value) {
  return Math.round(value / GRID) * GRID;
}

let identifier = 0;

function newId(prefix = "block") {
  identifier += 1;
  return `${prefix}-${Date.now().toString(36)}-${identifier}`;
}

function pageName(number) {
  return number > 1 ? t("mockup.pageNameNumber", { number }) : t("mockup.defaultPageName");
}

function emptyLayouts() {
  return { desktop: [], tablet: [], mobile: [] };
}

export function emptyMockup() {
  const id = newId("page");
  return {
    version: MOCKUP_VERSION,
    template: "blank",
    activePageId: id,
    activeBreakpoint: "desktop",
    previewWidth: MOCKUP_BREAKPOINTS.desktop.width,
    zoom: "fit",
    pages: [{ id, name: pageName(1), layouts: emptyLayouts() }]
  };
}

function sizeFor(type, breakpoint) {
  const bp = MOCKUP_BREAKPOINTS[breakpoint];
  if (type === "header") {
    return [bp.width, breakpoint === "mobile" ? 64 : breakpoint === "tablet" ? 72 : 80];
  }
  if (type === "footer") {
    return [bp.width, breakpoint === "mobile" ? 80 : breakpoint === "tablet" ? 80 : 80];
  }
  if (type === "hero") {
    return breakpoint === "mobile" ? [342, 280] : breakpoint === "tablet" ? [672, 300] : [1200, 320];
  }
  if (type === "image") {
    return breakpoint === "mobile" ? [342, 180] : breakpoint === "tablet" ? [672, 260] : [600, 240];
  }
  if (type === "gallery") {
    return breakpoint === "mobile" ? [342, 260] : breakpoint === "tablet" ? [672, 240] : [1200, 240];
  }
  if (type === "card") {
    return breakpoint === "mobile" ? [342, 150] : breakpoint === "tablet" ? [210, 180] : [360, 220];
  }
  if (type === "form") {
    return breakpoint === "mobile" ? [342, 380] : breakpoint === "tablet" ? [600, 360] : [600, 360];
  }
  if (type === "button") {
    return breakpoint === "mobile" ? [180, 48] : [220, 56];
  }
  if (type === "heading") {
    return breakpoint === "mobile" ? [342, 60] : breakpoint === "tablet" ? [672, 70] : [600, 80];
  }
  return breakpoint === "mobile" ? [342, 120] : breakpoint === "tablet" ? [672, 140] : [600, 140];
}

function defaultContent(type, translate = t) {
  if (type === "header") {
    return { site: translate("mockup.sample.site"), links: translate("mockup.sample.links") };
  }
  if (type === "hero") {
    return {
      title: translate("mockup.sample.heroTitle"),
      subtitle: translate("mockup.sample.heroText"),
      button: translate("mockup.sample.cta")
    };
  }
  if (type === "heading") {
    return { text: translate("mockup.sample.heading") };
  }
  if (type === "text") {
    return { text: translate("mockup.sample.text") };
  }
  if (type === "image") {
    return { description: translate("mockup.sample.imageDescription") };
  }
  if (type === "gallery") {
    return {
      title: translate("mockup.sample.galleryTitle"),
      description: translate("mockup.sample.galleryDescription")
    };
  }
  if (type === "button") {
    return { text: translate("mockup.sample.cta") };
  }
  if (type === "card") {
    return { title: translate("mockup.sample.cardTitle"), text: translate("mockup.sample.cardText") };
  }
  if (type === "form") {
    return { title: translate("mockup.sample.formTitle"), button: translate("mockup.sample.cta") };
  }
  return { text: translate("mockup.sample.footer") };
}

export function createMockupBlock(type, breakpoint, overrides = {}) {
  const [width, height] = sizeFor(type, breakpoint);
  const bp = MOCKUP_BREAKPOINTS[breakpoint];
  const colors = DEFAULT_COLORS[type] ?? DEFAULT_COLORS.text;
  return {
    id: newId(),
    type,
    x: type === "header" || type === "footer" ? 0 : snap(Math.max(24, (bp.width - width) / 2)),
    y: type === "header" ? 0 : type === "footer" ? bp.height - height : 120,
    w: Math.min(width, bp.width),
    h: Math.min(height, bp.height),
    bg: colors.bg,
    fg: colors.fg,
    ...defaultContent(type),
    ...overrides
  };
}

function normalizeBlock(raw, breakpoint) {
  if (!raw || typeof raw !== "object" || !MOCKUP_BLOCK_TYPES.includes(raw.type)) {
    return null;
  }
  const [defaultWidth, defaultHeight] = sizeFor(raw.type, breakpoint);
  const bp = MOCKUP_BREAKPOINTS[breakpoint];
  const block = {
    ...createMockupBlock(raw.type, breakpoint),
    ...raw,
    id: String(raw.id || newId()),
    type: raw.type,
    manual: raw.manual === true,
    x: Number.isFinite(Number(raw.x)) ? Number(raw.x) : 0,
    y: Number.isFinite(Number(raw.y)) ? Number(raw.y) : 0,
    w: Number.isFinite(Number(raw.w)) ? Number(raw.w) : defaultWidth,
    h: Number.isFinite(Number(raw.h)) ? Number(raw.h) : defaultHeight,
    bg: isValidHex(raw.bg) ? raw.bg : DEFAULT_COLORS[raw.type].bg,
    fg: isValidHex(raw.fg) ? raw.fg : DEFAULT_COLORS[raw.type].fg
  };
  block.w = clamp(block.w, MIN_WIDTH, bp.width);
  block.h = clamp(block.h, MIN_HEIGHT, MAX_PAGE_HEIGHT);
  block.x = clamp(block.x, 0, bp.width - block.w);
  block.y = clamp(block.y, 0, MAX_PAGE_HEIGHT - block.h);
  for (const key of ["site", "links", "title", "subtitle", "button", "text", "description"]) {
    if (typeof block[key] !== "string") {
      block[key] = "";
    }
  }
  return block;
}


/* ---------- Shared content and responsive layouts ---------- */

function copyMockupContent(target, source) {
  for (const key of MOCKUP_SHARED_FIELDS) {
    target[key] = source[key];
  }
}

function mockupContentSignature(block) {
  return MOCKUP_TEXT_FIELDS.map((key) => String(block[key] ?? "")).join("\u0001");
}

function defaultContentForLanguage(type, language) {
  return defaultContent(type, (key) => tInLanguage(key, language));
}

function isDefaultTextBlock(block) {
  if (!block || !MOCKUP_BLOCK_TYPES.includes(block.type)) {
    return false;
  }
  const languages = new Set(SUPPORTED_LANGUAGES);
  for (const language of languages) {
    const reference = defaultContentForLanguage(block.type, language);
    const keys = Object.keys(reference).filter((key) => MOCKUP_TEXT_FIELDS.includes(key));
    if (
      keys.length > 0 &&
      keys.every((key) => String(block[key] ?? "") === String(reference[key] ?? ""))
    ) {
      return true;
    }
  }
  return false;
}

function readingOrder(blocks) {
  return [...blocks].sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Groups desktop blocks that start on the same visual line (8 px tolerance). */
function rowGroups(blocks) {
  const rows = [];
  for (const block of readingOrder(blocks)) {
    let row = rows.find((candidate) => Math.abs(candidate.y - block.y) <= GRID);
    if (!row) {
      row = { y: block.y, blocks: [] };
      rows.push(row);
    }
    row.blocks.push(block);
  }
  for (const row of rows) {
    row.blocks.sort((a, b) => a.x - b.x || a.y - b.y);
  }
  rows.sort((a, b) => a.y - b.y);
  return rows;
}

function bottomOf(blocks) {
  return blocks.reduce((maximum, block) => Math.max(maximum, block.y + block.h), 0);
}

function rectanglesOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

let measurementCanvas = null;

function fallbackLines(text, maxWidth, size, weight = 400) {
  const factor = weight >= 600 ? 0.62 : 0.55;
  const characterWidth = Math.max(1, size * factor);
  const lines = [];
  for (const paragraph of String(text ?? "").split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (candidate.length * characterWidth <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) {
        lines.push(line);
        line = "";
      }
      if (word.length * characterWidth <= maxWidth) {
        line = word;
        continue;
      }
      let rest = word;
      const chunkSize = Math.max(1, Math.floor(maxWidth / characterWidth));
      while (rest.length > 0) {
        lines.push(rest.slice(0, chunkSize));
        rest = rest.slice(chunkSize);
      }
    }
    if (line) {
      lines.push(line);
    }
  }
  return lines.length > 0 ? lines : [""];
}

function measureBlockLines(text, maxWidth, size, weight = 400) {
  const width = Math.max(1, Number(maxWidth) || 1);
  if (typeof document !== "undefined") {
    try {
      if (!measurementCanvas) {
        measurementCanvas = document.createElement("canvas");
      }
      const ctx = measurementCanvas.getContext?.("2d") ?? null;
      if (ctx) {
        setFont(ctx, size, weight);
        return wrapLines(ctx, text, width);
      }
    } catch {
      // jsdom or a browser without a 2D context: use the deterministic estimate.
    }
  }
  return fallbackLines(text, width, size, weight);
}

/** Height required by the text renderer for a block at this width. */
function requiredBlockHeight(block, width) {
  const w = Math.max(MIN_WIDTH, Number(width) || MIN_WIDTH);
  const type = block.type;
  if (type === "heading") {
    const padding = clamp(w * 0.03, 16, 30);
    const size = clamp(w * 0.045, 22, 32);
    const lineHeight = size * 1.2;
    const lines = measureBlockLines(block.text, w - padding * 2, size, 700).length;
    // The text is drawn from the top padding; only the last glyph line needs
    // to fit, not a full bottom padding plus leading.
    return Math.ceil(padding + (lines - 1) * lineHeight + size * 1.05 + 2);
  }
  if (type === "text") {
    const padding = clamp(w * 0.03, 16, 30);
    const size = clamp(w * 0.022, 14, 18);
    const lineHeight = size * 1.55;
    const lines = measureBlockLines(block.text, w - padding * 2, size, 400).length;
    return Math.ceil(padding + (lines - 1) * lineHeight + size * 1.05 + 2);
  }
  if (type === "hero") {
    const padding = clamp(w * 0.035, 20, 44);
    const titleSize = clamp(w * 0.033, 24, 42);
    const subtitleSize = clamp(w * 0.015, 14, 18);
    const titleLines = measureBlockLines(block.title, w - padding * 2, titleSize, 700).length;
    const subtitleLines = measureBlockLines(block.subtitle, w - padding * 2, subtitleSize, 400).length;
    return Math.ceil(
      padding * 2 +
        titleLines * titleSize * 1.18 +
        10 +
        subtitleLines * subtitleSize * 1.45 +
        (block.button ? 10 + 52 : 0)
    );
  }
  if (type === "image") {
    if (!block.description) {
      return 0;
    }
    const padding = clamp(w * 0.04, 18, 34);
    const size = clamp(w * 0.018, 11, 14);
    const lines = measureBlockLines(block.description, w - padding * 2, size, 400).length;
    return Math.ceil(28 + 36 * (lines - 1) + size + padding * 2 + 16);
  }
  if (type === "gallery") {
    const padding = clamp(w * 0.03, 16, 30);
    const titleSize = clamp(w * 0.025, 16, 24);
    const descriptionSize = clamp(w * 0.018, 11, 14);
    const titleLines = block.title
      ? measureBlockLines(block.title, w - padding * 2, titleSize, 700).length
      : 0;
    const descriptionLines = block.description
      ? measureBlockLines(block.description, w - padding * 2, descriptionSize, 400).length
      : 0;
    return Math.ceil(
      padding * 2 +
        (titleLines ? titleLines * titleSize * 1.3 + 8 : 0) +
        80 +
        (descriptionLines ? descriptionLines * descriptionSize * 1.4 + 8 : 0)
    );
  }
  if (type === "card") {
    const padding = clamp(w * 0.06, 16, 26);
    const titleSize = clamp(w * 0.055, 18, 24);
    const textSize = clamp(w * 0.03, 12, 15);
    const titleLines = measureBlockLines(block.title, w - padding * 2, titleSize, 700).length;
    const textLines = measureBlockLines(block.text, w - padding * 2, textSize, 400).length;
    return Math.ceil(
      padding +
        titleLines * titleSize * 1.2 +
        8 +
        (textLines - 1) * textSize * 1.5 +
        textSize * 1.05 +
        2
    );
  }
  if (type === "form") {
    const padding = clamp(w * 0.045, 18, 30);
    const titleSize = clamp(w * 0.045, 20, 26);
    const titleLines = measureBlockLines(block.title, w - padding * 2, titleSize, 700).length;
    return Math.ceil(
      padding * 2 + titleLines * 30 + 14 + 3 * 36 + 2 * 10 + (block.button ? 44 : 0)
    );
  }
  return 0;
}

function autoBlockHeight(block, breakpoint, width) {
  return Math.max(sizeFor(block.type, breakpoint)[1], requiredBlockHeight(block, width));
}

function placeNewBlock(block, breakpoint, blocks) {
  const bp = MOCKUP_BREAKPOINTS[breakpoint];
  if (block.type === "header") {
    block.x = 0;
    block.y = 0;
  } else if (block.type === "footer") {
    block.x = 0;
    block.y = Math.max(0, bp.height - block.h - 8);
  } else {
    block.y = snap(bottomOf(blocks) + RESPONSIVE_GAP);
  }
  block.w = clamp(block.w, MIN_WIDTH, bp.width);
  block.h = clamp(block.h, MIN_HEIGHT, MAX_PAGE_HEIGHT);
  block.x = clamp(snap(block.x), 0, bp.width - block.w);
  block.y = clamp(snap(block.y), 0, MAX_PAGE_HEIGHT - block.h);
}

/** Copies the same texts and colours from the active format to all others. */
export function syncMockupContent(page, sourceBreakpoint = "desktop") {
  if (!page?.layouts) {
    return;
  }
  const source = page.layouts[sourceBreakpoint] ?? [];
  const sourceById = new Map(source.map((block) => [block.id, block]));
  for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
    if (breakpoint === sourceBreakpoint) {
      continue;
    }
    for (const block of page.layouts[breakpoint] ?? []) {
      const origin = sourceById.get(block.id);
      if (origin) {
        copyMockupContent(block, origin);
      }
    }
  }
}

/**
 * Recomputes the non-manual blocks of one derived format from the desktop
 * layout. A manual block keeps its x/y/w; its height still grows when its text
 * needs more room.
 */
export function autoLayoutMockupPage(page, breakpoint) {
  if (!page?.layouts || breakpoint === "desktop") {
    return;
  }
  const bp = MOCKUP_BREAKPOINTS[breakpoint];
  const desktop = page.layouts.desktop ?? [];
  const target = page.layouts[breakpoint] ?? [];
  if (target.length === 0 || desktop.length === 0) {
    return;
  }
  const targetById = new Map(target.map((block) => [block.id, block]));
  const contentWidth = bp.width - 2 * RESPONSIVE_MARGIN;
  const geometry = new Map();
  const header = desktop.find((block) => block.type === "header");
  const footer = desktop.find((block) => block.type === "footer");
  const headerHeight = header ? sizeFor("header", breakpoint)[1] : 0;
  const footerHeight = footer ? sizeFor("footer", breakpoint)[1] : 0;
  let cursor = header ? headerHeight + RESPONSIVE_GAP : RESPONSIVE_GAP;
  const rows = rowGroups(desktop.filter((block) => block.type !== "header" && block.type !== "footer"));
  const place = (block, width, x, y) => {
    const targetBlock = targetById.get(block.id) ?? block;
    geometry.set(block.id, { x, y, w: width, h: autoBlockHeight(targetBlock, breakpoint, width) });
  };

  if (breakpoint === "mobile") {
    for (const row of rows) {
      for (const block of row.blocks) {
        place(block, contentWidth, RESPONSIVE_MARGIN, cursor);
        cursor += geometry.get(block.id).h + RESPONSIVE_GAP;
      }
    }
  } else {
    for (const row of rows) {
      const blocks = row.blocks;
      let preserve = blocks.length > 1;
      const minX = Math.min(...blocks.map((block) => block.x));
      const maxX = Math.max(...blocks.map((block) => block.x + block.w));
      const naturalWidth = maxX - minX;
      const factor = naturalWidth > 0 ? contentWidth / naturalWidth : 1;
      if (preserve) {
        preserve = blocks.every((block) => block.w * factor >= MIN_ROW_BLOCK_WIDTH);
      }
      if (preserve) {
        let rowHeight = 0;
        for (const block of blocks) {
          const width = block.w * factor;
          const x = RESPONSIVE_MARGIN + (block.x - minX) * factor;
          place(block, width, x, cursor);
          rowHeight = Math.max(rowHeight, geometry.get(block.id).h);
        }
        cursor += rowHeight + RESPONSIVE_GAP;
      } else {
        for (const block of blocks) {
          place(block, contentWidth, RESPONSIVE_MARGIN, cursor);
          cursor += geometry.get(block.id).h + RESPONSIVE_GAP;
        }
      }
    }
  }

  const contentBottom = cursor - RESPONSIVE_GAP;
  if (header) {
    geometry.set(header.id, { x: 0, y: 0, w: bp.width, h: headerHeight });
  }
  if (footer) {
    geometry.set(footer.id, {
      x: 0,
      y: Math.max(bp.height - footerHeight - 8, contentBottom + RESPONSIVE_GAP),
      w: bp.width,
      h: footerHeight
    });
  }

  for (const block of target) {
    if (block.manual === true) {
      const needed = requiredBlockHeight(block, block.w);
      if (needed > block.h) {
        block.h = clamp(needed, MIN_HEIGHT, MAX_PAGE_HEIGHT);
      }
      continue;
    }
    const next = geometry.get(block.id);
    if (next) {
      block.x = next.x;
      block.y = next.y;
      block.w = next.w;
      block.h = next.h;
    }
  }

  // A manual block is an obstacle. Automatic blocks (including a footer)
  // move below it instead of covering it; manual blocks themselves never move.
  const placed = target.filter((block) => block.manual === true);
  const automatic = target
    .filter((block) => block.manual !== true)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  for (const block of automatic) {
    let guard = 0;
    while (guard < 200) {
      const collisions = placed.filter((other) => other !== block && rectanglesOverlap(block, other));
      if (collisions.length === 0) {
        break;
      }
      const lowest = Math.max(...collisions.map((other) => other.y + other.h));
      const below = Math.ceil((lowest + RESPONSIVE_GAP) / GRID) * GRID;
      block.y = clamp(Math.max(below, block.y + GRID), 0, MAX_PAGE_HEIGHT - block.h);
      guard += 1;
    }
    placed.push(block);
  }
}

function ensureSharedV2Page(page) {
  const layouts = page.layouts;
  const ids = [];
  for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
    for (const block of layouts[breakpoint]) {
      if (!ids.includes(block.id)) {
        ids.push(block.id);
      }
    }
  }
  for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
    const existing = new Map(layouts[breakpoint].map((block) => [block.id, block]));
    for (const id of ids) {
      if (existing.has(id)) {
        continue;
      }
      const source =
        layouts.desktop.find((block) => block.id === id) ??
        layouts.tablet.find((block) => block.id === id) ??
        layouts.mobile.find((block) => block.id === id);
      if (!source) {
        continue;
      }
      const block = createMockupBlock(source.type, breakpoint, {
        id,
        manual: breakpoint !== "desktop"
      });
      copyMockupContent(block, source);
      placeNewBlock(block, breakpoint, layouts[breakpoint]);
      layouts[breakpoint].push(block);
      existing.set(id, block);
    }
  }
  syncMockupContent(page, "desktop");
}

function pairOldBlocks(baseBlocks, candidateBlocks) {
  const pairs = new Map();
  const byType = new Map();
  for (const block of candidateBlocks) {
    if (!byType.has(block.type)) {
      byType.set(block.type, []);
    }
    byType.get(block.type).push(block);
  }
  for (const block of readingOrder(baseBlocks)) {
    const candidates = byType.get(block.type) ?? [];
    const unused = candidates.filter((candidate) => ![...pairs.values()].includes(candidate));
    const match = unused.find((candidate) => candidate.id === block.id) ?? unused[0];
    if (match) {
      pairs.set(block, match);
    }
  }
  return pairs;
}

function chooseOldContent(slot) {
  const { desktop, tablet, mobile } = slot;
  if (desktop) {
    if (isDefaultTextBlock(desktop)) {
      const modified = [mobile, tablet].find((block) => block && !isDefaultTextBlock(block));
      if (modified) {
        return modified;
      }
    }
    return desktop;
  }
  if (tablet) {
    if (isDefaultTextBlock(tablet) && mobile && !isDefaultTextBlock(mobile)) {
      return mobile;
    }
    return tablet;
  }
  return mobile;
}

function migrateV1Page(page) {
  const desktop = page.layouts.desktop;
  const tablet = page.layouts.tablet;
  const mobile = page.layouts.mobile;
  const desktopToTablet = pairOldBlocks(desktop, tablet);
  const desktopToMobile = pairOldBlocks(desktop, mobile);
  const usedTablet = new Set(desktopToTablet.values());
  const usedMobile = new Set(desktopToMobile.values());
  const extraTablet = tablet.filter((block) => !usedTablet.has(block));
  const extraMobile = mobile.filter((block) => !usedMobile.has(block));
  const tabletToMobile = pairOldBlocks(extraTablet, extraMobile);
  const usedExtraMobile = new Set(tabletToMobile.values());
  const slots = [];
  for (const block of desktop) {
    slots.push({
      desktop: block,
      tablet: desktopToTablet.get(block) ?? null,
      mobile: desktopToMobile.get(block) ?? null
    });
  }
  for (const block of extraTablet) {
    slots.push({ desktop: null, tablet: block, mobile: tabletToMobile.get(block) ?? null });
  }
  for (const block of extraMobile) {
    if (!usedExtraMobile.has(block)) {
      slots.push({ desktop: null, tablet: null, mobile: block });
    }
  }
  const blockToSlot = new Map();
  for (const slot of slots) {
    for (const block of [slot.desktop, slot.tablet, slot.mobile]) {
      if (block) {
        blockToSlot.set(block, slot);
      }
    }
  }
  const usedIds = new Set();
  const slotById = new Map();
  for (const slot of slots) {
    let id = slot.desktop?.id ?? slot.tablet?.id ?? slot.mobile?.id ?? newId();
    if (usedIds.has(id)) {
      id = newId();
    }
    usedIds.add(id);
    slot.id = id;
    slotById.set(id, slot);
  }
  for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
    const original = page.layouts[breakpoint];
    const next = [];
    const bySlot = new Map();
    for (const block of original) {
      const slot = blockToSlot.get(block);
      if (!slot || bySlot.has(slot)) {
        continue;
      }
      const source = chooseOldContent(slot);
      block.id = slot.id;
      copyMockupContent(block, source);
      block.manual = breakpoint !== "desktop";
      bySlot.set(slot, block);
      next.push(block);
    }
    for (const slot of slots) {
      if (bySlot.has(slot)) {
        continue;
      }
      const source = chooseOldContent(slot);
      const block = createMockupBlock(source.type, breakpoint, {
        id: slot.id,
        manual: breakpoint !== "desktop"
      });
      copyMockupContent(block, source);
      placeNewBlock(block, breakpoint, next);
      next.push(block);
    }
    page.layouts[breakpoint] = next;
  }
}

export function addMockupBlock(page, type, activeBreakpoint) {
  const breakpoint = MOCKUP_BREAKPOINT_IDS.includes(activeBreakpoint) ? activeBreakpoint : "desktop";
  const id = newId();
  const blocks = {};
  for (const target of MOCKUP_BREAKPOINT_IDS) {
    const block = createMockupBlock(type, target, { id });
    if (target !== "desktop") {
      block.manual = breakpoint !== "desktop";
    }
    blocks[target] = block;
  }
  for (const target of MOCKUP_BREAKPOINT_IDS) {
    copyMockupContent(blocks[target], blocks.desktop);
    placeNewBlock(blocks[target], target, page.layouts[target]);
    page.layouts[target].push(blocks[target]);
  }
  autoLayoutMockupPage(page, "tablet");
  autoLayoutMockupPage(page, "mobile");
  return blocks[breakpoint];
}

export function deleteMockupBlock(page, id) {
  for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
    page.layouts[breakpoint] = page.layouts[breakpoint].filter((block) => block.id !== id);
  }
}

export function normalizeMockup(value) {
  const fresh = emptyMockup();
  if (!value || typeof value !== "object" || !Array.isArray(value.pages) || value.pages.length === 0) {
    return fresh;
  }

  const isCurrentFormat = Number(value.version) === MOCKUP_VERSION;
  const pages = value.pages
    .filter((page) => page && typeof page === "object")
    .map((page, index) => {
      const id = String(page.id || newId("page"));
      const layouts = page.layouts && typeof page.layouts === "object" ? page.layouts : {};
      const normalized = {
        id,
        name: typeof page.name === "string" && page.name.trim() ? page.name.trim() : pageName(index + 1),
        layouts: {
          desktop: (Array.isArray(layouts.desktop) ? layouts.desktop : [])
            .map((block) => normalizeBlock(block, "desktop"))
            .filter(Boolean),
          tablet: (Array.isArray(layouts.tablet) ? layouts.tablet : [])
            .map((block) => normalizeBlock(block, "tablet"))
            .filter(Boolean),
          mobile: (Array.isArray(layouts.mobile) ? layouts.mobile : [])
            .map((block) => normalizeBlock(block, "mobile"))
            .filter(Boolean)
        }
      };
      if (isCurrentFormat) {
        ensureSharedV2Page(normalized);
      } else {
        migrateV1Page(normalized);
      }
      autoLayoutMockupPage(normalized, "tablet");
      autoLayoutMockupPage(normalized, "mobile");
      return normalized;
    });

  if (pages.length === 0) {
    return fresh;
  }

  let activeBreakpoint = MOCKUP_BREAKPOINT_IDS.includes(value.activeBreakpoint)
    ? value.activeBreakpoint
    : "desktop";
  let previewWidth = Number.isFinite(Number(value.previewWidth))
    ? clamp(Math.round(Number(value.previewWidth)), MIN_PREVIEW_WIDTH, MAX_PREVIEW_WIDTH)
    : MOCKUP_BREAKPOINTS[activeBreakpoint].width;
  if (Number.isFinite(Number(value.previewWidth))) {
    activeBreakpoint = mockupBreakpointForWidth(previewWidth);
  }
  const storedZoom = value.zoom;
  const numericZoom = Number(storedZoom);
  const zoom =
    storedZoom === "fit"
      ? "fit"
      : [0.5, 0.75, 1].includes(numericZoom)
        ? numericZoom
        : "fit";

  return {
    version: MOCKUP_VERSION,
    template: TEMPLATE_IDS.includes(value.template) ? value.template : "blank",
    activePageId: pages.some((page) => page.id === value.activePageId) ? value.activePageId : pages[0].id,
    activeBreakpoint,
    previewWidth,
    zoom,
    pages
  };
}

export function hasMockupContent(mockup) {
  const model = normalizeMockup(mockup);
  return model.pages.some((page) =>
    MOCKUP_BREAKPOINT_IDS.some((breakpoint) => page.layouts[breakpoint].length > 0)
  );
}

export function activeMockupPage(mockup) {
  const model = normalizeMockup(mockup);
  return model.pages.find((page) => page.id === model.activePageId) ?? model.pages[0];
}

function templateBlock(type, breakpoint, x, y, w, h, overrides = {}) {
  return createMockupBlock(type, breakpoint, { x: snap(x), y: snap(y), w, h, ...overrides });
}

/** Keeps the template footer inside the base artboard after grid snapping. */
function templateFooterY(breakpoint) {
  return MOCKUP_BREAKPOINTS[breakpoint].height - 88;
}

function onePageTemplate(breakpoint) {
  if (breakpoint === "desktop") {
    return [
      templateBlock("header", breakpoint, 0, 0, 1440, 80),
      templateBlock("hero", breakpoint, 120, 120, 1200, 320),
      templateBlock("heading", breakpoint, 120, 480, 560, 60),
      templateBlock("text", breakpoint, 120, 550, 560, 120),
      templateBlock("image", breakpoint, 720, 480, 600, 240),
      templateBlock("footer", breakpoint, 0, templateFooterY(breakpoint), MOCKUP_BREAKPOINTS[breakpoint].width, 80)
    ];
  }
  if (breakpoint === "tablet") {
    return [
      templateBlock("header", breakpoint, 0, 0, 768, 72),
      templateBlock("hero", breakpoint, 48, 100, 672, 300),
      templateBlock("heading", breakpoint, 48, 440, 672, 60),
      templateBlock("text", breakpoint, 48, 510, 672, 120),
      templateBlock("image", breakpoint, 48, 650, 672, 220),
      templateBlock("footer", breakpoint, 0, templateFooterY(breakpoint), MOCKUP_BREAKPOINTS[breakpoint].width, 80)
    ];
  }
  return [
    templateBlock("header", breakpoint, 0, 0, 390, 64),
    templateBlock("hero", breakpoint, 24, 88, 342, 280),
    templateBlock("heading", breakpoint, 24, 392, 342, 60),
    templateBlock("text", breakpoint, 24, 460, 342, 110),
    templateBlock("image", breakpoint, 24, 590, 342, 160),
    templateBlock("footer", breakpoint, 0, templateFooterY(breakpoint), MOCKUP_BREAKPOINTS[breakpoint].width, 80)
  ];
}

function showcaseTemplate(breakpoint) {
  if (breakpoint === "desktop") {
    return [
      templateBlock("header", breakpoint, 0, 0, 1440, 80),
      templateBlock("hero", breakpoint, 120, 120, 1200, 300),
      templateBlock("card", breakpoint, 120, 460, 360, 220),
      templateBlock("card", breakpoint, 540, 460, 360, 220, {
        title: t("mockup.sample.cardTitle"),
        text: t("mockup.sample.cardText")
      }),
      templateBlock("card", breakpoint, 960, 460, 360, 220, {
        title: t("mockup.sample.cardTitle"),
        text: t("mockup.sample.cardText")
      }),
      templateBlock("text", breakpoint, 120, 720, 1200, 80),
      templateBlock("footer", breakpoint, 0, templateFooterY(breakpoint), MOCKUP_BREAKPOINTS[breakpoint].width, 80)
    ];
  }
  if (breakpoint === "tablet") {
    return [
      templateBlock("header", breakpoint, 0, 0, 768, 72),
      templateBlock("hero", breakpoint, 48, 100, 672, 280),
      templateBlock("card", breakpoint, 48, 420, 210, 180),
      templateBlock("card", breakpoint, 279, 420, 210, 180),
      templateBlock("card", breakpoint, 510, 420, 210, 180),
      templateBlock("text", breakpoint, 48, 640, 672, 100),
      templateBlock("footer", breakpoint, 0, templateFooterY(breakpoint), MOCKUP_BREAKPOINTS[breakpoint].width, 80)
    ];
  }
  return [
    templateBlock("header", breakpoint, 0, 0, 390, 64),
    templateBlock("hero", breakpoint, 24, 88, 342, 260),
    templateBlock("card", breakpoint, 24, 370, 342, 120),
    templateBlock("card", breakpoint, 24, 505, 342, 120),
    templateBlock("card", breakpoint, 24, 640, 342, 120),
    templateBlock("footer", breakpoint, 0, templateFooterY(breakpoint), MOCKUP_BREAKPOINTS[breakpoint].width, 80)
  ];
}

function shopTemplate(breakpoint) {
  const base = showcaseTemplate(breakpoint);
  return base.map((block) => {
    if (block.type !== "card") {
      return block;
    }
    return {
      ...block,
      title: t("mockup.sample.productTitle"),
      text: t("mockup.sample.productText")
    };
  });
}

export function createTemplateMockup(templateId) {
  const model = emptyMockup();
  model.template = TEMPLATE_IDS.includes(templateId) ? templateId : "blank";
  if (model.template === "blank") {
    return model;
  }
  const generator =
    model.template === "one-page"
      ? onePageTemplate
      : model.template === "shop"
        ? shopTemplate
        : showcaseTemplate;
  const desktop = generator("desktop");
  model.pages[0].layouts = {
    desktop,
    tablet: desktop.map((block) => {
      const derived = createMockupBlock(block.type, "tablet", { id: block.id });
      copyMockupContent(derived, block);
      return derived;
    }),
    mobile: desktop.map((block) => {
      const derived = createMockupBlock(block.type, "mobile", { id: block.id });
      copyMockupContent(derived, block);
      return derived;
    })
  };
  autoLayoutMockupPage(model.pages[0], "tablet");
  autoLayoutMockupPage(model.pages[0], "mobile");
  return normalizeMockup(model);
}

/* ---------- Colour and text helpers ---------- */

function hexToRgb(hex) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? ""));
  if (!match) {
    return { r: 0, g: 0, b: 0 };
  }
  const value = parseInt(match[1], 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function rgbToHex(r, g, b) {
  return `#${[r, g, b]
    .map((value) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0"))
    .join("")}`;
}

function withAlpha(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function hsvToRgb(h, s, v) {
  const hue = ((h % 360) + 360) % 360;
  const saturation = clamp(s, 0, 1);
  const value = clamp(v, 0, 1);
  const chroma = value * saturation;
  const section = hue / 60;
  const second = chroma * (1 - Math.abs((section % 2) - 1));
  let red = 0;
  let green = 0;
  let blue = 0;
  if (section < 1) [red, green, blue] = [chroma, second, 0];
  else if (section < 2) [red, green, blue] = [second, chroma, 0];
  else if (section < 3) [red, green, blue] = [0, chroma, second];
  else if (section < 4) [red, green, blue] = [0, second, chroma];
  else if (section < 5) [red, green, blue] = [second, 0, chroma];
  else [red, green, blue] = [chroma, 0, second];
  const match = value - chroma;
  return { r: (red + match) * 255, g: (green + match) * 255, b: (blue + match) * 255 };
}

function rgbToHsv(r, g, b) {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const maximum = Math.max(red, green, blue);
  const minimum = Math.min(red, green, blue);
  const delta = maximum - minimum;
  let hue = 0;
  if (delta !== 0) {
    if (maximum === red) hue = 60 * (((green - blue) / delta) % 6);
    else if (maximum === green) hue = 60 * ((blue - red) / delta + 2);
    else hue = 60 * ((red - green) / delta + 4);
  }
  if (hue < 0) hue += 360;
  return { h: hue, s: maximum === 0 ? 0 : delta / maximum, v: maximum };
}

function hexToHsv(hex) {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHsv(r, g, b);
}

function hsvToHex(h, s, v) {
  const { r, g, b } = hsvToRgb(h, s, v);
  return rgbToHex(r, g, b);
}

function setFont(ctx, size, weight = 400) {
  ctx.font = `${weight} ${Math.max(8, Math.round(size))}px ${FONT}`;
}

function roundedRect(ctx, x, y, width, height, radius = 0) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  for (const paragraph of String(text ?? "").split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) {
        lines.push(line);
        line = "";
      }
      if (ctx.measureText(word).width <= maxWidth) {
        line = word;
        continue;
      }
      let rest = word;
      while (rest.length > 0) {
        let chunk = rest;
        while (chunk.length > 1 && ctx.measureText(chunk).width > maxWidth) {
          chunk = chunk.slice(0, -1);
        }
        lines.push(chunk);
        rest = rest.slice(chunk.length);
      }
    }
    if (line) {
      lines.push(line);
    }
  }
  return lines;
}

function drawWrapped(ctx, text, x, y, maxWidth, lineHeight, maxLines = 99) {
  let cursor = y;
  const lines = wrapLines(ctx, text, maxWidth);
  for (const line of lines.slice(0, maxLines)) {
    if (line) {
      ctx.fillText(line, x, cursor);
    }
    cursor += lineHeight;
  }
  return cursor;
}

/* ---------- Block rendering ---------- */

function drawHeader(ctx, block) {
  ctx.fillStyle = block.bg;
  ctx.fillRect(block.x, block.y, block.w, block.h);
  ctx.strokeStyle = withAlpha(block.fg, 0.12);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(block.x, block.y + block.h - 1);
  ctx.lineTo(block.x + block.w, block.y + block.h - 1);
  ctx.stroke();

  const padding = clamp(block.w * 0.025, 16, 32);
  const siteSize = clamp(block.w * 0.016, 16, 21);
  const linkSize = clamp(block.w * 0.011, 11, 14);
  ctx.fillStyle = block.fg;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  setFont(ctx, siteSize, 700);
  ctx.fillText(block.site || t("mockup.sample.site"), block.x + padding, block.y + block.h / 2);
  ctx.textAlign = "right";
  setFont(ctx, linkSize, 500);
  ctx.fillText(block.links || "", block.x + block.w - padding, block.y + block.h / 2);
}

function drawHero(ctx, block, fullText = false) {
  ctx.fillStyle = block.bg;
  ctx.fillRect(block.x, block.y, block.w, block.h);
  const padding = clamp(block.w * 0.035, 20, 44);
  const titleSize = clamp(block.w * 0.033, 24, 42);
  const subtitleSize = clamp(block.w * 0.015, 14, 18);
  const buttonHeight = block.button ? clamp(block.h * 0.14, 40, 52) : 0;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = block.fg;
  setFont(ctx, titleSize, 700);
  const allTitleLines = wrapLines(ctx, block.title || "", block.w - padding * 2);
  const titleLines = fullText ? allTitleLines : allTitleLines.slice(0, 2);
  const titleLineHeight = titleSize * 1.18;
  titleLines.forEach((line, index) => {
    ctx.fillText(line, block.x + padding, block.y + padding + index * titleLineHeight);
  });
  let cursor = block.y + padding + titleLines.length * titleLineHeight;
  cursor += 10;
  setFont(ctx, subtitleSize, 400);
  const subtitleLineHeight = subtitleSize * 1.45;
  const subtitleRoom = block.y + block.h - padding - buttonHeight - 10 - cursor;
  const subtitleLines = Math.max(1, Math.floor(subtitleRoom / subtitleLineHeight));
  cursor = drawWrapped(
    ctx,
    block.subtitle || "",
    block.x + padding,
    cursor,
    block.w - padding * 2,
    subtitleLineHeight,
    fullText ? 99 : Math.min(3, subtitleLines)
  );
  if (block.button) {
    setFont(ctx, clamp(block.w * 0.012, 13, 16), 600);
    const label = block.button;
    const buttonWidth = Math.min(block.w - padding * 2, ctx.measureText(label).width + 40);
    const buttonY = block.y + block.h - padding - buttonHeight;
    ctx.fillStyle = block.fg;
    roundedRect(ctx, block.x + padding, buttonY, buttonWidth, buttonHeight, 8);
    ctx.fill();
    ctx.fillStyle = block.bg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, block.x + padding + buttonWidth / 2, buttonY + buttonHeight / 2);
  }
}

function drawHeading(ctx, block, fullText = false) {
  ctx.fillStyle = block.bg;
  ctx.fillRect(block.x, block.y, block.w, block.h);
  const padding = clamp(block.w * 0.03, 16, 30);
  ctx.fillStyle = block.fg;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const size = clamp(block.w * 0.045, 22, 32);
  const lineHeight = size * 1.2;
  const maxLines = Math.max(1, Math.floor((block.h - padding * 2) / lineHeight));
  setFont(ctx, size, 700);
  drawWrapped(
    ctx,
    block.text || "",
    block.x + padding,
    block.y + padding,
    block.w - padding * 2,
    lineHeight,
    fullText ? 99 : Math.min(2, maxLines)
  );
}

function drawText(ctx, block, fullText = false) {
  ctx.fillStyle = block.bg;
  ctx.fillRect(block.x, block.y, block.w, block.h);
  const padding = clamp(block.w * 0.03, 16, 30);
  const size = clamp(block.w * 0.022, 14, 18);
  const lineHeight = size * 1.55;
  const maxLines = Math.max(1, Math.floor((block.h - padding * 2) / lineHeight));
  ctx.fillStyle = block.fg;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  setFont(ctx, size, 400);
  drawWrapped(
    ctx,
    block.text || "",
    block.x + padding,
    block.y + padding,
    block.w - padding * 2,
    lineHeight,
    fullText ? 99 : Math.min(6, maxLines)
  );
}

function drawImage(ctx, block, fullText = false) {
  ctx.fillStyle = block.bg;
  ctx.fillRect(block.x, block.y, block.w, block.h);
  const padding = clamp(block.w * 0.04, 18, 34);
  ctx.strokeStyle = withAlpha(block.fg, 0.5);
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  roundedRect(ctx, block.x + 4, block.y + 4, block.w - 8, block.h - 8, 8);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = block.fg;
  setFont(ctx, clamp(block.w * 0.03, 15, 20), 600);
  ctx.fillText(t("mockup.imagePlaceholder"), block.x + block.w / 2, block.y + block.h / 2 - 10);
  if (block.description) {
    setFont(ctx, clamp(block.w * 0.018, 11, 14), 400);
    const allLines = wrapLines(ctx, block.description, block.w - padding * 2);
    const lines = fullText ? allLines : allLines.slice(0, 3);
    lines.forEach((line, index) => {
      ctx.fillText(line, block.x + block.w / 2, block.y + block.h / 2 + 14 + index * 18);
    });
  }
}

function drawGallery(ctx, block, fullText = false) {
  ctx.fillStyle = block.bg;
  ctx.fillRect(block.x, block.y, block.w, block.h);
  const padding = clamp(block.w * 0.03, 16, 30);
  const titleSize = clamp(block.w * 0.025, 16, 24);
  const descriptionSize = clamp(block.w * 0.018, 11, 14);
  ctx.fillStyle = block.fg;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  let cursor = block.y + padding;
  if (block.title) {
    const titleLines = wrapLines(ctx, block.title, block.w - padding * 2);
    const visible = fullText ? titleLines : titleLines.slice(0, 1);
    setFont(ctx, titleSize, 700);
    visible.forEach((line, index) => {
      ctx.fillText(line, block.x + padding, cursor + index * titleSize * 1.3);
    });
    cursor += visible.length * titleSize * 1.3 + 8;
  }
  const descriptionLines = block.description
    ? wrapLines(ctx, block.description, block.w - padding * 2)
    : [];
  const visibleDescription = fullText ? descriptionLines : descriptionLines.slice(0, 1);
  const descriptionLineHeight = descriptionSize * 1.4;
  const descriptionHeight = visibleDescription.length
    ? visibleDescription.length * descriptionLineHeight + 8
    : 0;
  const gap = clamp(block.w * 0.015, 8, 16);
  const cellWidth = (block.w - padding * 2 - gap * 2) / 3;
  const cellHeight = Math.max(30, block.y + block.h - padding - descriptionHeight - cursor);
  for (let index = 0; index < 3; index += 1) {
    const x = block.x + padding + index * (cellWidth + gap);
    ctx.strokeStyle = withAlpha(block.fg, 0.5);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    roundedRect(ctx, x, cursor, cellWidth, cellHeight, 6);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = block.fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    setFont(ctx, clamp(cellWidth * 0.15, 11, 16), 600);
    ctx.fillText(t("mockup.imagePlaceholder"), x + cellWidth / 2, cursor + cellHeight / 2);
  }
  if (visibleDescription.length > 0) {
    ctx.fillStyle = withAlpha(block.fg, 0.8);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    setFont(ctx, descriptionSize, 400);
    const top = block.y + block.h - padding - visibleDescription.length * descriptionLineHeight;
    visibleDescription.forEach((line, index) => {
      ctx.fillText(line, block.x + padding, top + index * descriptionLineHeight);
    });
  }
}

function drawButton(ctx, block) {
  ctx.fillStyle = block.bg;
  roundedRect(ctx, block.x, block.y, block.w, block.h, 8);
  ctx.fill();
  ctx.fillStyle = block.fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  setFont(ctx, clamp(block.w * 0.06, 13, 18), 600);
  ctx.fillText(block.text || "", block.x + block.w / 2, block.y + block.h / 2);
}

function drawCard(ctx, block, fullText = false) {
  ctx.fillStyle = block.bg;
  roundedRect(ctx, block.x, block.y, block.w, block.h, 10);
  ctx.fill();
  ctx.strokeStyle = withAlpha(block.fg, 0.14);
  ctx.lineWidth = 1;
  roundedRect(ctx, block.x + 0.5, block.y + 0.5, block.w - 1, block.h - 1, 10);
  ctx.stroke();
  const padding = clamp(block.w * 0.06, 16, 26);
  const titleSize = clamp(block.w * 0.055, 18, 24);
  const textSize = clamp(block.w * 0.03, 12, 15);
  const titleLineHeight = titleSize * 1.2;
  const textLineHeight = textSize * 1.5;
  ctx.fillStyle = block.fg;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  setFont(ctx, titleSize, 700);
  const allTitleLines = wrapLines(ctx, block.title || "", block.w - padding * 2);
  const titleLines = fullText ? allTitleLines : allTitleLines.slice(0, 2);
  titleLines.forEach((line, index) => {
    ctx.fillText(line, block.x + padding, block.y + padding + index * titleLineHeight);
  });
  let cursor = block.y + padding + titleLines.length * titleLineHeight;
  cursor += 8;
  setFont(ctx, textSize, 400);
  const maxLines = Math.max(1, Math.floor((block.y + block.h - padding - cursor) / textLineHeight));
  drawWrapped(
    ctx,
    block.text || "",
    block.x + padding,
    cursor,
    block.w - padding * 2,
    textLineHeight,
    fullText ? 99 : Math.min(4, maxLines)
  );
}

function drawForm(ctx, block, fullText = false) {
  ctx.fillStyle = block.bg;
  roundedRect(ctx, block.x, block.y, block.w, block.h, 10);
  ctx.fill();
  const padding = clamp(block.w * 0.045, 18, 30);
  ctx.fillStyle = block.fg;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  setFont(ctx, clamp(block.w * 0.045, 20, 26), 700);
  let cursor = drawWrapped(
    ctx,
    block.title || "",
    block.x + padding,
    block.y + padding,
    block.w - padding * 2,
    30,
    fullText ? 99 : 2
  );
  cursor += 14;
  const fieldHeight = 36;
  const labels = [t("mockup.formName"), t("mockup.formEmail"), t("mockup.formMessage")];
  for (const label of labels) {
    ctx.strokeStyle = withAlpha(block.fg, 0.28);
    ctx.lineWidth = 1;
    roundedRect(ctx, block.x + padding, cursor, block.w - padding * 2, fieldHeight, 6);
    ctx.stroke();
    ctx.fillStyle = withAlpha(block.fg, 0.7);
    setFont(ctx, clamp(block.w * 0.02, 12, 14), 400);
    ctx.fillText(label, block.x + padding + 12, cursor + 11);
    cursor += fieldHeight + 10;
  }
  if (block.button) {
    setFont(ctx, clamp(block.w * 0.02, 13, 16), 600);
    const width = Math.min(block.w - padding * 2, ctx.measureText(block.button).width + 40);
    ctx.fillStyle = block.fg;
    roundedRect(ctx, block.x + padding, cursor, width, 44, 7);
    ctx.fill();
    ctx.fillStyle = block.bg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(block.button, block.x + padding + width / 2, cursor + 22);
  }
}

function drawFooter(ctx, block) {
  ctx.fillStyle = block.bg;
  ctx.fillRect(block.x, block.y, block.w, block.h);
  ctx.fillStyle = block.fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  setFont(ctx, clamp(block.w * 0.011, 11, 14), 400);
  ctx.fillText(block.text || "", block.x + block.w / 2, block.y + block.h / 2);
}

function drawBlock(ctx, block, fullText = false) {
  ctx.save();
  if (block.type === "header") drawHeader(ctx, block);
  else if (block.type === "hero") drawHero(ctx, block, fullText);
  else if (block.type === "heading") drawHeading(ctx, block, fullText);
  else if (block.type === "text") drawText(ctx, block, fullText);
  else if (block.type === "image") drawImage(ctx, block, fullText);
  else if (block.type === "gallery") drawGallery(ctx, block, fullText);
  else if (block.type === "button") drawButton(ctx, block);
  else if (block.type === "card") drawCard(ctx, block, fullText);
  else if (block.type === "form") drawForm(ctx, block, fullText);
  else if (block.type === "footer") drawFooter(ctx, block);
  ctx.restore();
}

function drawGrid(ctx, width, height) {
  ctx.save();
  ctx.strokeStyle = "rgba(67, 56, 202, 0.075)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSelection(ctx, block) {
  ctx.save();
  ctx.strokeStyle = "#4338CA";
  ctx.lineWidth = 2;
  ctx.setLineDash([]);
  ctx.strokeRect(block.x - 1, block.y - 1, block.w + 2, block.h + 2);
  const handles = [
    [block.x, block.y],
    [block.x + block.w, block.y],
    [block.x, block.y + block.h],
    [block.x + block.w, block.y + block.h]
  ];
  for (const [x, y] of handles) {
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = "#4338CA";
    ctx.lineWidth = 2;
    ctx.fillRect(x - 5, y - 5, 10, 10);
    ctx.strokeRect(x - 5, y - 5, 10, 10);
  }
  ctx.restore();
}

/**
 * The editor's simulated page. Beyond 1440 px the desktop artboard widens, its
 * content stays centred in the original 1440 px frame, and the header/footer
 * stretch to the full width. The PDF always uses renderMockupPage at 1440 px.
 */
export function mockupPreviewLayout(page, breakpoint, previewWidth) {
  const bp = MOCKUP_BREAKPOINTS[breakpoint] ?? MOCKUP_BREAKPOINTS.desktop;
  const height = mockupPageHeight(page, breakpoint);
  const source = page.layouts?.[breakpoint] ?? [];
  const requested = Number(previewWidth);
  if (breakpoint !== "desktop" || !Number.isFinite(requested) || requested <= bp.width) {
    return { width: bp.width, height, offset: 0, wide: false, blocks: source };
  }
  const width = clamp(Math.round(requested), MIN_PREVIEW_WIDTH, MAX_PREVIEW_WIDTH);
  if (width <= bp.width) {
    return { width: bp.width, height, offset: 0, wide: false, blocks: source };
  }
  const offset = (width - bp.width) / 2;
  return {
    width,
    height,
    offset,
    wide: true,
    blocks: source.map((block) => {
      if (block.type === "header" || block.type === "footer") {
        return { ...block, x: 0, w: width };
      }
      return { ...block, x: block.x + offset };
    })
  };
}

/** One canvas for the editor's muted breakpoint preview or full-screen view. */
export function renderMockupPreview(page, breakpoint, previewWidth, scale = 1) {
  const view = mockupPreviewLayout(page, breakpoint, previewWidth);
  const renderScale = Math.min(
    scale,
    Math.max(1, Math.sqrt(MAX_CANVAS_PIXELS / (view.width * view.height)))
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(view.width * renderScale));
  canvas.height = Math.max(1, Math.round(view.height * renderScale));
  let ctx = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    ctx = null;
  }
  if (!ctx) {
    return canvas;
  }
  ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, view.width, view.height);
  for (const block of view.blocks) {
    drawBlock(ctx, block, breakpoint !== "desktop");
  }
  return canvas;
}

export function renderMockupPage(page, breakpoint, scale = PDF_SCALE) {
  const bp = MOCKUP_BREAKPOINTS[breakpoint] ?? MOCKUP_BREAKPOINTS.desktop;
  const height = mockupPageHeight(page, breakpoint);
  const renderScale = Math.min(
    scale,
    Math.max(1, Math.sqrt(MAX_CANVAS_PIXELS / (bp.width * height)))
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bp.width * renderScale));
  canvas.height = Math.max(1, Math.round(height * renderScale));
  let ctx = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    ctx = null;
  }
  if (!ctx) {
    return canvas;
  }
  ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, bp.width, height);
  for (const block of page.layouts?.[breakpoint] ?? []) {
    drawBlock(ctx, block, breakpoint !== "desktop");
  }
  return canvas;
}

/**
 * The PDF keeps every page at the desktop breakpoint plus the home page in its
 * mobile adaptation. Tablets are intentionally left out of the document.
 */
export function mockupPdfViews(mockup) {
  const model = normalizeMockup(mockup);
  const hasContent = model.pages.some((page) =>
    MOCKUP_BREAKPOINT_IDS.some((breakpoint) => page.layouts[breakpoint].length > 0)
  );
  if (!hasContent) {
    return [];
  }
  const views = model.pages.map((page) => ({
    page,
    breakpoint: "desktop",
    maxWidthRatio: 1
  }));
  const home = model.pages[0];
  if (home) {
    views.push({ page: home, breakpoint: "mobile", maxWidthRatio: 0.45 });
  }
  return views;
}

export function mockupPdfImages(mockup) {
  const images = [];
  for (const view of mockupPdfViews(mockup)) {
    const canvas = renderMockupPage(view.page, view.breakpoint, PDF_SCALE);
    images.push({
      dataUrl: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
      caption: t("mockup.pdfCaption", {
        page: view.page.name,
        view: t(`mockup.breakpoint.${view.breakpoint}`)
      }),
      maxWidthRatio: view.maxWidthRatio
    });
  }
  return images;
}

export function mockupSummaryRows(mockup) {
  if (!hasMockupContent(mockup)) {
    return [];
  }
  const model = normalizeMockup(mockup);
  const rows = [
    {
      label: t("mockup.pagesSummary"),
      value: model.pages.map((page) => page.name).join(", ")
    }
  ];
  for (const page of model.pages) {
    const seen = new Set();
    for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
      for (const block of page.layouts[breakpoint]) {
        if (block.type !== "image" && block.type !== "gallery") {
          continue;
        }
        const description = String(block.description ?? "").trim();
        if (description && !seen.has(description)) {
          seen.add(description);
          rows.push({
            label: `${page.name} — ${t(`mockup.blocks.${block.type}`)}`,
            value: description
          });
        }
      }
    }
  }
  return rows;
}

/* ---------- Editor ---------- */

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) {
      continue;
    }
    if (key === "class") {
      node.className = String(value);
    } else if (key === "text") {
      node.textContent = String(value);
    } else if (key === "value") {
      node.value = String(value);
    } else if (key === "dataset") {
      Object.assign(node.dataset, value);
    } else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else {
      node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of children) {
    if (child) {
      node.append(child);
    }
  }
  return node;
}

function isValidHex(value) {
  return /^#[0-9a-f]{6}$/i.test(String(value ?? ""));
}

function drawSwatch(canvas, color) {
  let ctx = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    ctx = null;
  }
  if (!ctx) {
    return;
  }
  ctx.fillStyle = isValidHex(color) ? color : "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "rgba(22, 24, 31, 0.25)";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, canvas.width - 1, canvas.height - 1);
}

/**
 * The mockup editor.
 * @param {{ value: object, onChange: (value: object) => void }} input
 * @returns {HTMLElement}
 */
export function createMockupEditor({ value, onChange }) {
  let model = normalizeMockup(value);
  let selectedId = null;
  let drag = null;
  let pan = null;
  let widthDrag = null;
  let colorTarget = null;
  let wheelDragging = false;
  let fieldCounter = 0;
  let wheelState = { h: 220, s: 0.65, v: 0.85 };
  let wheelBase = null;
  let currentZoom = 1;
  let currentRenderScale = 1;
  let frameRequest = 0;
  let framePending = false;
  let frameType = "raf";
  let dragCache = null;

  const root = el("div", { class: "mockup-editor" });

  const currentPage = () =>
    model.pages.find((page) => page.id === model.activePageId) ?? model.pages[0];

  const currentBlocks = () => currentPage().layouts[model.activeBreakpoint] ?? [];

  const selectedBlock = () => currentBlocks().find((block) => block.id === selectedId) ?? null;

  /** The simulated page, with its optional wide desktop transform. */
  const previewView = () => mockupPreviewLayout(currentPage(), model.activeBreakpoint, model.previewWidth);

  const selectedViewBlock = () => previewView().blocks.find((block) => block.id === selectedId) ?? null;

  const blockLabel = (block) => t(`mockup.blocks.${block.type}`);

  function uniqueId(prefix) {
    fieldCounter += 1;
    return `mockup-${prefix}-${fieldCounter}`;
  }

  function commit() {
    const page = currentPage();
    if (page) {
      syncMockupContent(page, model.activeBreakpoint);
      autoLayoutMockupPage(page, "tablet");
      autoLayoutMockupPage(page, "mobile");
    }
    onChange(structuredClone(model));
  }

  function hasAnyBlocks() {
    return model.pages.some((page) =>
      MOCKUP_BREAKPOINT_IDS.some((breakpoint) => page.layouts[breakpoint].length > 0)
    );
  }

  function clampBlock(block) {
    const bp = MOCKUP_BREAKPOINTS[model.activeBreakpoint];
    block.w = clamp(snap(block.w), MIN_WIDTH, bp.width);
    block.h = clamp(snap(block.h), MIN_HEIGHT, MAX_PAGE_HEIGHT);
    block.x = clamp(snap(block.x), 0, bp.width - block.w);
    block.y = clamp(snap(block.y), 0, MAX_PAGE_HEIGHT - block.h);
  }

  /**
   * Clamps a view block. In the wide desktop preview the editable content frame
   * stays the original 1440 px, centred; header and footer are view-only there.
   */
  function clampPreviewBlock(block) {
    const view = previewView();
    if (!view.wide) {
      clampBlock(block);
      return;
    }
    if (block.type === "header" || block.type === "footer") {
      block.x = 0;
      block.w = view.width;
      block.h = clamp(snap(block.h), MIN_HEIGHT, MAX_PAGE_HEIGHT);
      block.y = clamp(snap(block.y), 0, MAX_PAGE_HEIGHT - block.h);
      return;
    }
    const baseWidth = MOCKUP_BREAKPOINTS.desktop.width;
    block.w = clamp(snap(block.w), MIN_WIDTH, baseWidth);
    block.h = clamp(snap(block.h), MIN_HEIGHT, MAX_PAGE_HEIGHT);
    block.x = clamp(snap(block.x), view.offset, view.offset + baseWidth - block.w);
    block.y = clamp(snap(block.y), 0, MAX_PAGE_HEIGHT - block.h);
  }

  /* ---------- Static toolbar ---------- */

  const templateLabels = {
    blank: "mockup.template.blank",
    "one-page": "mockup.template.onePage",
    showcase: "mockup.template.showcase",
    shop: "mockup.template.shop"
  };

  const templateSelect = el("select", { class: "mockup-select", id: uniqueId("template") });
  for (const templateId of TEMPLATE_IDS) {
    templateSelect.append(el("option", { value: templateId, text: t(templateLabels[templateId]) }));
  }
  templateSelect.value = model.template;
  templateSelect.addEventListener("change", () => {
    if (hasAnyBlocks() && !window.confirm(t("mockup.templateConfirm"))) {
      templateSelect.value = model.template;
      return;
    }
    model = createTemplateMockup(templateSelect.value);
    selectedId = null;
    commit();
    renderAll();
  });

  const templateLabel = el("label", { class: "mockup-field mockup-field--inline" }, [
    el("span", { text: t("mockup.templates") }),
    templateSelect
  ]);

  const breakpointGroup = el("div", {
    class: "mockup-breakpoints",
    role: "group",
    "aria-label": t("mockup.breakpointLabel")
  });

  const addPageButton = el("button", {
    class: "button button--ghost button--small",
    type: "button",
    text: t("mockup.addPage")
  });
  addPageButton.addEventListener("click", addPage);

  const widthValue = el("span", {
    class: "mockup-width-value",
    text: t("mockup.widthValue", { width: model.previewWidth })
  });

  const zoomSelect = el("select", {
    class: "mockup-select",
    id: uniqueId("zoom"),
    "aria-label": t("mockup.zoomLabel")
  });
  for (const [value, labelKey] of [
    ["fit", "mockup.zoom.fit"],
    ["0.5", "mockup.zoom.50"],
    ["0.75", "mockup.zoom.75"],
    ["1", "mockup.zoom.100"]
  ]) {
    zoomSelect.append(el("option", { value, text: t(labelKey) }));
  }
  zoomSelect.value = String(model.zoom);
  zoomSelect.addEventListener("change", () => {
    model.zoom = zoomSelect.value === "fit" ? "fit" : Number(zoomSelect.value);
    commit();
    renderCanvas();
  });

  const zoomLabel = el("label", { class: "mockup-field mockup-field--inline" }, [
    el("span", { text: t("mockup.zoomLabel") }),
    zoomSelect
  ]);

  const reflowButton = el("button", {
    class: "button button--ghost button--small mockup-reflow",
    type: "button",
    text: t("mockup.reflow")
  });
  reflowButton.addEventListener("click", () => {
    if (model.activeBreakpoint === "desktop") {
      return;
    }
    const page = currentPage();
    for (const block of page.layouts[model.activeBreakpoint]) {
      delete block.manual;
    }
    commit();
    renderAll();
  });

  const fullscreenButton = el("button", {
    class: "button button--ghost button--small",
    type: "button",
    text: t("mockup.fullscreen")
  });
  fullscreenButton.addEventListener("click", openFullscreen);

  const inspectorToggle = el("button", {
    class: "button button--ghost button--small mockup-inspector-toggle",
    type: "button",
    text: t("mockup.settings"),
    "aria-expanded": "false"
  });
  inspectorToggle.addEventListener("click", () =>
    setInspectorOpen(!root.classList.contains("mockup-editor--inspector-open"))
  );

  const toolbar = el("div", { class: "mockup-toolbar" }, [
    templateLabel,
    breakpointGroup,
    widthValue,
    zoomLabel,
    reflowButton,
    addPageButton,
    fullscreenButton,
    inspectorToggle
  ]);

  const tabs = el("div", { class: "mockup-tabs", role: "group", "aria-label": t("mockup.pages") });

  const palette = el("div", {
    class: "mockup-palette",
    role: "group",
    "aria-label": t("mockup.addBlock")
  });
  for (const type of MOCKUP_BLOCK_TYPES) {
    const button = el("button", {
      class: "mockup-palette__button",
      type: "button",
      text: t(`mockup.blocks.${type}`)
    });
    button.addEventListener("click", () => addBlock(type));
    palette.append(button);
  }

  const canvasHintId = uniqueId("canvas-hint");
  const keyboardHintId = uniqueId("keyboard-hint");
  const canvas = el("canvas", {
    class: "mockup-canvas",
    tabindex: "0",
    role: "application",
    "aria-label": t("mockup.canvasLabel"),
    "aria-describedby": `${canvasHintId} ${keyboardHintId}`
  });
  const canvasFallback = el("p", {
    class: "notice mockup-canvas-fallback",
    hidden: true,
    text: t("mockup.canvasUnavailable")
  });
  const canvasWrap = el("div", { class: "mockup-canvas-wrap" }, [
    canvas,
    canvasFallback
  ]);
  const widthHandle = el("div", {
    class: "mockup-width-handle",
    role: "separator",
    "aria-orientation": "vertical",
    tabindex: "0",
    "aria-label": t("mockup.widthHandle"),
    "aria-valuemin": String(MIN_PREVIEW_WIDTH),
    "aria-valuemax": String(MAX_PREVIEW_WIDTH),
    "aria-valuenow": String(model.previewWidth)
  });
  const canvasStage = el("div", { class: "mockup-canvas-stage" }, [canvasWrap, widthHandle]);
  const canvasScroll = el("div", { class: "mockup-canvas-scroll" }, [canvasStage]);
  const canvasHint = el("p", {
    class: "mockup-hint",
    id: canvasHintId,
    text: t("mockup.canvasHint")
  });
  const keyboardHint = el("p", {
    class: "mockup-hint",
    id: keyboardHintId,
    text: t("mockup.keyboardHint")
  });

  const canvasColumn = el("div", { class: "mockup-canvas-column" }, [
    palette,
    canvasScroll,
    canvasHint,
    keyboardHint
  ]);

  const inspector = el("div", { class: "mockup-inspector" });
  const body = el("div", { class: "mockup-body" }, [canvasColumn, inspector]);

  /* ---------- Colour dialog ---------- */

  const colorTitleId = uniqueId("color-title");
  const colorTitle = el("h2", { class: "mockup-color__title", id: colorTitleId, text: t("mockup.colorTitle") });
  const colorHintId = uniqueId("color-hint");
  const colorHint = el("p", {
    class: "mockup-hint",
    id: colorHintId,
    text: t("mockup.colorHelp")
  });
  const wheel = el("canvas", {
    class: "mockup-wheel",
    width: "200",
    height: "200",
    tabindex: "0",
    role: "img",
    "aria-label": t("mockup.colorWheel"),
    "aria-describedby": colorHintId
  });
  const brightnessId = uniqueId("brightness");
  const brightness = el("input", {
    class: "field__control",
    id: brightnessId,
    type: "range",
    min: "0",
    max: "100",
    step: "1",
    value: "85"
  });
  const brightnessLabel = el("label", { for: brightnessId, text: t("mockup.brightness") });
  const hexId = uniqueId("hex");
  const hexInput = el("input", {
    class: "field__control",
    id: hexId,
    type: "text",
    maxlength: "7",
    value: "#FFFFFF"
  });
  const hexLabel = el("label", { for: hexId, text: t("mockup.hex") });
  const preview = el("canvas", {
    class: "mockup-color__preview",
    width: "48",
    height: "48",
    "aria-hidden": "true"
  });
  const applyButton = el("button", {
    class: "button button--primary",
    type: "button",
    text: t("mockup.apply")
  });
  const cancelButton = el("button", {
    class: "button button--ghost",
    type: "button",
    text: t("mockup.cancel")
  });
  const dialog = el(
    "dialog",
    {
      class: "mockup-color-dialog",
      "aria-labelledby": colorTitleId
    },
    [
      el("div", { class: "mockup-color" }, [
        colorTitle,
        colorHint,
        el("div", { class: "mockup-color__wheel" }, [wheel]),
        el("div", { class: "mockup-color__controls" }, [
          el("div", { class: "mockup-field" }, [brightnessLabel, brightness]),
          el("div", { class: "mockup-field" }, [
            hexLabel,
            el("div", { class: "mockup-color__hex" }, [hexInput, preview])
          ])
        ]),
        el("div", { class: "mockup-color__actions" }, [cancelButton, applyButton])
      ])
    ]
  );

  /* ---------- Full-screen preview ---------- */

  const fullscreenTitleId = uniqueId("fullscreen-title");
  const fullscreenTitle = el("h2", {
    class: "mockup-fullscreen__title",
    id: fullscreenTitleId,
    text: t("mockup.fullscreenTitle")
  });
  const fullscreenPages = el("div", {
    class: "mockup-fullscreen__pages",
    role: "group",
    "aria-label": t("mockup.pages")
  });
  const fullscreenBreakpoints = el("div", {
    class: "mockup-fullscreen__breakpoints",
    role: "group",
    "aria-label": t("mockup.breakpointLabel")
  });
  const fullscreenCanvasArea = el("div", { class: "mockup-fullscreen__canvas-area" });
  const fullscreenClose = el("button", {
    class: "button button--ghost",
    type: "button",
    text: t("mockup.close")
  });
  const fullscreenDialog = el(
    "dialog",
    {
      class: "mockup-fullscreen",
      "aria-labelledby": fullscreenTitleId
    },
    [
      el("div", { class: "mockup-fullscreen__header" }, [
        el("div", { class: "mockup-fullscreen__title-row" }, [
          fullscreenTitle,
          el("span", {
            class: "mockup-fullscreen__meta",
            text: t("mockup.fullscreenRealSize")
          })
        ]),
        el("div", { class: "mockup-fullscreen__controls" }, [
          fullscreenPages,
          fullscreenBreakpoints,
          fullscreenClose
        ])
      ]),
      fullscreenCanvasArea
    ]
  );
  fullscreenClose.addEventListener("click", () => fullscreenDialog.close());

  /* ---------- Page and block actions ---------- */

  function addPage() {
    const id = newId("page");
    model.pages.push({
      id,
      name: pageName(model.pages.length + 1),
      layouts: emptyLayouts()
    });
    model.activePageId = id;
    selectedId = null;
    commit();
    renderAll();
  }

  function deletePage() {
    if (model.pages.length <= 1) {
      return;
    }
    if (!window.confirm(t("mockup.deletePageConfirm"))) {
      return;
    }
    const index = model.pages.findIndex((page) => page.id === model.activePageId);
    if (index >= 0) {
      model.pages.splice(index, 1);
    }
    model.activePageId = model.pages[0].id;
    selectedId = null;
    commit();
    renderAll();
  }

  function resetMockup() {
    if (!window.confirm(t("mockup.resetConfirm"))) {
      return;
    }
    model = emptyMockup();
    selectedId = null;
    commit();
    renderAll();
    setInspectorOpen(false);
    canvas.focus({ preventScroll: true });
  }

  function addBlock(type) {
    const block = addMockupBlock(currentPage(), type, model.activeBreakpoint);
    selectedId = block.id;
    openInspectorOnNarrow();
    commit();
    renderAll();
  }

  function setPreviewWidth(value) {
    const next = clamp(Math.round(value), MIN_PREVIEW_WIDTH, MAX_PREVIEW_WIDTH);
    if (next === model.previewWidth) {
      return;
    }
    model.previewWidth = next;
    const nextBreakpoint = mockupBreakpointForWidth(next);
    const changedBreakpoint = nextBreakpoint !== model.activeBreakpoint;
    if (changedBreakpoint) {
      model.activeBreakpoint = nextBreakpoint;
      selectedId = null;
    }
    widthHandle.setAttribute("aria-valuenow", String(next));
    widthValue.textContent = t("mockup.widthValue", { width: next });
    renderBreakpoints();
    renderCanvas();
    if (changedBreakpoint) {
      renderInspector();
    }
  }

  function renderFullscreen() {
    fullscreenPages.replaceChildren();
    fullscreenBreakpoints.replaceChildren();
    for (const page of model.pages) {
      const button = el("button", {
        class: "mockup-fullscreen__button",
        type: "button",
        "aria-pressed": page.id === model.activePageId ? "true" : "false",
        text: page.name || t("mockup.page")
      });
      button.addEventListener("click", () => {
        model.activePageId = page.id;
        selectedId = null;
        commit();
        renderFullscreen();
        renderAll();
      });
      fullscreenPages.append(button);
    }
    for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
      const button = el("button", {
        class: "mockup-fullscreen__button",
        type: "button",
        "aria-pressed": breakpoint === model.activeBreakpoint ? "true" : "false",
        text: t(MOCKUP_BREAKPOINTS[breakpoint].labelKey)
      });
      button.addEventListener("click", () => {
        model.activeBreakpoint = breakpoint;
        model.previewWidth = MOCKUP_BREAKPOINTS[breakpoint].width;
        selectedId = null;
        commit();
        renderFullscreen();
        renderAll();
      });
      fullscreenBreakpoints.append(button);
    }
    fullscreenCanvasArea.replaceChildren();
    const page = currentPage();
    const canvas = renderMockupPreview(page, model.activeBreakpoint, model.previewWidth, 1);
    canvas.className = "mockup-fullscreen__canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      t("mockup.pdfCaption", {
        page: page.name || t("mockup.page"),
        view: t(MOCKUP_BREAKPOINTS[model.activeBreakpoint].labelKey)
      })
    );
    fullscreenCanvasArea.append(canvas);
  }

  function openFullscreen() {
    renderFullscreen();
    if (!fullscreenDialog.open) {
      fullscreenDialog.showModal();
    }
  }

  function setInspectorOpen(open) {
    root.classList.toggle("mockup-editor--inspector-open", Boolean(open));
    inspectorToggle.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function openInspectorOnNarrow() {
    if (window.matchMedia?.("(max-width: 63.99rem)")?.matches) {
      setInspectorOpen(true);
    }
  }

  /* ---------- Tabs, breakpoints, canvas ---------- */

  function renderTabs() {
    tabs.replaceChildren();
    for (const page of model.pages) {
      const button = el("button", {
        class: "mockup-tab",
        type: "button",
        "aria-pressed": page.id === model.activePageId ? "true" : "false",
        text: page.name || t("mockup.page")
      });
      button.addEventListener("click", () => {
        model.activePageId = page.id;
        selectedId = null;
        commit();
        renderAll();
      });
      tabs.append(button);
    }
  }

  function renderBreakpoints() {
    breakpointGroup.replaceChildren();
    for (const breakpoint of MOCKUP_BREAKPOINT_IDS) {
      const button = el("button", {
        class: "mockup-breakpoint",
        type: "button",
        "aria-pressed": breakpoint === model.activeBreakpoint ? "true" : "false",
        text: t(MOCKUP_BREAKPOINTS[breakpoint].labelKey)
      });
      button.addEventListener("click", () => {
        model.activeBreakpoint = breakpoint;
        model.previewWidth = MOCKUP_BREAKPOINTS[breakpoint].width;
        selectedId = null;
        commit();
        renderAll();
      });
      breakpointGroup.append(button);
    }
    reflowButton.disabled = model.activeBreakpoint === "desktop";
  }

  function paintPageBackground(ctx, width, height) {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
    drawGrid(ctx, width, height);
  }

  function prepareDragCache(block) {
    const view = previewView();
    const blocks = view.blocks;
    const index = blocks.findIndex((item) => item.id === block.id);
    if (index < 0 || canvas.width <= 0 || canvas.height <= 0) {
      dragCache = null;
      return;
    }
    const pageHeightValue = view.height;
    const lower = document.createElement("canvas");
    lower.width = canvas.width;
    lower.height = canvas.height;
    const lowerCtx = lower.getContext("2d");
    const upper = document.createElement("canvas");
    upper.width = canvas.width;
    upper.height = canvas.height;
    const upperCtx = upper.getContext("2d");
    if (!lowerCtx || !upperCtx) {
      dragCache = null;
      return;
    }

    lowerCtx.setTransform(currentRenderScale, 0, 0, currentRenderScale, 0, 0);
    paintPageBackground(lowerCtx, view.width, pageHeightValue);
    for (let item = 0; item < index; item += 1) {
      drawBlock(lowerCtx, blocks[item], model.activeBreakpoint !== "desktop");
    }

    upperCtx.setTransform(currentRenderScale, 0, 0, currentRenderScale, 0, 0);
    for (let item = index + 1; item < blocks.length; item += 1) {
      drawBlock(upperCtx, blocks[item], model.activeBreakpoint !== "desktop");
    }

    dragCache = {
      blockId: block.id,
      pageHeight: pageHeightValue,
      scale: currentRenderScale,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      lower,
      upper
    };
  }

  function paintDragFrame() {
    if (!drag) {
      return;
    }
    const pageHeightValue = previewView().height;
    const cache = dragCache;
    if (
      !cache ||
      cache.blockId !== drag.block.id ||
      cache.pageHeight !== pageHeightValue ||
      cache.scale !== currentRenderScale ||
      cache.canvasWidth !== canvas.width ||
      cache.canvasHeight !== canvas.height
    ) {
      renderCanvas();
      prepareDragCache(drag.block);
      return;
    }

    let ctx = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) {
      return;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cache.lower, 0, 0);
    ctx.setTransform(cache.scale, 0, 0, cache.scale, 0, 0);
    drawBlock(ctx, drag.block, model.activeBreakpoint !== "desktop");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cache.upper, 0, 0);
    ctx.setTransform(cache.scale, 0, 0, cache.scale, 0, 0);
    drawSelection(ctx, drag.block);
  }

  function scheduleCanvasFrame() {
    if (framePending) {
      return;
    }
    framePending = true;
    if (typeof window.requestAnimationFrame === "function") {
      frameType = "raf";
      frameRequest = window.requestAnimationFrame(() => {
        framePending = false;
        frameRequest = 0;
        paintDragFrame();
      });
    } else {
      frameType = "timeout";
      frameRequest = window.setTimeout(() => {
        framePending = false;
        frameRequest = 0;
        paintDragFrame();
      }, 0);
    }
  }

  function cancelCanvasFrame() {
    if (!framePending) {
      return;
    }
    if (frameType === "raf" && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(frameRequest);
    } else {
      window.clearTimeout(frameRequest);
    }
    framePending = false;
    frameRequest = 0;
  }

  function renderCanvas() {
    dragCache = null;
    const view = previewView();
    const pageHeightValue = view.height;
    const scrollStyle = window.getComputedStyle?.(canvasScroll);
    const horizontalPadding = scrollStyle
      ? (Number.parseFloat(scrollStyle.paddingLeft) || 0) +
        (Number.parseFloat(scrollStyle.paddingRight) || 0)
      : 0;
    const availableWidth = Math.max(
      0,
      canvasScroll.clientWidth - horizontalPadding - WIDTH_HANDLE_WIDTH
    );
    const zoomValue =
      model.zoom === "fit"
        ? availableWidth > 0
          ? Math.min(1, availableWidth / model.previewWidth)
          : 1
        : clamp(Number(model.zoom) || 1, 0.25, 2);
    currentZoom = zoomValue;
    const displayWidth = Math.max(200, Math.round(model.previewWidth * zoomValue));
    canvasWrap.style.width = `${displayWidth}px`;
    widthHandle.setAttribute("aria-valuenow", String(model.previewWidth));
    widthValue.textContent = t("mockup.widthValue", { width: model.previewWidth });
    const devicePixelRatio = Number(window.devicePixelRatio) || 1;
    // A drag keeps three canvases alive: the visible one and its two static
    // caches. Reserve a third of the memory budget for each.
    const renderScale = Math.min(
      2,
      (displayWidth * devicePixelRatio) / view.width,
      Math.sqrt(MAX_CANVAS_PIXELS / 3 / (view.width * pageHeightValue))
    );
    currentRenderScale = renderScale;
    const canvasWidth = Math.max(1, Math.round(view.width * renderScale));
    const canvasHeight = Math.max(1, Math.round(pageHeightValue * renderScale));
    if (canvas.width !== canvasWidth) {
      canvas.width = canvasWidth;
    }
    if (canvas.height !== canvasHeight) {
      canvas.height = canvasHeight;
    }
    let ctx = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) {
      canvas.hidden = true;
      canvasFallback.hidden = false;
      return;
    }
    canvas.hidden = false;
    canvasFallback.hidden = true;
    ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
    ctx.clearRect(0, 0, view.width, pageHeightValue);
    paintPageBackground(ctx, view.width, pageHeightValue);
    for (const block of view.blocks) {
      drawBlock(ctx, block, model.activeBreakpoint !== "desktop");
    }
    const selected = selectedViewBlock();
    if (selected) {
      drawSelection(ctx, selected);
    }
  }

  /* ---------- Inspector ---------- */

  function addTextField(parent, block, property, labelKey, { multiline = false } = {}) {
    const id = uniqueId(property);
    const control = multiline
      ? el("textarea", { class: "field__control", id, rows: "3" })
      : el("input", { class: "field__control", id, type: "text" });
    control.value = block[property] ?? "";
    control.addEventListener("input", () => {
      block[property] = control.value;
      commit();
      renderCanvas();
      updatePositionInputs();
    });
    parent.append(
      el("div", { class: "mockup-field" }, [
        el("label", { for: id, text: t(labelKey) }),
        control
      ])
    );
  }

  function colorButton(property, labelKey, color) {
    const swatch = el("canvas", {
      class: "mockup-swatch",
      width: "28",
      height: "28",
      "aria-hidden": "true"
    });
    drawSwatch(swatch, color);
    const button = el(
      "button",
      {
        class: "mockup-color-button",
        type: "button",
        "aria-label": `${t(labelKey)} ${color}`
      },
      [swatch, el("span", { text: `${t(labelKey)} · ${color}` })]
    );
    button.addEventListener("click", () => openColor(property));
    return button;
  }

  function updatePositionInputs() {
    const block = selectedBlock();
    if (!block) {
      return;
    }
    for (const input of inspector.querySelectorAll("[data-mockup-position]")) {
      const property = input.dataset.mockupPosition;
      if (input.value !== String(block[property])) {
        input.value = String(block[property]);
      }
    }
  }

  function renderInspector() {
    inspector.replaceChildren();
    const closeInspector = el("button", {
      class: "button button--ghost button--small",
      type: "button",
      text: t("mockup.close")
    });
    closeInspector.addEventListener("click", () => setInspectorOpen(false));
    inspector.append(
      el("div", { class: "mockup-inspector__head" }, [
        el("h3", { class: "mockup-section__title", text: t("mockup.inspectorTitle") }),
        closeInspector
      ])
    );
    const page = currentPage();

    const pageNameId = uniqueId("page-name");
    const pageNameInput = el("input", {
      class: "field__control",
      id: pageNameId,
      type: "text",
      maxlength: "60",
      value: page.name
    });
    pageNameInput.addEventListener("input", () => {
      page.name = pageNameInput.value;
      commit();
      renderTabs();
    });

    const deletePageButton = el("button", {
      class: "button button--ghost button--small",
      type: "button",
      text: t("mockup.deletePage"),
      disabled: model.pages.length <= 1
    });
    deletePageButton.addEventListener("click", deletePage);
    const resetButton = el("button", {
      class: "button button--danger button--small",
      type: "button",
      text: t("mockup.resetAll")
    });
    resetButton.addEventListener("click", resetMockup);

    inspector.append(
      el("div", { class: "mockup-section" }, [
        el("h3", { class: "mockup-section__title", text: t("mockup.page") }),
        el("div", { class: "mockup-field" }, [
          el("label", { for: pageNameId, text: t("mockup.pageName") }),
          pageNameInput
        ]),
        el("div", { class: "mockup-actions" }, [deletePageButton, resetButton])
      ])
    );

    const blocks = currentBlocks();
    const blockList = el("div", { class: "mockup-block-list" });
    if (blocks.length === 0) {
      blockList.append(el("p", { class: "mockup-empty", text: t("mockup.empty") }));
    } else {
      blocks.forEach((block, index) => {
        const button = el("button", {
          class: "mockup-block-button",
          type: "button",
          "aria-pressed": block.id === selectedId ? "true" : "false",
          dataset: { blockId: block.id },
          text: `${index + 1}. ${blockLabel(block)}`
        });
        button.addEventListener("click", () => {
          selectedId = block.id;
          renderCanvas();
          renderInspector();
          inspector.querySelector(`[data-block-id="${block.id}"]`)?.focus();
        });
        blockList.append(button);
      });
    }
    inspector.append(
      el("div", { class: "mockup-section" }, [
        el("h3", { class: "mockup-section__title", text: t("mockup.blockList") }),
        blockList
      ])
    );

    const block = selectedBlock();
    if (!block) {
      inspector.append(el("p", { class: "mockup-hint", text: t("mockup.noSelection") }));
      return;
    }

    const fieldset = el("fieldset", { class: "mockup-section mockup-inspector__block" }, [
      el("legend", { class: "mockup-section__title", text: blockLabel(block) })
    ]);

    if (block.type === "header") {
      addTextField(fieldset, block, "site", "mockup.siteName");
      addTextField(fieldset, block, "links", "mockup.links");
    } else if (block.type === "hero") {
      addTextField(fieldset, block, "title", "mockup.heroTitle");
      addTextField(fieldset, block, "subtitle", "mockup.heroSubtitle", { multiline: true });
      addTextField(fieldset, block, "button", "mockup.buttonText");
    } else if (block.type === "heading") {
      addTextField(fieldset, block, "text", "mockup.headingText");
    } else if (block.type === "text") {
      addTextField(fieldset, block, "text", "mockup.bodyText", { multiline: true });
    } else if (block.type === "image") {
      addTextField(fieldset, block, "description", "mockup.imageDescription", { multiline: true });
    } else if (block.type === "gallery") {
      addTextField(fieldset, block, "title", "mockup.galleryTitle");
      addTextField(fieldset, block, "description", "mockup.galleryDescription", { multiline: true });
    } else if (block.type === "button") {
      addTextField(fieldset, block, "text", "mockup.buttonText");
    } else if (block.type === "card") {
      addTextField(fieldset, block, "title", "mockup.cardTitle");
      addTextField(fieldset, block, "text", "mockup.bodyText", { multiline: true });
    } else if (block.type === "form") {
      addTextField(fieldset, block, "title", "mockup.formTitle");
      addTextField(fieldset, block, "button", "mockup.buttonText");
    } else if (block.type === "footer") {
      addTextField(fieldset, block, "text", "mockup.footerText");
    }

    fieldset.append(el("h4", { class: "mockup-subtitle", text: t("mockup.colors") }));
    fieldset.append(
      el("div", { class: "mockup-color-row" }, [
        colorButton("bg", "mockup.background", block.bg),
        colorButton("fg", "mockup.textColor", block.fg)
      ])
    );

    fieldset.append(el("h4", { class: "mockup-subtitle", text: t("mockup.position") }));
    const positionGrid = el("div", { class: "mockup-position-grid" });
    const bp = MOCKUP_BREAKPOINTS[model.activeBreakpoint];
    const fields = [
      ["x", "mockup.x", 0, bp.width],
      ["y", "mockup.y", 0, MAX_PAGE_HEIGHT],
      ["w", "mockup.width", MIN_WIDTH, bp.width],
      ["h", "mockup.height", MIN_HEIGHT, MAX_PAGE_HEIGHT]
    ];
    for (const [property, labelKey, minimum, maximum] of fields) {
      const id = uniqueId(property);
      const input = el("input", {
        class: "field__control",
        id,
        type: "number",
        min: String(minimum),
        max: String(maximum),
        step: String(GRID),
        dataset: { mockupPosition: property },
        value: String(block[property])
      });
      input.addEventListener("input", () => {
        const numeric = Number(input.value);
        if (!Number.isFinite(numeric)) {
          return;
        }
        block[property] = numeric;
        if (model.activeBreakpoint !== "desktop") {
          block.manual = true;
        }
        clampBlock(block);
        if (Number(input.value) !== block[property]) {
          input.value = String(block[property]);
        }
        commit();
        renderCanvas();
        updatePositionInputs();
      });
      positionGrid.append(
        el("div", { class: "mockup-field" }, [
          el("label", { for: id, text: t(labelKey) }),
          input
        ])
      );
    }
    fieldset.append(positionGrid);

    const deleteBlockButton = el("button", {
      class: "button button--danger button--small",
      type: "button",
      text: t("mockup.deleteBlock")
    });
    deleteBlockButton.addEventListener("click", () => {
      deleteMockupBlock(currentPage(), block.id);
      selectedId = null;
      commit();
      renderAll();
    });
    fieldset.append(el("div", { class: "mockup-actions" }, [deleteBlockButton]));
    inspector.append(fieldset);
  }

  /* ---------- Colour wheel ---------- */

  function createWheelBase() {
    const base = document.createElement("canvas");
    base.width = 200;
    base.height = 200;
    const ctx = base.getContext("2d");
    if (!ctx) {
      return base;
    }
    const image = ctx.createImageData(200, 200);
    for (let y = 0; y < 200; y += 1) {
      for (let x = 0; x < 200; x += 1) {
        const dx = x - 100;
        const dy = y - 100;
        const radius = Math.hypot(dx, dy);
        if (radius > 100) {
          continue;
        }
        const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
        const saturation = radius / 100;
        const { r, g, b } = hsvToRgb(hue, saturation, 1);
        const offset = (y * 200 + x) * 4;
        image.data[offset] = r;
        image.data[offset + 1] = g;
        image.data[offset + 2] = b;
        image.data[offset + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return base;
  }

  function drawWheel() {
    let ctx = null;
    try {
      ctx = wheel.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) {
      return;
    }
    wheelBase ??= createWheelBase();
    ctx.clearRect(0, 0, 200, 200);
    ctx.drawImage(wheelBase, 0, 0);
    const angle = (wheelState.h * Math.PI) / 180;
    const radius = wheelState.s * 100;
    const x = 100 + Math.cos(angle) * radius;
    const y = 100 + Math.sin(angle) * radius;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = hsvToHex(wheelState.h, wheelState.s, wheelState.v);
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(22, 24, 31, 0.5)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawColorPreview() {
    let ctx = null;
    try {
      ctx = preview.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) {
      return;
    }
    ctx.fillStyle = hsvToHex(wheelState.h, wheelState.s, wheelState.v);
    ctx.fillRect(0, 0, preview.width, preview.height);
    ctx.strokeStyle = "rgba(22, 24, 31, 0.25)";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, preview.width - 1, preview.height - 1);
  }

  function updateWheelColor() {
    hexInput.value = hsvToHex(wheelState.h, wheelState.s, wheelState.v);
    drawWheel();
    drawColorPreview();
  }

  function openColor(property) {
    const block = selectedBlock();
    if (!block) {
      return;
    }
    colorTarget = { block, property };
    const color = block[property] || (property === "bg" ? "#FFFFFF" : "#16181F");
    wheelState = hexToHsv(color);
    colorTitle.textContent = `${t("mockup.colorTitle")} — ${
      t(property === "bg" ? "mockup.background" : "mockup.textColor")
    }`;
    brightness.value = String(Math.round(wheelState.v * 100));
    hexInput.value = isValidHex(color) ? color : hsvToHex(wheelState.h, wheelState.s, wheelState.v);
    drawWheel();
    drawColorPreview();
    dialog.showModal();
  }

  function wheelPoint(event) {
    const rect = wheel.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 200,
      y: ((event.clientY - rect.top) / rect.height) * 200
    };
  }

  function setWheelPoint(point) {
    const dx = point.x - 100;
    const dy = point.y - 100;
    const radius = Math.hypot(dx, dy);
    if (radius > 100) {
      return;
    }
    wheelState.h = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    wheelState.s = clamp(radius / 100, 0, 1);
    updateWheelColor();
  }

  wheel.addEventListener("pointerdown", (event) => {
    wheelDragging = true;
    wheel.setPointerCapture?.(event.pointerId);
    setWheelPoint(wheelPoint(event));
    event.preventDefault();
  });
  wheel.addEventListener("pointermove", (event) => {
    if (!wheelDragging) {
      return;
    }
    setWheelPoint(wheelPoint(event));
    event.preventDefault();
  });
  wheel.addEventListener("pointerup", () => {
    wheelDragging = false;
  });
  wheel.addEventListener("pointercancel", () => {
    wheelDragging = false;
  });
  wheel.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 10 : 3;
    if (event.key === "ArrowLeft") wheelState.h = (wheelState.h - step + 360) % 360;
    else if (event.key === "ArrowRight") wheelState.h = (wheelState.h + step) % 360;
    else if (event.key === "ArrowUp") wheelState.s = clamp(wheelState.s + step / 100, 0, 1);
    else if (event.key === "ArrowDown") wheelState.s = clamp(wheelState.s - step / 100, 0, 1);
    else return;
    updateWheelColor();
    event.preventDefault();
  });

  brightness.addEventListener("input", () => {
    wheelState.v = clamp(Number(brightness.value) / 100, 0, 1);
    updateWheelColor();
  });

  hexInput.addEventListener("input", () => {
    if (!isValidHex(hexInput.value)) {
      return;
    }
    wheelState = hexToHsv(hexInput.value);
    brightness.value = String(Math.round(wheelState.v * 100));
    drawWheel();
    drawColorPreview();
  });

  cancelButton.addEventListener("click", () => {
    dialog.close();
  });

  applyButton.addEventListener("click", () => {
    if (!colorTarget) {
      return;
    }
    const color = isValidHex(hexInput.value)
      ? hexInput.value
      : hsvToHex(wheelState.h, wheelState.s, wheelState.v);
    colorTarget.block[colorTarget.property] = color;
    commit();
    renderCanvas();
    renderInspector();
    dialog.close();
  });

  dialog.addEventListener("close", () => {
    colorTarget = null;
  });

  /* ---------- Canvas pointer interactions ---------- */

  function pointFromEvent(
    event,
    rect = canvas.getBoundingClientRect(),
    height = previewView().height
  ) {
    const view = previewView();
    return {
      x: ((event.clientX - rect.left) / rect.width) * view.width,
      y: ((event.clientY - rect.top) / rect.height) * height
    };
  }

  function setCanvasCursor(cursor) {
    if (cursor) {
      canvas.dataset.cursor = cursor;
    } else {
      delete canvas.dataset.cursor;
    }
  }

  function handleHitRadius(rect = canvas.getBoundingClientRect()) {
    const view = previewView();
    const scale = rect.width > 0 ? rect.width / view.width : 1;
    return Math.max(12, 12 / Math.max(scale, 0.0001));
  }

  function hoverCursor(point, radius) {
    const selected = selectedViewBlock();
    if (selected) {
      const handle = handleAt(selected, point, radius);
      if (handle) {
        return handle === "nw" || handle === "se" ? "nwse-resize" : "nesw-resize";
      }
    }
    return blockAt(point) ? "move" : "grab";
  }

  function updateHoverCursor(event) {
    if (drag || pan) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    setCanvasCursor(hoverCursor(pointFromEvent(event, rect), handleHitRadius(rect)));
  }

  function blockAt(point) {
    const blocks = previewView().blocks;
    for (let index = blocks.length - 1; index >= 0; index -= 1) {
      const block = blocks[index];
      if (
        point.x >= block.x &&
        point.x <= block.x + block.w &&
        point.y >= block.y &&
        point.y <= block.y + block.h
      ) {
        return block;
      }
    }
    return null;
  }

  function handleAt(block, point, radius = 12) {
    const handles = [
      ["nw", block.x, block.y],
      ["ne", block.x + block.w, block.y],
      ["sw", block.x, block.y + block.h],
      ["se", block.x + block.w, block.y + block.h]
    ];
    for (const [name, x, y] of handles) {
      if (Math.abs(point.x - x) <= radius && Math.abs(point.y - y) <= radius) {
        return name;
      }
    }
    return null;
  }

  function startDrag(event) {
    canvas.focus({ preventScroll: true });
    const rect = canvas.getBoundingClientRect();
    const view = previewView();
    const height = view.height;
    const point = pointFromEvent(event, rect, height);
    const selected = selectedViewBlock();
    if (selected && !(view.wide && (selected.type === "header" || selected.type === "footer"))) {
      const handle = handleAt(selected, point, handleHitRadius(rect));
      if (handle) {
        drag = {
          mode: "resize",
          block: selected,
          handle,
          startX: point.x,
          startY: point.y,
          original: { x: selected.x, y: selected.y, w: selected.w, h: selected.h },
          rect,
          pageHeight: height,
          wide: view.wide,
          viewOffset: view.offset,
          moved: false
        };
        canvas.setPointerCapture?.(event.pointerId);
        prepareDragCache(selected);
        setCanvasCursor(handle === "nw" || handle === "se" ? "nwse-resize" : "nesw-resize");
        event.preventDefault();
        return;
      }
    }
    const block = blockAt(point);
    if (block) {
      selectedId = block.id;
      if (view.wide && (block.type === "header" || block.type === "footer")) {
        renderCanvas();
        renderInspector();
        event.preventDefault();
        return;
      }
      drag = {
        mode: "move",
        block,
        offsetX: point.x - block.x,
        offsetY: point.y - block.y,
        rect,
        pageHeight: height,
        wide: view.wide,
        viewOffset: view.offset,
        moved: false
      };
      canvas.setPointerCapture?.(event.pointerId);
      setCanvasCursor("grabbing");
      renderCanvas();
      prepareDragCache(block);
      renderInspector();
      event.preventDefault();
      return;
    }
    selectedId = null;
    pan = {
      lastX: event.clientX,
      lastY: event.clientY
    };
    canvas.setPointerCapture?.(event.pointerId);
    setCanvasCursor("grabbing");
    renderCanvas();
    renderInspector();
    event.preventDefault();
  }

  function moveDrag(event) {
    if (pan) {
      const dx = event.clientX - pan.lastX;
      const dy = event.clientY - pan.lastY;
      pan.lastX = event.clientX;
      pan.lastY = event.clientY;

      const maxLeft = canvasScroll.scrollWidth - canvasScroll.clientWidth;
      canvasScroll.scrollLeft = clamp(canvasScroll.scrollLeft - dx, 0, maxLeft);

      const maxTop = canvasScroll.scrollHeight - canvasScroll.clientHeight;
      const requestedTop = canvasScroll.scrollTop - dy;
      const appliedTop = clamp(requestedTop, 0, maxTop);
      canvasScroll.scrollTop = appliedTop;

      // Once the mockup preview cannot scroll any further, the same gesture
      // continues on the questionnaire page.
      const pageDelta = requestedTop - appliedTop;
      if (pageDelta !== 0) {
        window.scrollBy(0, pageDelta);
      }
      event.preventDefault();
      return;
    }
    if (!drag) {
      updateHoverCursor(event);
      return;
    }
    const point = pointFromEvent(event, drag.rect, drag.pageHeight);
    const block = drag.block;
    drag.moved = true;
    if (drag.mode === "move") {
      block.x = snap(point.x - drag.offsetX);
      block.y = snap(point.y - drag.offsetY);
      clampPreviewBlock(block);
      setCanvasCursor("grabbing");
      scheduleCanvasFrame();
      event.preventDefault();
      return;
    }

    const original = drag.original;
    const dx = point.x - drag.startX;
    const dy = point.y - drag.startY;
    let x = original.x;
    let y = original.y;
    let w = original.w;
    let h = original.h;
    if (drag.handle.includes("e")) {
      w = original.w + dx;
    }
    if (drag.handle.includes("s")) {
      h = original.h + dy;
    }
    if (drag.handle.includes("w")) {
      x = original.x + dx;
      w = original.w - dx;
    }
    if (drag.handle.includes("n")) {
      y = original.y + dy;
      h = original.h - dy;
    }
    block.x = snap(x);
    block.y = snap(y);
    block.w = snap(w);
    block.h = snap(h);
    clampPreviewBlock(block);
    setCanvasCursor(drag.handle === "nw" || drag.handle === "se" ? "nwse-resize" : "nesw-resize");
    scheduleCanvasFrame();
    event.preventDefault();
  }

  function endDrag(event) {
    if (pan) {
      canvas.releasePointerCapture?.(event.pointerId);
      pan = null;
      updateHoverCursor(event);
      return;
    }
    if (!drag) {
      return;
    }
    const finished = drag;
    canvas.releasePointerCapture?.(event.pointerId);
    cancelCanvasFrame();
    drag = null;
    dragCache = null;
    if (finished.wide && finished.block.type !== "header" && finished.block.type !== "footer") {
      const stored = currentBlocks().find((block) => block.id === finished.block.id);
      if (stored) {
        stored.x = clamp(
          snap(finished.block.x - finished.viewOffset),
          0,
          MOCKUP_BREAKPOINTS.desktop.width - finished.block.w
        );
        stored.y = finished.block.y;
        stored.w = finished.block.w;
        stored.h = finished.block.h;
      }
    }
    if (finished.moved && model.activeBreakpoint !== "desktop") {
      finished.block.manual = true;
    }
    commit();
    renderCanvas();
    renderInspector();
    updateHoverCursor(event);
    if (!finished.moved) {
      openInspectorOnNarrow();
    }
  }

  canvas.addEventListener("pointerdown", startDrag);
  canvas.addEventListener("pointermove", moveDrag);
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("pointerleave", () => {
    if (!drag && !pan) {
      setCanvasCursor("grab");
    }
  });

  widthHandle.addEventListener("pointerdown", (event) => {
    widthDrag = { startX: event.clientX, startWidth: model.previewWidth, zoom: currentZoom || 1 };
    widthHandle.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });
  widthHandle.addEventListener("pointermove", (event) => {
    if (!widthDrag) {
      return;
    }
    setPreviewWidth(widthDrag.startWidth + (event.clientX - widthDrag.startX) / (widthDrag.zoom || 1));
    event.preventDefault();
  });
  widthHandle.addEventListener("pointerup", (event) => {
    if (!widthDrag) {
      return;
    }
    widthHandle.releasePointerCapture?.(event.pointerId);
    widthDrag = null;
    commit();
    renderAll();
  });
  widthHandle.addEventListener("pointercancel", (event) => {
    if (!widthDrag) {
      return;
    }
    widthHandle.releasePointerCapture?.(event.pointerId);
    widthDrag = null;
    commit();
    renderAll();
  });
  widthHandle.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 50 : 10;
    if (event.key === "ArrowLeft") {
      setPreviewWidth(model.previewWidth - step);
    } else if (event.key === "ArrowRight") {
      setPreviewWidth(model.previewWidth + step);
    } else {
      return;
    }
    commit();
    renderAll();
    event.preventDefault();
  });

  root.addEventListener("keydown", (event) => {
    const target = event.target;
    const onCanvas = target === canvas;
    const onBlockButton = Boolean(target?.classList?.contains("mockup-block-button"));
    if (!onCanvas && !onBlockButton) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const block = selectedBlock();
    if (!block) {
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      deleteMockupBlock(currentPage(), block.id);
      selectedId = null;
      commit();
      renderAll();
      canvas.focus({ preventScroll: true });
      event.preventDefault();
      return;
    }
    const step = event.shiftKey ? GRID * 5 : GRID;
    if (event.key === "ArrowLeft") {
      block.x -= step;
    } else if (event.key === "ArrowRight") {
      block.x += step;
    } else if (event.key === "ArrowUp") {
      block.y -= step;
    } else if (event.key === "ArrowDown") {
      block.y += step;
    } else {
      return;
    }
    if (model.activeBreakpoint !== "desktop") {
      block.manual = true;
    }
    clampBlock(block);
    commit();
    renderCanvas();
    updatePositionInputs();
    event.preventDefault();
  });

  /* ---------- Boot ---------- */

  function renderAll() {
    templateSelect.value = model.template;
    zoomSelect.value = String(model.zoom);
    renderTabs();
    renderBreakpoints();
    renderCanvas();
    renderInspector();
  }

  root.append(toolbar, tabs, body, dialog, fullscreenDialog);
  renderAll();

  if (typeof ResizeObserver === "function") {
    let resizeFrame = 0;
    const observer = new ResizeObserver(() => {
      if (!canvasScroll.isConnected) {
        observer.disconnect();
        return;
      }
      if (resizeFrame) {
        return;
      }
      const schedule = () => {
        resizeFrame = 0;
        if (canvasScroll.isConnected) {
          renderCanvas();
        }
      };
      resizeFrame =
        typeof window.requestAnimationFrame === "function"
          ? window.requestAnimationFrame(schedule)
          : window.setTimeout(schedule, 0);
    });
    observer.observe(canvasScroll);
  }
  window.setTimeout(() => {
    if (canvasScroll.isConnected) {
      renderCanvas();
    }
  }, 0);
  return root;
}
