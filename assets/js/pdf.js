/**
 * PDF export, built in the browser with pdf-lib (self-hosted, loaded on first
 * use only): no server, no network request.
 *
 * The layout is a real document: a cover page, a table of contents with page
 * numbers, then numbered sections with a header and a footer. Two passes are
 * made: the first lays the body out to learn where each section starts, the
 * second writes the final file with a correct table of contents.
 *
 * Characters the standard Helvetica font cannot encode are transliterated when
 * an equivalent exists, and reported otherwise: the engine calls
 * `lostCharacters()` BEFORE exporting and warns the visitor, so nothing is ever
 * dropped silently. Phase 4 adds the self-hosted Unicode font that removes the
 * limitation for Greek and Cyrillic; until then the warning is the contract.
 *
 * Known limitation, documented in docs/security.md: pdf-lib does not produce a
 * tagged PDF (PDF/UA), so there is no guaranteed reading order for a screen
 * reader. The printed page and the text recap are the accessible alternatives.
 */

import { SITE } from "./site.js";

const PAGE_WIDTH = 595.28; // A4, in PDF points
const PAGE_HEIGHT = 841.89;
const MARGIN = 52;
const BOTTOM_LIMIT = 62;
const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN;
const TITLE_SIZE = 30;
const H1_SIZE = 16;
const H2_SIZE = 11;
const BODY_SIZE = 10;
const SMALL_SIZE = 8.5;
const LIBRARY_URL = "/assets/vendor/pdf-lib.esm.min.js";

/* Palette of the exported document: the royal blue of the site, plus a soft
   tint used for the cover decoration. Kept in one place so the cover, the
   table of contents and the body stay coherent. */
const ACCENT = [0.1451, 0.3882, 0.9216];
const ACCENT_SOFT = [0.9333, 0.9529, 0.9922];
const INK = [0.0863, 0.0941, 0.1216];
const MUTED = [0.3529, 0.3569, 0.3647];
const BORDER = [0.8039, 0.7922, 0.7647];

let libraryPromise = null;

/**
 * French currency formatting uses narrow no-break spaces (U+202F, U+2009).
 * They are not encodable by the standard PDF font; their ordinary no-break
 * equivalent (U+00A0) is. Normalize before both the loss check and the write.
 */
function normalizePdfText(value) {
  return String(value ?? "").replace(/[\u202F\u2009]/g, "\u00A0");
}

export function isPdfAvailable() {
  return typeof window !== "undefined" && typeof Blob === "function";
}

/** Loads pdf-lib once, on first use. */
async function loadLibrary() {
  if (!libraryPromise) {
    libraryPromise = import(LIBRARY_URL).catch((error) => {
      libraryPromise = null;
      throw error;
    });
  }
  return libraryPromise;
}

/* ---------- Character coverage ---------- */

/* WinAnsi (the encoding of the standard fonts) covers these ranges; anything
   else has to be transliterated or reported, or pdf-lib throws. */
const WIN_ANSI_RANGES = [
  [0x20, 0x7e],
  [0xa0, 0xff],
  [0x152, 0x153],
  [0x160, 0x161],
  [0x178, 0x178],
  [0x17d, 0x17e],
  [0x192, 0x192],
  [0x2c6, 0x2c6],
  [0x2dc, 0x2dc],
  [0x2013, 0x2014],
  [0x2018, 0x201e],
  [0x2020, 0x2022],
  [0x2026, 0x2026],
  [0x2030, 0x2030],
  [0x2039, 0x203a],
  [0x20ac, 0x20ac]
];

const TRANSLITERATIONS = new Map([
  ["\u2019", "'"],
  ["\u2018", "'"],
  ["\u201c", '"'],
  ["\u201d", '"'],
  ["\u2013", "-"],
  ["\u2014", "-"],
  ["\u2026", "..."],
  ["\u2192", "->"],
  ["\u2713", "v"]
]);

function isEncodable(codePoint) {
  return WIN_ANSI_RANGES.some(([low, high]) => codePoint >= low && codePoint <= high);
}

