/** Blocks that take little reading. */
import type { Block } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { trackOf } from "../layout.js";
import { formulaOf } from "../formulas.js";
import { stringField, labelName } from "../nodes.js";
import { matching, type ReadState } from "../state.js";
import { lineAt } from "./lines.js";
import { mostCommon } from "../printed/looks.js";
import { BlockStream } from "./stream.js";

/** Vertical space, `v(..)`. */
export function readSpace(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const size = state.spacings.get(node);
  if (size !== undefined)
    blocks.push({
      type: "spacing",
      size,
      ...(trackOf(node.fields.amount)?.kind === "fr"
        ? { fill: true as const }
        : {}),
    });
}

/** A raw block. */
export function readCode(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const lang = stringField(node, "lang");
  const laid = state.raws.take(() => true);
  const text = stringField(node, "text") ?? "";
  // Lines that were not found are most likely as far apart as other code's
  const pitch =
    laid?.pitch ??
    state.pitches.get(node) ??
    (text.includes("\n") ? mostCommon([...state.pitches.values()]) : undefined);
  const block: Block = {
    type: "code-block",
    text,
    ...(lang ? { lang } : {}),
    ...(pitch !== undefined ? { pitch } : {}),
    ...(laid?.frame !== undefined ? { frame: laid.frame } : {}),
    ...(laid?.fill !== undefined
      ? { background: laid.fill?.slice(1).toLowerCase() ?? "none" }
      : {}),
  };
  blocks.push(block);
  // Its text is not read piece by piece: the layout tells where it is
  const first = laid?.first && lineAt(state, laid.first);
  const last = laid?.last && lineAt(state, laid.last);
  if (last) state.extents.set(block, { ...(first ? { first } : {}), last });
}

/** An equation on a line of its own. */
export function readEquation(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const label = labelName(node.label);
  const number = numberOf(state, label);
  blocks.push({
    type: "math-block",
    math: formulaOf(state, node),
    ...(number ? { number } : {}),
    ...(label ? { label } : {}),
  });
}

/**
 * The number an equation was printed with. A package may print another one in
 * its place, labelled after it with a prefix, as i-figured does (`eq:sum` for
 * `sum`): the number is that one's. It is never given to an equation without
 * a label, which was not printed with it.
 */
function numberOf(
  state: ReadState,
  label: string | undefined,
): string | undefined {
  const own = state.equations.take(matching(label, (item) => !item.label));
  if (own?.number || !label) return own?.number;
  return state.equations.take((item) => !!item.label?.endsWith(`:${label}`))
    ?.number;
}

/** A page break. */
export function readPageBreak(out: BlockStream, node: RawNode): void {
  const { state, blocks } = out;
  const pageBreak: Block = { type: "page-break" };
  if (node.fields.weak === true) state.weakBreaks.add(pageBreak);
  blocks.push(pageBreak);
}
