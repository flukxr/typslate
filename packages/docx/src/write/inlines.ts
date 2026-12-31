/** Text and what is in it. */
import {
  ExternalHyperlink,
  FootnoteReferenceRun,
  ImportedXmlComponent,
  InternalHyperlink,
  PageNumber,
  SimpleField,
  Paragraph,
  TextRun,
  type ParagraphChild,
} from "docx";
import type { Inline, ListedIn } from "@typslate/core";
import { ommlOf } from "../math.js";
import { FOOTNOTE_STYLE, optional, visible } from "../style.js";
import { lineOf } from "./line-height.js";
import { DocxState, type RunStyle } from "./state.js";

export function writeInlines(
  state: DocxState,
  inlines: readonly Inline[],
  style: RunStyle,
): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  for (const inline of inlines) {
    switch (inline.type) {
      case "text":
        out.push(new TextRun({ text: inline.text, ...style }));
        break;
      case "strong":
        out.push(
          ...writeInlines(state, inline.content, { ...style, bold: true }),
        );
        break;
      case "emph":
        out.push(
          ...writeInlines(state, inline.content, { ...style, italics: true }),
        );
        break;
      case "styled": {
        const own = inline.style;
        out.push(
          ...writeInlines(state, inline.content, {
            ...style,
            ...(own.bold ? { bold: true } : {}),
            ...(own.italic ? { italics: true } : {}),
            ...(own.size !== undefined
              ? { size: Math.round(own.size * 2) }
              : {}),
            ...optional(
              "color",
              state.onFill ? own.color : visible(own.color, own.size),
            ),
            ...scriptOf(own.script),
          }),
        );
        break;
      }
      case "code":
        out.push(new TextRun({ text: inline.text, ...style, ...state.code }));
        break;
      case "link": {
        const { url } = inline;
        const anchor = url.startsWith("#")
          ? state.anchors.get(url.slice(1))
          : undefined;
        const leads = anchor !== undefined || !/^(#|$)/.test(url);
        const children = scriptsOf(inline.content).map(
          ({ text, script }) =>
            new TextRun({
              text,
              ...style,
              ...scriptOf(script),
              // In a heading the page headers print, its style names it
              ...(state.style?.plainLinks || !leads || style.style
                ? {}
                : { style: "Hyperlink" }),
            }),
        );
        if (!leads) out.push(...children);
        else if (anchor === undefined)
          out.push(new ExternalHyperlink({ link: url, children }));
        else out.push(new InternalHyperlink({ anchor, children }));
        break;
      }
      case "ref": {
        const run = new TextRun({
          text: inline.text ?? inline.target,
          ...style,
        });
        // Labels of other elements, and bibliography keys, stay plain text
        const anchor = state.anchors.get(inline.target);
        out.push(
          anchor === undefined || inline.text === ""
            ? run
            : new InternalHyperlink({ anchor, children: [run] }),
        );
        break;
      }
      case "math":
        out.push(xml(ommlOf(inline.math.expr, false)));
        break;
      case "footnote": {
        // Word drops a footnote of a footnote
        if (state.inFootnote) {
          state.context.journal?.approximated(
            "nested-footnote",
            "a footnote inside a footnote stands in it in brackets: Word has " +
              "no such footnotes",
            { element: "footnote", sample: inlineText(inline.content) },
          );
          out.push(
            ...writeInlines(
              state,
              [
                { type: "text", text: " [" },
                ...inline.content,
                { type: "text", text: "]" },
              ],
              style,
            ),
          );
          break;
        }
        const id = state.nextFootnote++;
        const line = lineOf(state, inline.content);
        state.inFootnote = true;
        const children = writeInlines(state, inline.content, {});
        state.inFootnote = false;
        state.footnotes[id] = {
          children: [
            new Paragraph({
              ...(state.style?.footnotes ? { style: FOOTNOTE_STYLE } : {}),
              ...(line ? { spacing: line } : {}),
              children,
            }),
          ],
        };
        out.push(new FootnoteReferenceRun(id));
        break;
      }
      case "line-break":
        out.push(new TextRun({ break: 1 }));
        break;
      case "fill":
        out.push(new TextRun({ text: "\t", ...style }));
        break;
      case "page-number":
        out.push(
          inline.numerals
            ? new SimpleField(
                `PAGE \\* ${inline.numerals === "i" ? "roman" : "ROMAN"}`,
                inline.numerals,
              )
            : new TextRun({
                children: [
                  inline.total ? PageNumber.TOTAL_PAGES : PageNumber.CURRENT,
                ],
                ...style,
              }),
        );
        break;
      case "running-heading":
        out.push(...state.running.field(inline));
        break;
    }
  }
  return out;
}

/** Word raises or lowers a run once: the innermost of `sub` and `super`. */
function scriptOf(
  script: "sub" | "super" | undefined,
): Pick<RunStyle, "subScript" | "superScript"> {
  if (script === undefined) return {};
  return { subScript: script === "sub", superScript: script === "super" };
}

/** The text of a link, in one piece but where part of it is a script. */
function scriptsOf(
  inlines: readonly Inline[],
): { text: string; script?: "sub" | "super" }[] {
  const out: { text: string; script?: "sub" | "super" }[] = [];
  const visit = (inline: Inline, script: "sub" | "super" | undefined) => {
    if (
      inline.type === "styled" ||
      inline.type === "strong" ||
      inline.type === "emph"
    ) {
      const own = inline.type === "styled" ? inline.style.script : undefined;
      for (const child of inline.content) visit(child, own ?? script);
      return;
    }
    const text = inlineText([inline]);
    const last = out.at(-1);
    if (last && last.script === script) last.text += text;
    else out.push({ text, ...(script ? { script } : {}) });
  };
  for (const inline of inlines) visit(inline, undefined);
  return out;
}

/** The list Word's TC fields, below, are entries of. */
export const ENTRY_LIST = "C";

/**
 * A TC field: an entry of a table of contents that stands for a heading in
 * place of its own text. It prints nothing where it is.
 */
export function entryOf(entry: ListedIn) {
  const text = entry.text
    .replace(/[\\"]/g, "\\$&")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;");
  // Word shows the field where it is set to show hidden text: a point high,
  // it takes no room there. Marked as hidden, it would be left out of the
  // table
  const run = (inner: string) =>
    xml(
      `<w:r><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr>${inner}</w:r>`,
    );
  return [
    run('<w:fldChar w:fldCharType="begin"/>'),
    run(
      `<w:instrText xml:space="preserve"> TC "${text}" \\f ${entry.list} \\l "${entry.level}" </w:instrText>`,
    ),
    run('<w:fldChar w:fldCharType="end"/>'),
  ];
}

/** Ready-made WordprocessingML, such as a formula, as a paragraph child. */
export function xml(markup: string): ParagraphChild {
  return ImportedXmlComponent.fromXmlString(
    markup,
  ) as unknown as ParagraphChild;
}

export function inlineText(inlines: readonly Inline[]): string {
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
        case "footnote":
          return inlineText(inline.content);
        case "ref":
          return inline.text ?? inline.target;
        case "math":
          return inline.math.text;
        case "line-break":
          return "\n";
        case "fill":
          return " ";
        case "page-number":
        case "running-heading":
          return "";
      }
    })
    .join("");
}
