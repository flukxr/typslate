import type { Block } from "@typslate/core";

/** Word keeps at most this many characters of a bookmark name. */
const MAX_NAME = 40;

/**
 * Bookmark names for the labelled headings, figures and equations, by label.
 *
 * Word takes only letters, digits and underscores in a bookmark name, so a
 * label such as `fig:схема` cannot be used as it is. A name starting with an
 * underscore is hidden, as Word's own `_Ref` bookmarks for cross-references
 * are. The counter keeps names unique; the rest of the label stays for
 * whoever reads the XML.
 */
export function anchorsOf(blocks: readonly Block[]): Map<string, string> {
  const anchors = new Map<string, string>();
  const visit = (block: Block): void => {
    switch (block.type) {
      case "heading":
      case "math-block":
        add(block.label);
        break;
      case "figure":
        add(block.label);
        block.body.forEach(visit);
        break;
      case "list":
        block.items.forEach((item) => item.forEach(visit));
        break;
      case "table":
        block.rows.forEach((row) =>
          row.forEach((cell) => cell.content.forEach(visit)),
        );
        break;
      default:
        break;
    }
  };
  const add = (label: string | undefined): void => {
    // Typst refuses a reference to a label used twice, so the first is kept
    if (label === undefined || anchors.has(label)) return;
    const name = `_Ref${anchors.size + 1}_${label.replace(/[^A-Za-z0-9]+/g, "_")}`;
    anchors.set(label, name.slice(0, MAX_NAME).replace(/_+$/, ""));
  };
  blocks.forEach(visit);
  return anchors;
}
