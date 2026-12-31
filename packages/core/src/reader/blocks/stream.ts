/** The blocks being read from a stream of nodes. */
import type { Alignment, Block } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { inlinesFromStream } from "../inlines/inlines.js";
import { normalizeInlines } from "../inlines/normalize.js";
import type { ReadState } from "../state.js";
import { extentOf, printedAlign, sideOf } from "./lines.js";
import { alignedApart, alignedWithin } from "./paragraph-settings.js";

const TRAILING = new Set(["linebreak", "space"]);

/** The blocks read so far, and the text of the paragraph being read. */
export class BlockStream {
  readonly blocks: Block[] = [];
  private pending: RawNode[] = [];

  constructor(readonly state: ReadState) {}

  /** Adds a node to the text of the paragraph being read. */
  append(node: RawNode): void {
    this.pending.push(node);
  }

  /** Adds a block read from `nodes`, noting where they were printed. */
  add(
    block: Block,
    nodes: readonly RawNode[],
    whole: "whole" | "last-only" = "whole",
  ): void {
    this.blocks.push(block);
    const extent = extentOf(this.state, nodes);
    // A break with nothing after it starts no line
    let end = nodes.length;
    while (end > 0 && TRAILING.has(nodes[end - 1]!.kind)) end--;
    const breaks = nodes
      .slice(0, end)
      .filter((node) => node.kind === "linebreak").length;
    if (extent)
      this.state.extents.set(
        block,
        whole === "whole"
          ? { ...extent, ...(breaks ? { breaks } : {}) }
          : { last: extent.last },
      );
  }

  /** Ends the paragraph being read, if any. */
  flush(): void {
    const { state, pending } = this;
    const apart = alignedApart(state, pending);
    const outer = sideOf(state.align ?? state.body?.align);
    for (const { nodes, align } of apart)
      this.paragraph(nodes, align === outer ? state.align : align);
    if (apart.length === 0)
      this.paragraph(
        pending,
        state.align === undefined
          ? printedAlign(state, pending)
          : (alignedWithin(state, pending) ?? state.align),
      );
    this.pending = [];
  }

  private paragraph(
    nodes: readonly RawNode[],
    align: Alignment | undefined,
  ): void {
    const { state } = this;
    const content = normalizeInlines(inlinesFromStream(state, nodes));
    const inset = state.inset;
    const right = state.insetRight;
    if (content.length > 0)
      this.add(
        {
          type: "paragraph",
          content,
          ...(align ? { align } : {}),
          ...(state.inQuote ? { quote: true as const } : {}),
          // Pads that cancel out, as one into the margin and one back,
          // leave the text where it was
          ...(inset && Math.abs(inset) > 0.5 ? { indentLeft: inset } : {}),
          ...(right && Math.abs(right) > 0.5 ? { indentRight: right } : {}),
        },
        nodes,
      );
  }
}
