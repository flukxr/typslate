import type { DocumentStyle, Furniture } from "../ir/types.js";
import type { PrintedText, RawNode } from "./raw.js";
import type { Around } from "./printed/around.js";
import { aroundIn } from "./printed/drawings.js";
import { furnitureOf } from "./printed/furniture.js";
import {
  baselineOf,
  lookOf,
  type Look,
  type LookPart,
} from "./printed/looks.js";
import { matchLaidOut } from "./printed/match-layout.js";
import {
  flat,
  matchTree,
  push,
  treeEvents,
  type Known,
} from "./printed/match-tree.js";
import { partsOf } from "./printed/page-text.js";
import type { PageHeading } from "./printed/running-headings.js";
import { pitchOf, spacingsOf } from "./printed/spacings.js";

/**
 * What the stream of printed text tells about the content tree: what each
 * `context` block printed, how each piece of text looks, how much space each
 * `v` took, and the page header and footer.
 *
 * This is best effort. The tree's own text is matched to the stream in
 * order, and what the stream holds between two matches where the tree has a
 * `context` block is taken as that block's output.
 */
export interface Printed {
  /** What each `context` and `layout` printed, in the order of the tree. */
  readonly contexts: ReadonlyMap<RawNode, PrintedContext>;
  /** The text of the tree around each `context` and `layout`, in its order. */
  readonly around: ReadonlyMap<RawNode, Around>;
  /** The text of the body, without headers, footers and outlines. */
  readonly text: string;
  /** How a printed piece looks, where it is set apart from body text. */
  readonly lookOf: (piece: PrintedText) => Look | undefined;
  /** How the tree's `text` nodes look, for those set apart from body text. */
  readonly looks: ReadonlyMap<RawNode, Look>;
  /**
   * The parts of the `text` nodes that do not look the same all through, as
   * where a show rule styles some of their words.
   */
  readonly parts: ReadonlyMap<RawNode, readonly LookPart[]>;
  /** The marks Typst printed for the tree's `smartquote` nodes. */
  readonly quotes: ReadonlyMap<RawNode, string>;
  /** Height in points of the tree's `v` nodes, for those that could be told. */
  readonly spacings: ReadonlyMap<RawNode, number>;
  /**
   * Distance in points between the lines of the tree's blocks of code, where
   * no layout tells it.
   */
  readonly pitches: ReadonlyMap<RawNode, number>;
  /**
   * Where the tree's `text` nodes were printed, for those matched, with
   * their place in the order Typst laid the page's text out.
   */
  readonly positions: ReadonlyMap<RawNode, Positioned>;
  /**
   * Text printed in front of a `text` node of the tree since the node
   * matched before it, or since a heading's mark: for the first text of a
   * heading, its number as a show rule writes it.
   */
  readonly prefixes: ReadonlyMap<RawNode, string>;
  /**
   * What was printed for each figure without a caption, from its supplement
   * up to the next text of the tree: its number, where a show rule prints one.
   */
  readonly labels: ReadonlyMap<RawNode, PrintedLabel>;
  /** Every line Typst set in a paragraph or heading, at its baseline. */
  readonly lines: readonly PrintedText[];
  readonly header?: Furniture;
  readonly footer?: Furniture;
  /** What pages print in place of `header` and `footer`. */
  readonly others: Readonly<Record<"header" | "footer", readonly string[]>>;
  /** Whether page numbers are not those of the pages' places in the document. */
  readonly recounted: boolean;
  /**
   * How many pages from the first print neither, when it is two or more and
   * later pages do.
   */
  readonly bare?: number;
}

/** A printed piece of text and its place in the stream. */
export interface Positioned extends PrintedText {
  readonly order: number;
  /** The piece its text ends in, where that is another and the layout tells. */
  readonly end?: PrintedText;
}

export interface PrintedLabel {
  readonly text: string;
  /** The pieces it is in, without blank ones; at least one. */
  readonly pieces: readonly {
    readonly text: string;
    readonly look: Look | undefined;
    readonly page: number;
    readonly x: number;
    readonly y: number;
    readonly width: number;
  }[];
}

/** Points by which text must be past a margin's edge to count as in it. */
const MARGIN_SLACK = 0.5;

export interface PrintedContext {
  readonly text: string;
  /** In a figure, what is printed there in front of it. */
  readonly lead?: PrintedLabel;
  /** How the text looks, when all of it looks the same. */
  readonly look?: Look;
  /** Whether a space is printed between it and the text before or after. */
  readonly apart?: { readonly before: boolean; readonly after: boolean };
  /** Set where what it printed is part of the text of the one before it. */
  readonly joined?: true;
}

/** Pieces of code printed one after another as the first with all their text. */
const whole = (pieces: readonly PrintedText[]): PrintedText => ({
  ...pieces[0]!,
  s: pieces.map(({ s }) => s ?? "").join(""),
  w: pieces.reduce((sum, { w }) => sum + (w ?? 0), 0),
});

/**
 * `laidOut` tells that `texts` come from a layout adapter: runs of text as
 * Typst set them on lines, rather than one record for each `text` node.
 */
