/** What is kept while a thesis is formatted. */
import type {
  Block,
  Heading,
  Inline,
  IrDocument,
  Journal,
  ParagraphStyle,
} from "@typslate/core";
import { textOf, withoutStart } from "./inlines.js";
import type { Guide, Part } from "./guide.js";
import { headingStyle } from "./headings.js";
import { eachChild, isNumbered, kindOf, type Of } from "./kinds.js";
import { APPENDIX, APPENDIX_NUMBER, optional } from "./names.js";
import { renumbered } from "./references.js";
import { WORDS, type Word } from "./words.js";

/** What a label stands for: the word for it and its number, if it has one. */
interface Target {
  readonly word: Word | string;
  readonly number?: string;
}

export class Thesis {
  /** Size of the text, and the room between the margins. */
  readonly textSize: number;
  readonly textWidth: number;
  readonly textHeight: number;
  /** What Typst laid the text out with. */
  readonly source: ParagraphStyle;
  readonly out: Block[] = [];
  readonly targets = new Map<string, Target>();

  /** Whether the author numbers headings and formulas: those without stay so. */
  readonly headingsNumbered: boolean;
  readonly formulasNumbered: boolean;
  /** How many of each kind there are; the only one may go without a number. */
  readonly totals = new Map<string, number>();

  part: Part | undefined;
  chapter = 0;
  /** Number of the chapter, or letter of the appendix, being written. */
  prefix: string | undefined;
  appendices = 0;
  /** Set after the list of sources, where only appendices are left. */
  sourcesDone = false;
  sections: number[] = [];
  /** How many cells hold what is being formatted, one in another. */
  cells = 0;
  /** Whether the paragraph above explains a symbol of a formula. */
  explaining = false;
  /** Numbers within the chapter or appendix, and through the work. */
  readonly counts = new Map<string, number>();
  readonly through = new Map<string, number>();

  constructor(
    readonly guide: Guide,
    readonly document: IrDocument,
    readonly journal: Journal | undefined,
  ) {
    const { page, body } = guide.style;
    this.textSize = body.size;
    this.textWidth = page.width - page.margin.left - page.margin.right;
    this.textHeight = page.height - page.margin.top - page.margin.bottom;
    this.source = document.style?.body ?? {};
    let headings = false;
    let formulas = false;
    const count = (kind: string) =>
      this.totals.set(kind, (this.totals.get(kind) ?? 0) + 1);
    const visit = (block: Block, inFigure: boolean) => {
      if (block.type === "heading") headings ||= block.number !== undefined;
      if (block.type === "math-block") formulas ||= block.number !== undefined;
      if (block.type === "figure" && !inFigure && isNumbered(block))
        count(kindOf(block));
      eachChild(block, (child) =>
        visit(child, inFigure || block.type === "figure"),
      );
    };
    document.blocks.forEach((block) => visit(block, false));
    this.headingsNumbered = headings;
    this.formulasNumbered = formulas;
    const countFormulas = (block: Block) => {
      if (block.type === "math-block" && this.isFormulaNumbered(block))
        count("formula");
      eachChild(block, countFormulas);
    };
    document.blocks.forEach(countFormulas);
  }

  // ------------------------------------------------------------- Headings

  isAppendix(heading: Heading, part: Part | undefined): boolean {
    return (
      heading.level === 1 &&
      part === undefined &&
      (this.sourcesDone ||
        APPENDIX.test(textOf(heading.content).trim()) ||
        (heading.number !== undefined && APPENDIX_NUMBER.test(heading.number)))
    );
  }

  push(
    block: Heading,
    title: readonly Inline[],
    number: string | undefined,
    options: { listed: boolean; style?: Heading["style"] },
  ) {
    // A number typed by hand would be printed twice
    const typed = number === undefined ? undefined : `${number} `;
    const written = textOf(title).replace(/^([\d.]+\d)\.\s/, "$1 ");
    const content =
      typed !== undefined && written.startsWith(typed)
        ? withoutStart(title, textOf(title).indexOf(" ") + 1)
        : title;
    renumbered(this, "heading", block.number, number, textOf(content));
    this.target(block.label, { word: WORDS.heading, ...optional(number) });
    const full = [number, textOf(content)].filter(Boolean).join(" ");
    const shared =
      this.guide.headings.sharedSpace && this.out.at(-1)?.type === "heading";
    this.out.push({
      type: "heading",
      level: block.level,
      content,
      ...optional(number),
      ...(block.label !== undefined ? { label: block.label } : {}),
      ...(options.listed ? {} : { outlined: false as const }),
      ...(block.listedIn
        ? {
            listedIn: block.listedIn.map((entry) => ({ ...entry, text: full })),
          }
        : {}),
      ...headingStyle(this, full, content, {
        ...options.style,
        ...(shared ? { above: 0 } : {}),
      }),
    });
  }

  startSection(prefix: string | undefined) {
    this.prefix = prefix;
    this.sections = [];
    this.counts.clear();
  }

  isHeadingNumbered(heading: Heading): boolean {
    return !this.headingsNumbered || heading.number !== undefined;
  }

  isFormulaNumbered(block: Of<"math-block">): boolean {
    return !this.formulasNumbered || block.number !== undefined;
  }

  /**
   * The next number of a kind: within its chapter or appendix, or through the
   * work, as outside of chapters. None where the guide leaves the only one so.
   */
  count(kind: string): string | undefined {
    const { numberedByChapter, soleUnnumbered } = this.guide;
    if (soleUnnumbered.includes(kind) && this.totals.get(kind) === 1)
      return undefined;
    const inSection =
      this.prefix !== undefined && (numberedByChapter || this.appendices > 0);
    const counts = inSection ? this.counts : this.through;
    const number = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, number);
    return inSection ? `${this.prefix}.${number}` : String(number);
  }

  // ---------------------------------------------------------- References

  target(label: string | undefined, target: Target) {
    if (label !== undefined && !this.targets.has(label))
      this.targets.set(label, target);
  }
}
