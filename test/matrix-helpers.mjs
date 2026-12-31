import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { convert, Journal } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { zipEntry } from "./helpers.mjs";

/** 1×1 PNG for the constructs with a picture. */
const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

/** Set before every construct: the text of the matrix is Russian. */
const HEADER = '#set text(lang: "ru")\n';

/**
 * Converts a piece of Typst to DOCX in a temporary project, removed when the
 * test ends, and returns the parts the checks read, with the diagnostics.
 */
export async function convertConstruct(t, typst, options = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), "typslate-matrix-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(path.join(dir, "img.png"), PIXEL_PNG);
  const input = path.join(dir, "document.typ");
  await writeFile(input, HEADER + typst + "\n");
  const journal = new Journal();
  const docx = await convert(input, {
    ...options,
    writer: docxWriter,
    journal,
  });
  const xml = zipEntry(docx, "word/document.xml") ?? "";
  const body = xml.slice(xml.indexOf("<w:body>"));
  return {
    xml: body,
    rels: zipEntry(docx, "word/_rels/document.xml.rels") ?? "",
    footnotes: zipEntry(docx, "word/footnotes.xml") ?? "",
    settings: zipEntry(docx, "word/settings.xml") ?? "",
    numbering: zipEntry(docx, "word/numbering.xml") ?? "",
    styles: zipEntry(docx, "word/styles.xml") ?? "",
    paragraphs: paragraphsOf(body),
    text: paragraphsOf(body)
      .map((paragraph) => paragraph.text)
      .join(" "),
    diagnostics: journal.diagnostics,
  };
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/**
 * The text of some XML: what its `w:t` elements and the `m:t` elements of
 * its formulas hold, entities read.
 */
function textOf(xml) {
  return [...xml.matchAll(/<[wm]:t(?:\s[^>]*)?>([^<]*)<\/[wm]:t>/g)]
    .map((match) => match[1])
    .join("")
    .replace(/&(\w+);/g, (all, name) => ENTITIES[name] ?? all)
    .replace(/[\u00a0\u202f]/g, " ");
}

/** The paragraphs of a body that hold text, outside footnotes. */
function paragraphsOf(xml) {
  return [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)]
    .map((match) => ({ xml: match[1], text: textOf(match[1]) }))
    .filter((paragraph) => paragraph.text !== "");
}

/** The runs whose text holds `needle`. */
function runsWith(doc, needle) {
  return [...doc.xml.matchAll(/<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g)]
    .map((match) => match[1])
    .filter((run) => textOf(run).includes(needle));
}

function paragraphWith(doc, needle) {
  return doc.paragraphs.find((paragraph) => paragraph.text.includes(needle));
}

/** The numbering level Word numbers the paragraph holding `needle` with. */
function levelOf(doc, needle) {
  const xml = paragraphWith(doc, needle)?.xml ?? "";
  const level = /<w:ilvl w:val="(\d+)"/.exec(xml)?.[1];
  const id = /<w:numId w:val="(\d+)"/.exec(xml)?.[1];
  if (level === undefined || id === undefined) return "";
  const abstract = new RegExp(
    `<w:num w:numId="${id}"[^>]*>\\s*<w:abstractNumId w:val="(\\d+)"`,
  ).exec(doc.numbering)?.[1];
  const definition =
    new RegExp(
      `<w:abstractNum [^>]*w:abstractNumId="${abstract}"[^>]*>([\\s\\S]*?)</w:abstractNum>`,
    ).exec(doc.numbering)?.[1] ?? "";
  return (
    new RegExp(`<w:lvl w:ilvl="${level}"[^>]*>([\\s\\S]*?)</w:lvl>`).exec(
      definition,
    )?.[1] ?? ""
  );
}

/** Run properties the matrix tells apart. */
const RUN_PROPS = {
  bold: /<w:b\/>|<w:b w:val="(?:true|1)"\/>/,
  italic: /<w:i\/>|<w:i w:val="(?:true|1)"\/>/,
  underline: /<w:u w:val="(?!none)/,
  strike: /<w:strike\/>|<w:strike w:val="(?:true|1)"\/>/,
  sub: /<w:vertAlign w:val="subscript"\/>/,
  sup: /<w:vertAlign w:val="superscript"\/>/,
  smallCaps: /<w:smallCaps/,
  shading: /<w:shd |<w:highlight /,
};

const runHas = (prop) => (doc, needle) =>
  runsWith(doc, needle).some((run) => RUN_PROPS[prop].test(run));

/**
 * The checks, by name. Each takes the converted document and one value:
 * a piece of text, a `{ text, ... }` pair, a number or `true`.
 */
