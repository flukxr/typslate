/** Bibliographies as Typst formatted them. */
import type { Inline } from "../ir/types.js";
import type { Probe } from "./raw.js";
import { normalizeInlines } from "./inlines/normalize.js";
import type { FormattedBibliography } from "./state.js";

/**
 * Splits a bibliography's records into its title and entries. Numbered
 * styles lay entries out as grid rows (label cell, entry cell); other styles
 * as one block per entry.
 */
export function bibliographyOf(
  records: readonly Probe[],
): FormattedBibliography {
  let title: Inline[] | undefined;
  const entries: { prefix?: string; content: Inline[] }[] = [];
  const byCells = records.some((record) => record.k === "cell");
  /** Open link/emph/strong spans of the entry being read, innermost last. */
  let spans: { kind: string; url?: string; content: Inline[] }[] = [];
  let target: Inline[] | undefined;
  let prefix: string | undefined;

  const push = (inline: Inline) =>
    (spans.length > 0 ? spans[spans.length - 1]!.content : target)?.push(
      inline,
    );
  const startEntry = () => {
    spans = [];
    target = [];
    entries.push({ content: target });
  };

  for (let index = 0; index < records.length; index++) {
    const record = records[index]!;
    switch (record.k) {
      case "heading": {
        title = [];
        for (
          index++;
          index < records.length && records[index]!.k !== "/heading";
          index++
        ) {
          const piece = records[index]!;
          if (piece.k === "t" && typeof piece.s === "string")
            title.push({ type: "text", text: piece.s });
        }
        break;
      }
      case "cell":
        if (record.x === 0) {
          prefix = "";
          target = undefined;
        } else {
          startEntry();
          if (prefix !== undefined)
            entries[entries.length - 1]!.prefix = prefix;
          prefix = undefined;
        }
        break;
      case "block":
        if (!byCells) startEntry();
        break;
      case "t":
        if (typeof record.s !== "string") break;
        if (prefix !== undefined && target === undefined) prefix += record.s;
        else push({ type: "text", text: record.s });
        break;
      case "link":
      case "emph":
      case "strong":
        spans.push({
          kind: record.k,
          ...(typeof record.dest === "string" ? { url: record.dest } : {}),
          content: [],
        });
        break;
      case "/link":
      case "/emph":
      case "/strong": {
        const span = spans.pop();
        if (!span) break;
        const content = normalizeInlines(span.content);
        push(
          span.kind === "link"
            ? { type: "link", url: span.url ?? "", content }
            : { type: span.kind as "emph" | "strong", content },
        );
        break;
      }
    }
  }

  return {
    ...(title ? { title: normalizeInlines(title) } : {}),
    entries: entries
      .map((entry) => ({
        ...(entry.prefix?.trim() ? { prefix: entry.prefix.trim() } : {}),
        content: normalizeInlines(entry.content),
      }))
      .filter((entry) => entry.content.length > 0),
  };
}
