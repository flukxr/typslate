/** Empty lines and page breaks between blocks. */
import type { Block } from "@typslate/core";
import type { Guide } from "./guide.js";
import { isSpace } from "./kinds.js";

/** Whether a block starts a page by itself. */
export const startsPage = (block: Block | undefined) =>
  block?.type === "outline" ||
  block?.type === "bibliography" ||
  (block?.type === "heading" &&
    block.level === 1 &&
    block.style?.startsPage !== false);

/**
 * The blocks with one empty line where two met, and without those at the
 * end of a page, those a heading has space for and breaks it makes itself.
 */
export function tidy(
  blocks: readonly Block[],
  { blankLine, headings }: Guide,
): Block[] {
  const hasSpace = (block: Block | undefined) =>
    headings.sharedSpace && block?.type === "heading";
  const out: Block[] = [];
  for (const block of blocks) {
    const last = () => out.at(-1);
    if (block === blankLine && (last() === blankLine || hasSpace(last())))
      continue;
    const breaks = block.type === "page-break" || startsPage(block);
    if (breaks || hasSpace(block)) while (last() === blankLine) out.pop();
    if (breaks) {
      const before = last();
      if (before?.type === "page-break" && !before.startsFurniture) out.pop();
      // A break right after the section's own would leave a page empty
      else if (block.type === "page-break" && before?.type === "page-break")
        continue;
    }
    out.push(block);
  }
  while (out.at(-1) !== undefined && isSpace(out.at(-1)!)) out.pop();
  return out;
}