export const CHECKS = {
  text: (doc, needle) => doc.text.replace(/\s+/g, " ").includes(needle),
  bold: runHas("bold"),
  italic: runHas("italic"),
  underline: runHas("underline"),
  strike: runHas("strike"),
  sub: runHas("sub"),
  sup: runHas("sup"),
  smallCaps: runHas("smallCaps"),
  shading: runHas("shading"),
  font: (doc, { text, font }) =>
    runsWith(doc, text).some((run) => run.includes(`w:ascii="${font}"`)),
  color: (doc, { text, hex }) =>
    runsWith(doc, text).some((run) =>
      new RegExp(`<w:color w:val="${hex}"`, "i").test(run),
    ),
  size: (doc, { text, halfPoints }) =>
    runsWith(doc, text).some((run) =>
      run.includes(`<w:sz w:val="${halfPoints}"/>`),
    ),
  hyperlink: (doc, url) =>
    doc.xml.includes("<w:hyperlink") &&
    doc.rels.includes(`Target="${url.replace(/&/g, "&amp;")}"`),
  footnote: (doc, text) => textOf(doc.footnotes).includes(text),
  tables: (doc, count) => (doc.xml.match(/<w:tbl>/g) ?? []).length === count,
  gridSpan: (doc) => doc.xml.includes("<w:gridSpan "),
  nestedTable: (doc) => /<w:tc>(?:(?!<\/w:tc>)[\s\S])*<w:tbl>/.test(doc.xml),
  image: (doc) => doc.xml.includes("<w:drawing>"),
  math: (doc) => doc.xml.includes("<m:oMath"),
  paragraphStyle: (doc, { text, style }) =>
    paragraphWith(doc, text)?.xml.includes(`<w:pStyle w:val="${style}"/>`) ??
    false,
  alignment: (doc, { text, value }) =>
    paragraphWith(doc, text)?.xml.includes(`<w:jc w:val="${value}"/>`) ?? false,
  indentLeft: (doc, text) =>
    /<w:ind\b[^>]*w:(?:left|start)="[1-9]/.test(
      paragraphWith(doc, text)?.xml ?? "",
    ),
  listItem: (doc, text) =>
    paragraphWith(doc, text)?.xml.includes("<w:numPr>") ?? false,
  // What Word prints before the item: the text of its numbering level
  listMarker: (doc, { text, marker }) =>
    levelOf(doc, text).includes(`<w:lvlText w:val="${marker}"/>`),
  listStart: (doc, { text, start }) =>
    levelOf(doc, text).includes(`<w:start w:val="${start}"/>`),
  firstLine: (doc, { text, twips }) =>
    new RegExp(`<w:ind\\b[^>]*w:firstLine="${twips}"`).test(
      paragraphWith(doc, text)?.xml ?? "",
    ),
  // The paragraph sets its own line spacing rather than the body's
  ownLineSpacing: (doc, text) =>
    /<w:spacing\b[^>]*w:line="/.test(paragraphWith(doc, text)?.xml ?? ""),
  setting: (doc, name) => new RegExp(`<w:${name}\\b`).test(doc.settings),
  // A tab to a right tab stop of its paragraph sets the text after it
  rightTab: (doc, text) => {
    const xml = paragraphWith(doc, text)?.xml ?? "";
    return /<w:tab w:val="right"/.test(xml) && /<w:tab\/>|>\t</.test(xml);
  },
  // The first table's column `index` is `twips` wide, to a point
  columnWidth: (doc, { index, twips }) => {
    const grid = /<w:tblGrid>([\s\S]*?)<\/w:tblGrid>/.exec(doc.xml)?.[1] ?? "";
    const width = [...grid.matchAll(/<w:gridCol w:w="(\d+)"/g)][index]?.[1];
    return width !== undefined && Math.abs(Number(width) - twips) <= 20;
  },
  // The paragraph sets at least `twips` of space before it
  spaceBefore: (doc, { text, twips }) => {
    const before = /<w:spacing\b[^>]*w:before="(\d+)"/.exec(
      paragraphWith(doc, text)?.xml ?? "",
    );
    return before !== null && Number(before[1]) >= twips;
  },
  noHyphenationIn: (doc, styleId) =>
    new RegExp(
      `<w:style\\b[^>]*w:styleId="${styleId}"[^>]*>(?:(?!</w:style>)[\\s\\S])*<w:suppressAutoHyphens/>`,
    ).test(doc.styles),
  separateParagraphs: (doc, [first, second]) => {
    const a = doc.paragraphs.findIndex((p) => p.text.includes(first));
    const b = doc.paragraphs.findIndex((p) => p.text.includes(second));
    return a >= 0 && b > a;
  },
  pageBreaks: (doc, count) =>
    (doc.xml.match(/<w:br w:type="page"\/>/g) ?? []).length === count,
  lineBreaks: (doc, count) =>
    (doc.xml.match(/<w:br\/>/g) ?? []).length === count,
  tocField: (doc) => /TOC \\/.test(doc.xml),
  // `true`: Word breaks words itself; `false`: it is not told to
  autoHyphenation: (doc, on) =>
    /<w:autoHyphenation(?! w:val="(?:false|0)")/.test(doc.settings) === on,
  multiColumn: (doc) => /<w:cols\b[^>]*w:num="[2-9]"/.test(doc.xml),
  textbox: (doc) => /<w:txbxContent|<v:textbox|<wp:anchor/.test(doc.xml),
  paragraphShading: (doc, text) =>
    /<w:pPr>(?:(?!<\/w:pPr>)[\s\S])*<w:shd /.test(
      paragraphWith(doc, text)?.xml ?? "",
    ),
};

/**
 * The checks of `expected` that fail: `expected` maps a check's name to the
 * values to run it with, one run per value.
 */
export function failing(doc, expected = {}) {
  return Object.entries(expected).flatMap(([name, values]) =>
    values
      .filter((value) => !CHECKS[name](doc, value))
      .map((value) => `${name}: ${JSON.stringify(value)}`),
  );
}
