/** Which part of the layout each `context` and `layout` of the tree is. */
import type { Printed, PrintedContext } from "../printed.js";
import type { RawNode } from "../raw.js";
import { joinRuns } from "../paged/lines.js";
import {
  pieceOf,
  textOf,
  type Drawn,
  type PagedElement,
} from "../paged/tree.js";
import { pairsOf } from "./pairs.js";

/** What each `context` and `layout` of the tree laid out. */
export function drawnBy(
  { around, contexts: printed, lookOf }: Printed,
  drawn: readonly Drawn[],
): {
  readonly drawn: ReadonlyMap<RawNode, PagedElement>;
  /** What each printed, as the layout tells it where it does. */
  readonly contexts: ReadonlyMap<RawNode, PrintedContext>;
} {
  const nodes = [...around.keys()];
  const texts = drawn.map(({ element }) => joinRuns(textOf(element)));
  const pairs = pairsOf(
    nodes.map((node) => ({
      kind: node.kind,
      around: around.get(node)!,
      text: printed.get(node)?.text ?? "",
    })),
    drawn.map((part, index) => ({ ...part, text: texts[index]! })),
  );
  const found = new Map<RawNode, PagedElement>();
  const contexts = new Map(printed);
  for (const [node, part] of pairs) {
    const { element, lead } = drawn[part]!;
    const { joined } = printed.get(nodes[node]!) ?? {};
    found.set(nodes[node]!, element);
    contexts.set(nodes[node]!, {
      text: texts[part]!,
      ...(joined ? { joined } : {}),
      ...(lead.length > 0
        ? {
            lead: {
              text: joinRuns(lead).trim(),
              pieces: lead.map((run) => ({
                ...run,
                look: lookOf(pieceOf(run)),
              })),
            },
          }
        : {}),
    });
  }
  return { drawn: found, contexts };
}
