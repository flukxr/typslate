/** The heading a page is under, as a field in its header or footer. */
import { SimpleField } from "docx";
import type { IrDocument, RunningHeading } from "@typslate/core";
import { inlineText } from "./inlines.js";

/**
 * What the headers and footers of a document print of its headings. Word's
 * field finds a heading by the style of its text. That of the paragraph would
 * give the number with the text, so each has a character style of its own
 * where it is printed.
 */
export class RunningHeadings {
  private readonly parts: ReadonlySet<string>;

  constructor(private readonly document: IrDocument) {
    const { header, footer } = document;
    const lines = [header?.rest, header?.first, footer?.rest, footer?.first];
    this.parts = new Set(
      lines
        .flatMap((line) => line?.content ?? [])
        .flatMap((inline) =>
          inline.type === "running-heading"
            ? [partOf(inline.level, inline.number)]
            : [],
        ),
    );
  }

  /** The style of the text or the number of a heading that is printed. */
  styleOf(
    level: number,
    number?: true,
  ): { readonly style: string } | undefined {
    const part = partOf(level, number);
    return this.parts.has(part) ? { style: idOf(part) } : undefined;
  }

  get styles() {
    return [...this.parts].map((part) => ({
      id: idOf(part),
      name: part,
      basedOn: "DefaultParagraphFont",
    }));
  }

  /**
   * The field, with what the first heading gives until Word updates it. None
   * where no heading has such a part: Word would print an error.
   */
  field({ level, number, upper }: RunningHeading): SimpleField[] {
    const texts = this.document.blocks.flatMap((block) => {
      if (block.type !== "heading" || block.level !== level) return [];
      const text = number ? block.number : inlineText(block.content);
      return text ? [text] : [];
    });
    const [text] = texts;
    if (text === undefined) return [];
    return [
      new SimpleField(
        `STYLEREF "${partOf(level, number)}"${upper ? " \\* Upper" : ""}`,
        upper ? text.toLocaleUpperCase() : text,
      ),
    ];
  }
}

/** The name of the style of a part of the headings of a level. */
const partOf = (level: number, number?: true): string =>
  `Heading ${level} ${number ? "Number" : "Text"}`;

const idOf = (part: string): string => `Typslate${part.replaceAll(" ", "")}`;