export function printedOf(
  root: RawNode,
  texts: readonly PrintedText[],
  style: DocumentStyle | undefined,
  laidOut = false,
  told: Known = {
    replaced: () => false,
    untold: () => false,
    unseen: () => false,
  },
  /** The markers of the enums, as the probes or the layout tell them. */
  markers: ReadonlySet<string> = new Set(),
  headings: readonly PageHeading[] = [],
): Printed {
  const page = style?.page;
  const header = new Map<number, PrintedText[]>();
  const footer = new Map<number, PrintedText[]>();
  const body: PrintedText[] = [];
  const hanging = (style?.body?.size ?? 11) / 2;
  const lines: PrintedText[] = [];
  let skipped = 0;
  // The number the text of a footnote starts with is not in the tree
  let number: string | undefined;
  let code: number | undefined;
  for (const text of texts) {
    if (text.k === "t" && number !== undefined) {
      const found = text.s === number;
      number = undefined;
      if (found) continue;
    }
    if (text.k === "ln") lines.push(text);
    else if (text.k === "note") number = text.s;
    else if (text.k === "skip") skipped++;
    else if (text.k === "/skip") skipped = Math.max(skipped - 1, 0);
    else if (skipped > 0) continue;
    // Code in a line is one text of the tree, whatever colours it has
    else if (text.k === "code") code = body.length;
    else if (text.k === "/code") {
      const [first, ...rest] = body.splice(code ?? body.length);
      code = undefined;
      if (first) body.push(rest.length > 0 ? whole([first, ...rest]) : first);
    } else if (text.k !== "t") body.push(text);
    // The layout adapter tells the page's furniture itself
    else if (text.art !== undefined) {
      if (text.art === "header") push(header, text.page, text);
      else if (text.art === "footer") push(footer, text.page, text);
    } else if (laidOut) body.push(text);
    // Text at the very top of the text area records itself there, to
    // rounding, and an index in a formula hangs below the last line: only
    // text clearly in a margin is the page's furniture
    else if (page && text.y > page.height - page.margin.bottom + hanging)
      push(footer, text.page, text);
    else if (page && text.y < page.margin.top - MARGIN_SLACK)
      push(header, text.page, text);
    else body.push(text);
  }
  const headers = furnitureOf(header, headings);
  const footers = furnitureOf(footer, headings);
  const bare = Math.min(...header.keys(), ...footer.keys()) - 1;
  const events = treeEvents(root, told);
  const matched = laidOut
    ? matchLaidOut(events, body, markers)
    : matchTree(
        events,
        body,
        {
          justified: style?.body?.justify ?? false,
          left: page?.margin.left,
          right: page && page.width - page.margin.right,
        },
        markers,
      );
  const baseline = baselineOf(body, style);
  const lookIn = (node: RawNode, index: number) => {
    const cased = matched.cases.get(node);
    return lookOf(
      cased ? { ...body[index]!, [cased]: true } : body[index]!,
      baseline,
    );
  };
  return {
    text: body.map(({ s }) => s ?? "").join(" "),
    lookOf: (piece) => lookOf(piece, baseline),
    around: aroundIn(root, flat(events)),
    contexts: new Map(
      flat(events).flatMap((event) => {
        const found = "context" in event && matched.contexts[event.index];
        if (!found) return [];
        const { pieces, text, apart, joined } = found;
        const looks = new Set(
          pieces.map((piece) => JSON.stringify(lookOf(piece, baseline) ?? {})),
        );
        const look = pieces[0] && lookOf(pieces[0], baseline);
        const printed: PrintedContext = {
          text,
          ...(look && looks.size === 1 ? { look } : {}),
          ...(apart ? { apart } : {}),
          ...(joined ? { joined } : {}),
        };
        return [[event.context, printed] as const];
      }),
    ),
    looks: new Map(
      [...matched.texts].flatMap(([node, index]) => {
        const look = lookIn(node, index);
        return look ? [[node, look] as const] : [];
      }),
    ),
    parts: new Map(
      [...matched.spans].flatMap(([node, spans]) => {
        const parts = partsOf(
          String(node.fields.text),
          spans.map(({ length, owner }) => ({
            length,
            look: lookIn(node, owner),
          })),
        );
        return parts.length > 1 ? [[node, parts] as const] : [];
      }),
    ),
    quotes: matched.quotes,
    spacings: spacingsOf(matched.spacings, body, style),
    pitches: new Map(
      [...matched.codes].flatMap(([node, pieces]) => {
        const pitch = pitchOf(pieces);
        return pitch === undefined ? [] : [[node, pitch] as const];
      }),
    ),
    positions: new Map(
      [...matched.texts].map(
        ([node, index]) =>
          [
            node,
            {
              ...body[index]!,
              order: index,
              ...(matched.ends.has(node)
                ? { end: body[matched.ends.get(node)!]! }
                : {}),
            },
          ] as const,
      ),
    ),
    prefixes: matched.prefixes,
    labels: new Map(
      [...matched.labels].map(([node, { text, pieces }]) => [
        node,
        {
          text,
          pieces: pieces
            .filter((piece) => piece.s?.trim())
            .map((piece) => ({
              text: piece.s!,
              look: lookOf(piece, baseline),
              page: piece.page,
              x: piece.x,
              y: piece.y,
              width: piece.w ?? 0,
            })),
        },
      ]),
    ),
    lines,
    ...(headers.furniture ? { header: headers.furniture } : {}),
    ...(footers.furniture ? { footer: footers.furniture } : {}),
    others: { header: headers.others, footer: footers.others },
    recounted: headers.recounted || footers.recounted,
    ...(Number.isFinite(bare) && bare >= 2 ? { bare } : {}),
  };
}
