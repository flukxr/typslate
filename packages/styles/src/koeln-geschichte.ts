import type {
  Block,
  DocumentStyle,
  Inline,
  IrDocument,
  PageStyle,
  Profile,
  TrackSize,
} from "@typslate/core";

/*
 * Term papers and theses in modern history at the University of Cologne, by
 * the page "Formalia" of its guide, read in December 2026:
 * https://historicum-estudies.uni-koeln.de/en/leitfaeden/leitfaden-neuere-geschichte/formalia
 * What the page does not set, such as the size of headings, stays the
 * document's.
 */

const mm = (value: number) => (value * 72) / 25.4;

/** The right margin is wider, for corrections. */
const MARGIN = { top: mm(25), right: mm(35), bottom: mm(25), left: mm(25) };
const FONT = { fonts: ["Times New Roman"] };
const SIZE = 12;
/** Only the running text has one and a half lines. */
const SINGLE = { ...FONT, size: SIZE, lineSpacing: 1 };
/** A quote of three lines and more is moved in, with single lines. */
const QUOTE = {
  indentLeft: mm(10),
  indentRight: mm(10),
  firstLineIndent: 0,
  lineSpacing: 1,
};
/** Around what is not running text, which has no space between paragraphs. */
const GAP: Block = { type: "spacing", size: SIZE };

/** Sources, appendices and the declaration start a page; chapters do not. */
const APPARATUS = [
  /^(quellen|literatur|quellen- und literatur|literatur- und quellen|abbildungs|abkürzungs|tabellen)verzeichnis$/iu,
  /^(quellen|literatur|quellen und literatur|bibliogra(ph|f)ie|bibliography|references|abkürzungen)$/iu,
  /^(anhang|anhänge|appendix|appendices)(?!\p{L})/iu,
  /^(eidesstattliche |ehrenwörtliche )?(erklärung|versicherung)( zur selbst.*)?$/iu,
  /^((selbst(st)?|eigenst)ändigkeitserklärung|declaration( of .*)?)$/iu,
];

const pageOf = (page: PageStyle | undefined): PageStyle => ({
  width: page?.width ?? mm(210),
  height: page?.height ?? mm(297),
  margin: MARGIN,
});

function styleOf(style: DocumentStyle | undefined): DocumentStyle {
  const { body } = style ?? {};
  return {
    ...style,
    page: pageOf(style?.page),
    body: {
      ...FONT,
      size: SIZE,
      lineSpacing: 1.5,
      weight: 400,
      ...(body?.lang !== undefined ? { lang: body.lang } : {}),
      justify: true,
      hyphenate: true,
      spacing: 0,
      // Without a space or an indent, nothing would part two paragraphs
      firstLineIndent: body?.firstLineIndent || SIZE,
      ...(body?.indentAll !== undefined ? { indentAll: body.indentAll } : {}),
    },
    ...(style?.headings
      ? {
          headings: style.headings.map(
            ({ startsPage: _, lineHeight: _height, ...heading }) => ({
              ...heading,
              ...FONT,
            }),
          ),
        }
      : {}),
    captions: { ...SINGLE, align: "center", aboveBody: 6, keepWithBody: true },
    tables: SINGLE,
    footnotes: { ...SINGLE, size: 10 },
  };
}

const textOf = (inlines: readonly Inline[]): string =>
  inlines
    .map((inline) =>
      "text" in inline
        ? (inline.text ?? "")
        : "content" in inline
          ? textOf(inline.content)
          : "",
    )
    .join("");

function isApparatus(block: Block): boolean {
  if (block.type === "bibliography") return block.title !== undefined;
  if (block.type !== "heading" || block.level !== 1) return false;
  const title = textOf(block.content).trim();
  return APPARATUS.some((name) => name.test(title));
}

/** Footnotes are of the size of their style. */
const withNotes = (inlines: readonly Inline[], inNote = false): Inline[] =>
  inlines.flatMap((inline): Inline[] => {
    if (!("content" in inline)) return [inline];
    const content = withNotes(
      inline.content,
      inNote || inline.type === "footnote",
    );
    if (inline.type !== "styled" || !inNote) return [{ ...inline, content }];
    const { size: _size, ...style } = inline.style;
    return Object.keys(style).length > 0
      ? [{ ...inline, style, content }]
      : content;
  });

/** A column as wide as its text is in the font of the guide. */
const unmeasured = (width: TrackSize): TrackSize =>
  width.kind === "auto" ? { kind: "auto" } : width;

