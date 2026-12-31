/** What Typst prints in front of a caption's own text. */
import { contentText } from "../nodes.js";
import type { PagedElement } from "./tree.js";

/**
 * How many characters at the start of the text of a caption are the name of
 * its figure, the number and the separator.
 */
export function prefixOf({ node }: PagedElement, text: string): number {
  const { supplement, separator } = node?.fields ?? {};
  const [name, stop] = [contentText(supplement), contentText(separator)];
  const at = text.indexOf(stop, name.length);
  const isNumbered =
    name !== "" &&
    stop.trim() !== "" &&
    text.startsWith(name) &&
    /^\s*[\p{L}\p{N}.–-]{1,12}$/u.test(text.slice(name.length, at));
  return isNumbered ? at + stop.length : 0;
}
