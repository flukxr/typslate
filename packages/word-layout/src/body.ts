/** The blocks of a document's body, as places in its XML. */

/** A paragraph or a table; `start` and `end` are offsets in the XML. */
export interface BodyBlock {
  readonly kind: "p" | "tbl";
  readonly start: number;
  readonly end: number;
}

const TAG = /<(\/?)w:(\w+)(?=[\s/>])[^>]*?(\/?)>/g;

/**
 * The paragraphs and tables of the body in order, those inside content
 * controls too, as the layout model counts them: a paragraph in a frame is
 * not among them, since it takes no room in the text.
 */
export function bodyBlocks(xml: string): BodyBlock[] {
  const out: BodyBlock[] = [];
  let open: { kind: "p" | "tbl"; start: number; depth: number } | undefined;
  const close = (kind: "p" | "tbl", start: number, end: number) => {
    if (
      kind === "p" &&
      propertiesOf(xml.slice(start, end)).includes("<w:framePr")
    )
      return;
    out.push({ kind, start, end });
  };
  for (const tag of xml.matchAll(TAG)) {
    const [whole, closing, name, empty] = tag;
    if (name !== "p" && name !== "tbl") continue;
    const end = tag.index + whole.length;
    if (!open) {
      if (empty) close(name, tag.index, end);
      else if (!closing) open = { kind: name, start: tag.index, depth: 1 };
    } else if (name === open.kind && !empty) {
      open.depth += closing ? -1 : 1;
      if (open.depth > 0) continue;
      close(open.kind, open.start, end);
      open = undefined;
    }
  }
  return out;
}

/** The properties of a paragraph, without those of its mark. */
function propertiesOf(paragraph: string): string {
  const found = /^<w:p(?:\s[^>]*)?><w:pPr>([\s\S]*?)<\/w:pPr>/.exec(paragraph);
  return (found?.[1] ?? "").replace(/<w:rPr>[\s\S]*$/, "");
}

/**
 * The font size, in points, of a paragraph that is one empty line of text,
 * such as a style puts around figures. An empty paragraph of an exact height
 * is not one: it stands for space the author set.
 */
export function emptyLineSize(paragraph: string): number | undefined {
  if (/<w:r[\s>]|<w:sectPr|<w:bookmarkStart|<w:hyperlink|<m:/.test(paragraph))
    return undefined;
  const properties = propertiesOf(paragraph);
  if (!/<w:spacing\b[^>]*w:line="240"[^>]*w:lineRule="auto"/.test(properties))
    return undefined;
  const size = /<w:sz w:val="(\d+)"/.exec(paragraph)?.[1];
  return size === undefined ? undefined : Number(size) / 2;
}

/** Whether a paragraph ends the page, or the section, by itself. */
export const breaksPage = (paragraph: string) =>
  /<w:br\b[^>]*w:type="page"|<w:sectPr\b/.test(paragraph);

/** What follows `w:spacing` in a paragraph's properties (`CT_PPr`). */
const FOLLOWING =
  /<w:(?:ind|contextualSpacing|mirrorIndents|suppressOverlap|jc|textDirection|textAlignment|textboxTightWrap|outlineLvl|divId|cnfStyle|rPr|sectPr|pPrChange)\b/;

/** The paragraph with `points` added to the space on that side of it. */
export function withSpace(
  paragraph: string,
  side: "before" | "after",
  points: number,
): string {
  const start = /^<w:p(?:\s[^>]*|\/)?>/.exec(paragraph)?.[0];
  if (start === undefined) return paragraph;
  if (start.endsWith("/>"))
    return withSpace(`${start.slice(0, -2)}></w:p>`, side, points);
  if (!paragraph.startsWith("<w:pPr>", start.length))
    return withSpace(
      `${start}<w:pPr></w:pPr>${paragraph.slice(start.length).replace(/^<w:pPr\/>/, "")}`,
      side,
      points,
    );
  const added = Math.round(points * 20);
  const own = propertiesOf(paragraph);
  const at = start.length + "<w:pPr>".length;
  const rest = paragraph.slice(at + own.length);
  const spacing = /<w:spacing\b[^>]*\/>/.exec(own)?.[0];
  if (spacing === undefined) {
    const next = own.search(FOLLOWING);
    const index = next < 0 ? own.length : next;
    return `${paragraph.slice(0, at)}${own.slice(0, index)}<w:spacing w:${side}="${added}"/>${own.slice(index)}${rest}`;
  }
  const set = new RegExp(`w:${side}="(\\d+)"`);
  const now = set.exec(spacing)?.[1];
  const changed =
    now === undefined
      ? spacing.replace("/>", ` w:${side}="${added}"/>`)
      : spacing.replace(set, `w:${side}="${Number(now) + added}"`);
  return `${paragraph.slice(0, at)}${own.replace(spacing, changed)}${rest}`;
}