/**
 * Characters that would be lost outright: not encodable, and no readable
 * equivalent. These are the ones the visitor must be warned about.
 * @param {string[]} texts
 * @returns {string[]} unique characters, in order of appearance
 */
export function lostCharacters(texts) {
  const found = new Set();
  for (const text of texts ?? []) {
    for (const character of normalizePdfText(text)) {
      const codePoint = character.codePointAt(0);
      if (codePoint === 0x0a || codePoint === 0x0d || codePoint === 0x09) {
        continue;
      }
      if (isEncodable(codePoint) || TRANSLITERATIONS.has(character)) {
        continue;
      }
      found.add(character);
    }
  }
  return [...found];
}

/** Makes a string drawable by the standard font without ever throwing. */
function sanitize(value) {
  let result = "";
  for (const character of normalizePdfText(value)) {
    const codePoint = character.codePointAt(0);
    if (isEncodable(codePoint)) {
      result += character;
      continue;
    }
    result += TRANSLITERATIONS.get(character) ?? "";
  }
  return result;
}

/** Splits a text into lines that fit `maxWidth`, cutting words that are too long. */
function wrapText(text, font, size, maxWidth) {
  const safe = sanitize(text);
  const lines = [];
  for (const paragraph of safe.split("\n")) {
    // A no-break space must stay inside its word instead of becoming a line
    // break; all other whitespace still separates words.
    const words = paragraph.split(/[^\S\u00A0]+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) {
        lines.push(line);
        line = "";
      }
      if (font.widthOfTextAtSize(word, size) <= maxWidth) {
        line = word;
        continue;
      }
      let rest = word;
      while (rest.length > 0) {
        let chunk = rest;
        while (chunk.length > 1 && font.widthOfTextAtSize(chunk, size) > maxWidth) {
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

/* ---------- Layout ---------- */

class Writer {
  constructor(pdfDoc, font, fontBold, rgb) {
    this.pdfDoc = pdfDoc;
    this.font = font;
    this.fontBold = fontBold;
    this.rgb = rgb;
    this.page = null;
    this.y = 0;
    this.pageIndex = 0;
    this.pages = [];
  }

  newPage() {
    this.page = this.pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.pageIndex += 1;
    this.pages.push(this.page);
    this.y = PAGE_HEIGHT - MARGIN;
    return this.page;
  }

  ensure(height) {
    if (!this.page || this.y - height < BOTTOM_LIMIT) {
      this.newPage();
      return true;
    }
    return false;
  }

  /** Splits a text into lines that fit `maxWidth`, cutting words that are too long. */
  wrap(text, size, maxWidth, font = this.font) {
    return wrapText(text, font, size, maxWidth);
  }

  text(content, { size = BODY_SIZE, bold = false, indent = 0, color = [0.06, 0.07, 0.09], lineGap = 0 } = {}) {
    const font = bold ? this.fontBold : this.font;
    const maxWidth = CONTENT_WIDTH - indent;
    for (const line of this.wrap(content, size, maxWidth, font)) {
      this.ensure(size + 4);
      this.y -= size + lineGap;
      if (line) {
        this.page.drawText(line, { x: MARGIN + indent, y: this.y, size, font, color: this.rgb(...color) });
      }
    }
  }

  space(height) {
    this.ensure(height);
    this.y -= height;
  }

  rule(color = [0.72, 0.74, 0.78], width = CONTENT_WIDTH, thickness = 0.6) {
    this.ensure(12);
    this.page.drawLine({
      start: { x: MARGIN, y: this.y },
      end: { x: MARGIN + width, y: this.y },
      thickness,
      color: this.rgb(...color)
    });
    this.y -= 10;
  }

  /**
   * Reserves and, when `draw` is true, paints one mockup image with its caption.
   * Pass 1 uses draw=false so the page numbers are computed with the same
   * heights as the final pass.
   */
  imageBlock(image, width, height, draw) {
    const caption = image.caption ? sanitize(image.caption) : "";
    const captionHeight = caption ? 16 : 0;
    this.ensure(height + captionHeight + 18);
    const x = MARGIN + (CONTENT_WIDTH - width) / 2;
    if (draw && image.embedded) {
      this.page.drawImage(image.embedded, {
        x,
        y: this.y - height,
        width,
        height
      });
    }
    this.y -= height + 8;
    if (caption) {
      const captionWidth = this.font.widthOfTextAtSize(caption, SMALL_SIZE);
      this.page.drawText(caption, {
        x: MARGIN + (CONTENT_WIDTH - captionWidth) / 2,
        y: this.y - SMALL_SIZE,
        size: SMALL_SIZE,
        font: this.font,
        color: this.rgb(...MUTED)
      });
      this.y -= 16;
    }
    this.y -= 8;
  }
}

/** Draws wrapped text on a fixed page and returns the next baseline. */
function drawWrappedText(page, text, { x, y, size, font, color, maxWidth, lineHeight }) {
  let cursor = y;
  for (const line of wrapText(text, font, size, maxWidth)) {
    if (line) {
      page.drawText(line, { x, y: cursor, size, font, color });
    }
    cursor -= lineHeight ?? size * 1.3;
  }
  return cursor;
}

/** Converts a canvas data URL to the bytes pdf-lib expects. */
function dataUrlToBytes(dataUrl) {
  const base64 = String(dataUrl ?? "").split(",")[1] ?? "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/* ---------- Public API ---------- */

/**
 * Builds the brief as a PDF blob.
 * @param {object} input
 * @param {{ title: string, subtitle: string, date: string, disclaimer: string }} input.identity
 * @param {Array<{ title: string, rows: Array<{ label: string, value: string }> }>} input.groups
 * @param {string} [input.footer]
 * @param {string} [input.contentsLabel]
 * @param {string} [input.language] BCP 47 code written into the metadata
 * @param {string[]} [input.keywords]
 * @returns {Promise<Blob>}
 */
export async function createBriefPdf({
  identity,
  groups,
  footer = "",
  contentsLabel = "Contents",
  language = "en",
  keywords = []
}) {
  const { PDFDocument, StandardFonts, rgb } = await loadLibrary();
  const author = SITE.name;

  const applyMetadata = (doc) => {
    doc.setTitle(sanitize(identity.title));
    doc.setAuthor(author);
    doc.setCreator(author);
    // Producer is left to pdf-lib: it writes "pdf-lib (https://github.com/Hopding/pdf-lib)"
    // itself on save, so a value set here would be silently overwritten. The exact
    // version is pinned in assets/vendor/manifest.json instead of being trusted
    // from the file.
    doc.setSubject(sanitize(identity.subtitle ?? ""));
    doc.setKeywords(keywords.map((keyword) => sanitize(keyword)));
    doc.setLanguage(language);
    doc.setCreationDate(new Date());
  };

  // One body layout is used by both passes, so the page numbers of the table
  // of contents always match the final document.
  const writeBody = (writer, onGroup, drawImages) => {
    for (const group of groups) {
      writer.ensure(100);
      onGroup?.(group, writer.pageIndex);
      writer.space(2);
      writer.rule(ACCENT, 44, 2.2);
      writer.space(6);
      writer.text(group.title, { size: H1_SIZE, bold: true, lineGap: 2, color: INK });
      writer.space(4);
      for (const image of group.images ?? []) {
        if (!image.dataUrl) {
          continue;
        }
        let displayWidth = Math.min(CONTENT_WIDTH * (image.maxWidthRatio ?? 1), CONTENT_WIDTH);
        let displayHeight = displayWidth * (image.height / image.width);
        const maxImageHeight = PAGE_HEIGHT - MARGIN - BOTTOM_LIMIT - 42;
        if (displayHeight > maxImageHeight) {
          displayHeight = maxImageHeight;
          displayWidth = displayHeight * (image.width / image.height);
        }
        writer.imageBlock(image, displayWidth, displayHeight, drawImages);
      }
      for (const row of group.rows) {
        writer.ensure(46);
        writer.text(row.label, { size: H2_SIZE, bold: true, color: MUTED });
        writer.text(row.value, { size: BODY_SIZE, color: INK });
        writer.space(6);
      }
      writer.space(10);
    }
  };

  // Pass 1: body only, to learn where each section starts.
  const draft = await PDFDocument.create();
  const draftFont = await draft.embedFont(StandardFonts.Helvetica);
  const draftBold = await draft.embedFont(StandardFonts.HelveticaBold);
  const body = new Writer(draft, draftFont, draftBold, rgb);
  body.newPage();

  const sectionPage = new Map();
  writeBody(body, (group, page) => sectionPage.set(group.title, page), false);

  // Pass 2: a fresh document, so the table of contents can hold real numbers.
  const finalDoc = await PDFDocument.create();
  const finalFont = await finalDoc.embedFont(StandardFonts.Helvetica);
  const finalBold = await finalDoc.embedFont(StandardFonts.HelveticaBold);
  applyMetadata(finalDoc);

  // Cover page.
  const cover = finalDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const COVER_BAND = 96;
  const COVER_TEXT_WIDTH = 340;

  // A soft decorative disc behind the title block, then the accent band.
  cover.drawCircle({ x: 560, y: 600, size: 165, color: rgb(...ACCENT_SOFT), opacity: 0.9 });
  cover.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - COVER_BAND,
    width: PAGE_WIDTH,
    height: COVER_BAND,
    color: rgb(...ACCENT)
  });

  // Brand mark and wordmark in the band.
  const markY = PAGE_HEIGHT - COVER_BAND / 2;
  const markTop = markY + 16;
  cover.drawRectangle({
    x: MARGIN + 9,
    y: markTop - 25.5,
    width: 14,
    height: 19,
    color: rgb(1, 1, 1)
  });
  for (const top of [10.2, 14.4, 18.6]) {
    cover.drawRectangle({
      x: MARGIN + 11.5,
      y: markTop - top - 2.2,
      width: 2.2,
      height: 2.2,
      color: rgb(...ACCENT)
    });
  }
  for (const top of [11.3, 15.5, 19.7]) {
    cover.drawLine({
      start: { x: MARGIN + 15.6, y: markTop - top },
      end: { x: MARGIN + 20.8, y: markTop - top },
      thickness: 1.5,
      color: rgb(...ACCENT)
    });
  }
  cover.drawText(sanitize(SITE.name), {
    x: MARGIN + 44,
    y: markY - 5,
    size: 15,
    font: finalBold,
    color: rgb(1, 1, 1)
  });

  // Title, subtitle and date.
  cover.drawRectangle({ x: MARGIN, y: 542, width: 64, height: 4, color: rgb(...ACCENT) });
  let coverY = 500;
  coverY = drawWrappedText(cover, identity.title, {
    x: MARGIN,
    y: coverY,
    size: TITLE_SIZE,
    font: finalBold,
    color: rgb(...INK),
    maxWidth: COVER_TEXT_WIDTH,
    lineHeight: 36
  });
  coverY -= 12;
  coverY = drawWrappedText(cover, identity.subtitle, {
    x: MARGIN,
    y: coverY,
    size: 12.5,
    font: finalFont,
    color: rgb(...MUTED),
    maxWidth: COVER_TEXT_WIDTH,
    lineHeight: 18
  });
  coverY -= 22;
  cover.drawRectangle({ x: MARGIN, y: coverY - 2, width: 8, height: 8, color: rgb(...ACCENT) });
  cover.drawText(sanitize(identity.date), {
    x: MARGIN + 16,
    y: coverY - 2,
    size: 10,
    font: finalFont,
    color: rgb(...MUTED)
  });

  // Cover footer.
  cover.drawLine({
    start: { x: MARGIN, y: 118 },
    end: { x: PAGE_WIDTH - MARGIN, y: 118 },
    thickness: 0.6,
    color: rgb(...BORDER)
  });
  drawWrappedText(cover, identity.disclaimer, {
    x: MARGIN,
    y: 98,
    size: SMALL_SIZE,
    font: finalFont,
    color: rgb(...MUTED),
    maxWidth: CONTENT_WIDTH,
    lineHeight: 12
  });

  // Table of contents.
  const tocPage = finalDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let tocY = PAGE_HEIGHT - MARGIN;
  tocPage.drawRectangle({ x: MARGIN, y: tocY - 4, width: 8, height: 8, color: rgb(...ACCENT) });
  tocPage.drawText(sanitize(contentsLabel), {
    x: MARGIN + 16,
    y: tocY,
    size: H1_SIZE,
    font: finalBold,
    color: rgb(...INK)
  });
  tocY -= 30;
  for (const group of groups) {
    const page = (sectionPage.get(group.title) ?? 1) + 2;
    const title = sanitize(group.title);
    tocPage.drawText(title, {
      x: MARGIN,
      y: tocY,
      size: BODY_SIZE,
      font: finalFont,
      color: rgb(...INK)
    });
    const pageLabel = String(page);
    const pageWidth = finalFont.widthOfTextAtSize(pageLabel, BODY_SIZE);
    const pageX = PAGE_WIDTH - MARGIN - pageWidth;
    const titleWidth = finalFont.widthOfTextAtSize(title, BODY_SIZE);
    const dotsStart = MARGIN + titleWidth + 8;
    const dotsEnd = pageX - 8;
    if (dotsEnd > dotsStart) {
      for (let x = dotsStart; x < dotsEnd; x += 7) {
        tocPage.drawCircle({ x, y: tocY + 2.5, size: 0.55, color: rgb(...MUTED) });
      }
    }
    tocPage.drawText(pageLabel, {
      x: pageX,
      y: tocY,
      size: BODY_SIZE,
      font: finalFont,
      color: rgb(...MUTED)
    });
    tocY -= 20;
    if (tocY < BOTTOM_LIMIT) {
      break;
    }
  }

  // Body.
  for (const group of groups) {
    for (const image of group.images ?? []) {
      if (!image.dataUrl) {
        continue;
      }
      try {
        image.embedded = await finalDoc.embedPng(dataUrlToBytes(image.dataUrl));
      } catch (error) {
        console.warn("[pdf] A mockup image could not be embedded.", error);
        image.embedded = null;
      }
    }
  }
  const finalBody = new Writer(finalDoc, finalFont, finalBold, rgb);
  finalBody.newPage();
  writeBody(finalBody, null, true);

  // Header, footer and page numbers on every body page.
  const totalPages = 2 + finalBody.pageIndex;
  for (let index = 0; index < finalBody.pages.length; index += 1) {
    const page = finalBody.pages[index];
    const pageNumber = index + 3;
    page.drawText(sanitize(identity.title), {
      x: MARGIN,
      y: PAGE_HEIGHT - 34,
      size: SMALL_SIZE,
      font: finalFont,
      color: rgb(0.45, 0.47, 0.51)
    });
    page.drawLine({
      start: { x: MARGIN, y: PAGE_HEIGHT - 40 },
      end: { x: PAGE_WIDTH - MARGIN, y: PAGE_HEIGHT - 40 },
      thickness: 0.4,
      color: rgb(0.8, 0.81, 0.84)
    });
    const pageLabel = sanitize(`${pageNumber} / ${totalPages}`);
    const width = finalFont.widthOfTextAtSize(pageLabel, SMALL_SIZE);
    page.drawText(pageLabel, { x: PAGE_WIDTH - MARGIN - width, y: 34, size: SMALL_SIZE, font: finalFont, color: rgb(0.45, 0.47, 0.51) });
    if (footer) {
      page.drawText(sanitize(footer), { x: MARGIN, y: 34, size: SMALL_SIZE, font: finalFont, color: rgb(0.45, 0.47, 0.51) });
    }
  }

  const tocLabel = sanitize(`2 / ${totalPages}`);
  tocPage.drawText(tocLabel, {
    x: PAGE_WIDTH - MARGIN - finalFont.widthOfTextAtSize(tocLabel, SMALL_SIZE),
    y: 34,
    size: SMALL_SIZE,
    font: finalFont,
    color: rgb(0.45, 0.47, 0.51)
  });
  if (footer) {
    tocPage.drawText(sanitize(footer), { x: MARGIN, y: 34, size: SMALL_SIZE, font: finalFont, color: rgb(0.45, 0.47, 0.51) });
  }

  const bytes = await finalDoc.save();
  return new Blob([bytes], { type: "application/pdf" });
}