/** The block without what Typst measured of it, down to the blocks in it. */
function restyled(block: Block): Block {
  const { gapBefore: _gap, fromTop: _top, ...bare } = block;
  switch (bare.type) {
    case "paragraph": {
      const {
        pitch: _pitch,
        leading: _leading,
        lineSpacing: _spacing,
        justify: _justify,
        hyphenate: _hyphenate,
        align,
        content,
        ...rest
      } = bare;
      return {
        ...rest,
        content: withNotes(content),
        ...(align && align !== "start" ? { align } : {}),
        ...(rest.quote ? QUOTE : {}),
      };
    }
    case "heading": {
      const {
        page: _page,
        pitch: _pitch,
        lines: _lines,
        style,
        ...rest
      } = bare;
      const {
        fonts: _fonts,
        lineHeight: _height,
        startsPage: _starts,
        ...own
      } = style ?? {};
      return {
        ...rest,
        content: withNotes(bare.content),
        ...(style ? { style: own } : {}),
      };
    }
    case "outline": {
      const { leading: _leading, ...rest } = bare;
      return rest;
    }
    case "list":
      return { ...bare, items: bare.items.map((item) => item.map(restyled)) };
    case "table":
      return {
        ...bare,
        ...(bare.widths ? { widths: bare.widths.map(unmeasured) } : {}),
        rows: bare.rows.map((row) =>
          row.map((cell) => ({ ...cell, content: cell.content.map(restyled) })),
        ),
      };
    case "bibliography": {
      const { page: _page, ...rest } = bare;
      return rest;
    }
    case "figure": {
      const { page: _page, captionPitch: _pitch, caption, ...rest } = bare;
      return {
        ...rest,
        ...(caption ? { caption: withNotes(caption) } : {}),
        body: bare.body.map(restyled),
      };
    }
    default:
      return bare;
  }
}

const isQuote = (block: Block | undefined) =>
  block?.type === "paragraph" && block.quote === true;

const standsApart = (block: Block | undefined) =>
  block?.type === "figure" ||
  block?.type === "table" ||
  block?.type === "math-block" ||
  block?.type === "code-block";

/**
 * The text and the contents before it. Page numbers start with the text, at
 * 1 on a page of its own.
 */
function formatText(blocks: readonly Block[], afterTitle: boolean): Block[] {
  const out: Block[] = [];
  let numbered = false;
  // Whether a list of abbreviations or the like, before the text, goes on
  let listing = false;
  let broken: Extract<Block, { type: "page-break" }> | undefined;
  // Whether the bibliography is behind: what follows is no chapter
  let sources = false;
  blocks.forEach((block, index) => {
    if (block.type === "page-break") {
      broken = { ...broken, ...block };
      return;
    }
    const before = out.at(-1);
    if (block.type === "heading") listing = isApparatus(block);
    const contents =
      listing ||
      block.type === "outline" ||
      (block.type === "heading" && blocks[index + 1]?.type === "outline");
    const page = broken?.page ? { page: pageOf(broken.page) } : {};
    if (!numbered && !contents && block.type !== "spacing") {
      if (before || afterTitle)
        out.push({
          type: "page-break",
          startsFurniture: true,
          number: 1,
          ...page,
        });
      numbered = true;
    } else if (
      broken?.page ||
      (before && isApparatus(block)) ||
      (broken && (block.type !== "heading" || sources))
    )
      out.push({ type: "page-break", ...page });
    else if (
      standsApart(before) ||
      standsApart(block) ||
      isQuote(before) !== isQuote(block)
    )
      out.push(GAP);
    broken = undefined;
    sources ||= block.type === "bibliography";
    out.push(restyled(block));
  });
  return out;
}

/**
 * The title page keeps the sizes and the places the author gave its lines.
 * Typst measured them from line to line, `size` points high.
 */
function titlePageOf(blocks: readonly Block[], size: number): Block[] {
  const out: Block[] = [];
  for (const block of blocks) {
    const { gapBefore, fromTop: _top, ...bare } = block;
    if (gapBefore !== undefined) {
      while (out.at(-1)?.type === "spacing") out.pop();
      const pitch = (block.type === "paragraph" && block.pitch) || size * 1.2;
      if (gapBefore > pitch)
        out.push({ type: "spacing", size: gapBefore - pitch });
    }
    if (bare.type !== "paragraph") {
      out.push(restyled(bare));
      continue;
    }
    const { pitch: _pitch, leading: _leading, content, ...rest } = bare;
    out.push({
      ...rest,
      firstLineIndent: rest.firstLineIndent ?? 0,
      lineSpacing: 1,
      content: [{ type: "styled", style: { size }, content }],
    });
  }
  return out;
}

function format(document: IrDocument): IrDocument {
  const { blocks, style, header, footer: _footer, ...rest } = document;
  const start = blocks.findIndex(
    ({ type }) =>
      type === "heading" || type === "outline" || type === "bibliography",
  );
  const title = blocks
    .slice(0, Math.max(start, 0))
    .filter(({ type }, index, all) => type !== "page-break" || all[index + 1]);
  const guided = styleOf(style);
  return {
    ...rest,
    style: {
      ...guided,
      ...(title.length > 0
        ? { firstPage: style?.firstPage ?? style?.page ?? guided.page! }
        : {}),
    },
    // The number is the page's, in the font of the text
    footer: { rest: { content: [{ type: "page-number" }], align: "center" } },
    ...(header && !JSON.stringify(header).includes('"page-number"')
      ? { header }
      : {}),
    blocks: [
      ...titlePageOf(title, style?.body?.size ?? SIZE),
      ...(title.length > 0
        ? [{ type: "page-break" as const, page: guided.page! }]
        : []),
      ...formatText(blocks.slice(Math.max(start, 0)), title.length > 0),
    ],
  };
}

export const koelnGeschichteProfile: Profile = {
  name: "koeln-geschichte",
  description:
    "Term papers and theses in modern history, University of Cologne",
  transforms: [format],
};
