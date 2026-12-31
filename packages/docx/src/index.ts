import { Document, Footer, Header, Packer } from "docx";
import type { Writer } from "@typslate/core";
import { anchorsOf } from "./anchors.js";
import { Contents, listsByOwnText, mainContentsOf } from "./contents.js";
import { needsUpdate, tocPages } from "./pages.js";
import { nameStylesApart } from "./figure-lists.js";
import { suppressHyphens } from "./hyphenation.js";
import { pageOf, stylesOf } from "./style.js";
import { unhyphenatedStyles } from "./heading-style.js";
import { figureGapsOf, measuredStyle } from "./measured.js";
import { captionStylesOf, figureKinds } from "./write/figures.js";
import { writeFurniture } from "./write/furniture.js";
import { RunningHeadings } from "./write/running-headings.js";
import { UNLISTED_HEADING_STYLES } from "./write/headings.js";
import { inlineText } from "./write/inlines.js";
import { numberingOf } from "./write/lists.js";
import { sectionsOf, writeSection } from "./write/sections.js";
import { DocxState, type DocxBlock } from "./write/state.js";

/** Word document. This is the main writer; others prove the contract. */
export const docxWriter: Writer = {
  name: "docx",
  extension: "docx",
  async write(document, context) {
    // Space around paragraphs and headings as Typst printed it
    const style = measuredStyle(document.style, document.blocks);
    const contents = new Contents(document.blocks, (block) =>
      block.type === "heading"
        ? inlineText(block.content)
        : block.type === "bibliography"
          ? inlineText(block.title ?? [])
          : "",
    );
    const state = new DocxState(
      context,
      style,
      anchorsOf(document.blocks),
      figureKinds(document.blocks),
      listsByOwnText(document.blocks),
      contents,
      figureGapsOf(document.blocks),
      new RunningHeadings(document),
    );
    const parts = sectionsOf(document);
    const written: DocxBlock[][] = [];
    for (const { page, blocks } of parts)
      written.push(await writeSection(state, page, blocks));
    const header = writeFurniture(state, document.header, Header);
    const footer = writeFurniture(state, document.footer, Footer);
    // A title page often prints its own footer, or none
    const titlePage =
      document.header?.first !== undefined ||
      document.footer?.first !== undefined;
    // Sections after the one that first prints them take them over
    const furnished = parts.findIndex((part) => part.startsFurniture);
    const sections = parts.map((part, index) => {
      const page = pageOf(style, part.page);
      const own = index === furnished;
      const count =
        part.number !== undefined
          ? { pageNumbers: { start: part.number } }
          : undefined;
      const properties = {
        ...(page || count ? { page: { ...page, ...count } } : {}),
        ...(own && titlePage ? { titlePage } : {}),
      };
      return {
        ...(Object.keys(properties).length > 0 ? { properties } : {}),
        ...(own && header ? { headers: header } : {}),
        ...(own && footer ? { footers: footer } : {}),
        children: written[index]!,
      };
    });
    const docx = new Document({
      styles: stylesOf(
        style,
        [...UNLISTED_HEADING_STYLES, ...captionStylesOf(document.blocks)],
        mainContentsOf(document.blocks),
        state.running.styles,
      ),
      numbering: {
        config: [...numberingOf(style), ...state.numberings.config],
      },
      compatibility: {
        // Typst does not stretch a justified line that a line break ends
        doNotExpandShiftReturn: true,
        // Word adds the space after a paragraph to that before the next, as
        // counted on here, rather than keeping the larger of the two
        doNotUseHTMLParagraphAutoSpacing: true,
      },
      // Typst breaks words at line ends; Word does so only when told to
      ...(style?.body?.hyphenate
        ? { hyphenation: { autoHyphenation: true } }
        : {}),
      footnotes: state.footnotes,
      pageNumbers: tocPages(document.blocks, contents),
      // Word asks to fill in what is not known here when it opens the file
      ...(needsUpdate(document.blocks, contents)
        ? { features: { updateFields: true } }
        : {}),
      sections,
    });
    const plain = new Uint8Array(await Packer.toBuffer(docx));
    const packed = document.blocks.some(
      (block) => block.type === "outline" && block.figures,
    )
      ? nameStylesApart(plain)
      : plain;
    // Headings Typst does not hyphenate, in a document it does
    return style?.body?.hyphenate
      ? suppressHyphens(packed, unhyphenatedStyles(style))
      : packed;
  },
};
