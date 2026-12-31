import type { Block, Inline, Ref } from "@typslate/core";

/** The inlines' text, without footnotes. */
export function textOf(inlines: readonly Inline[]): string {
  return inlines
    .map((inline) => {
      switch (inline.type) {
        case "text":
        case "code":
          return inline.text;
        case "strong":
        case "emph":
        case "styled":
        case "link":
          return textOf(inline.content);
        case "ref":
          return inline.text ?? "";
        case "math":
          return inline.math.text;
        case "line-break":
        case "fill":
          return " ";
        case "footnote":
        case "page-number":
        case "running-heading":
          return "";
      }
    })
    .join("");
}

/** The inlines with `change` made to each piece of text. */
export function mapText(
  inlines: readonly Inline[],
  change: (text: string) => string,
): Inline[] {
  return inlines.map((inline): Inline => {
    if (inline.type === "text") return { ...inline, text: change(inline.text) };
    if ("content" in inline && inline.type !== "footnote")
      return { ...inline, content: mapText(inline.content, change) } as Inline;
    return inline;
  });
}

/**
 * Text in the font and colour of the text around it: bold, italics and
 * scripts stay.
 */
export function plainLook(inlines: readonly Inline[]): Inline[] {
  return inlines.flatMap((inline): Inline[] => {
    if (inline.type === "styled") {
      const { bold, italic, script } = inline.style;
      const content = plainLook(inline.content);
      return bold || italic || script
        ? [
            {
              type: "styled",
              style: {
                ...(bold ? { bold } : {}),
                ...(italic ? { italic } : {}),
                ...(script ? { script } : {}),
              },
              content,
            },
          ]
        : content;
    }
    if ("content" in inline)
      return [{ ...inline, content: plainLook(inline.content) } as Inline];
    return [inline];
  });
}

/** Text with no look of its own, as in headings, but for its scripts. */
export function unmarked(inlines: readonly Inline[]): Inline[] {
  return inlines.flatMap((inline): Inline[] => {
    if (inline.type === "styled" && inline.style.script)
      return [
        {
          ...inline,
          style: { script: inline.style.script },
          content: unmarked(inline.content),
        },
      ];
    return inline.type === "styled" ||
      inline.type === "strong" ||
      inline.type === "emph"
      ? unmarked(inline.content)
      : [inline];
  });
}

/** Ends of text whose full stop belongs to an abbreviation. */
const ABBREVIATED = /(^|[\s\u00a0.])(т\.\s?[дпек]|г|гг|др|пр|л|с|шт)\.$/i;

/** The inlines without the full stop at the end. */
export function withoutStop(inlines: readonly Inline[]): Inline[] {
  const last = inlines.at(-1);
  if (!last) return [];
  const head = inlines.slice(0, -1);
  if (last.type === "text") {
    const text = last.text.trimEnd();
    const stops = text.endsWith(".") && !text.endsWith("..");
    return [
      ...head,
      {
        ...last,
        text: stops && !ABBREVIATED.test(text) ? text.slice(0, -1) : text,
      },
    ];
  }
  if ("content" in last && last.type !== "footnote")
    return [...head, { ...last, content: withoutStop(last.content) } as Inline];
  return [...inlines];
}

/** The inlines without the first `length` characters of their text. */
export function withoutStart(
  inlines: readonly Inline[],
  length: number,
): Inline[] {
  let left = length;
  const visit = (items: readonly Inline[]): Inline[] =>
    items.map((inline): Inline => {
      if (left <= 0) return inline;
      if (inline.type === "text") {
        const text = inline.text.slice(left);
        left -= inline.text.length;
        return { ...inline, text };
      }
      if ("content" in inline && inline.type !== "footnote")
        return { ...inline, content: visit(inline.content) } as Inline;
      left -= textOf([inline]).length;
      return inline;
    });
  return visit(inlines);
}

/**
 * The blocks with each reference replaced by what `change` makes of it and
 * the text before it in its paragraph.
 */
export function mapRefs(
  blocks: readonly Block[],
  change: (ref: Ref, before: string) => Ref,
): Block[] {
  const inlines = (items: readonly Inline[]): Inline[] => {
    let before = "";
    const visit = (list: readonly Inline[]): Inline[] =>
      list.map((inline): Inline => {
        if (inline.type === "footnote")
          return { ...inline, content: inlines(inline.content) };
        if ("content" in inline)
          return { ...inline, content: visit(inline.content) } as Inline;
        const changed = inline.type === "ref" ? change(inline, before) : inline;
        before += textOf([changed]);
        return changed;
      });
    return visit(items);
  };
  const block = (item: Block): Block => {
    switch (item.type) {
      case "heading":
      case "paragraph":
        return { ...item, content: inlines(item.content) };
      case "figure":
        return {
          ...item,
          body: item.body.map(block),
          ...(item.caption ? { caption: inlines(item.caption) } : {}),
        };
      case "list":
        return { ...item, items: item.items.map((part) => part.map(block)) };
      case "table":
        return {
          ...item,
          rows: item.rows.map((row) =>
            row.map((cell) => ({ ...cell, content: cell.content.map(block) })),
          ),
        };
      default:
        return item;
    }
  };
  return blocks.map(block);
}
