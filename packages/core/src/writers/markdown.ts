import type { Block, Heading, Inline, IrDocument, List } from "../ir/types.js";
import type { Writer } from "./types.js";

/** CommonMark-flavoured Markdown. Small on purpose: it proves the writer contract. */
export const markdownWriter: Writer = {
  name: "md",
  extension: "md",
  async write(document) {
    return new TextEncoder().encode(renderMarkdown(document));
  },
};

interface RenderContext {
  readonly footnotes: string[];
  /** Outlined headings of the whole document, for tables of contents. */
  readonly headings: readonly Heading[];
  /** Labels that have an anchor here: those of headings. */
  readonly anchors: ReadonlySet<string>;
}

export function renderMarkdown(document: IrDocument): string {
  const footnotes: string[] = [];
  const headings = document.blocks.filter(
    (block): block is Heading =>
      block.type === "heading" && block.outlined !== false,
  );
  const anchors = new Set(
    document.blocks.flatMap((block) =>
      block.type === "heading" && block.label ? [block.label] : [],
    ),
  );
  const body = renderBlocks(document.blocks, {
    footnotes,
    headings,
    anchors,
  });
  const notes = footnotes
    .map((note, index) => `[^${index + 1}]: ${note}`)
    .join("\n");
  return `${body}${notes ? `\n\n${notes}` : ""}\n`;
}

function renderBlocks(
  blocks: readonly Block[],
  context: RenderContext,
): string {
  return blocks
    .map((block) => renderBlock(block, context))
    .filter((text) => text !== "")
    .join("\n\n");
}

function renderBlock(block: Block, context: RenderContext): string {
  switch (block.type) {
    case "heading": {
      const anchor = block.label ? ` {#${block.label}}` : "";
      const number = block.number ? `${escape(block.number)} ` : "";
      return `${"#".repeat(Math.min(block.level, 6))} ${number}${renderInlines(block.content, context)}${anchor}`;
    }
    case "paragraph": {
      const text = renderInlines(block.content, context);
      return block.quote ? text.replace(/^/gm, "> ") : text;
    }
    case "list":
      return block.items
        .map((item, index) => {
          const marker = listMarker(block, index);
          const indent = " ".repeat(marker.length + 1);
          // Tight list: blocks of one item are separated by single newlines
          const text = item
            .map((part) => renderBlock(part, context))
            .filter((part) => part !== "")
            .join("\n")
            .replace(/\n/g, `\n${indent}`);
          return `${marker} ${text}`;
        })
        .join("\n");
    case "code-block": {
      const fence = block.text.includes("```") ? "````" : "```";
      return `${fence}${block.lang ?? ""}\n${block.text}\n${fence}`;
    }
    case "math-block":
      return `$$\n${block.math.text}\n$$${block.number ? ` ${escape(block.number)}` : ""}`;
    case "table": {
      // A grid without lines only lays its content out
      if (block.borders === false)
        return renderBlocks(
          block.rows.flatMap((row) => row.flatMap((cell) => cell.content)),
          context,
        );
      // Markdown has no spanning cells: the columns a cell spans stay empty
      const rows = block.rows.map(
        (row) =>
          `| ${row
            .flatMap((cell) => [
              renderBlocks(cell.content, context)
                .replace(/\n+/g, " ")
                .replace(/\|/g, "\\|"),
              ...Array.from({ length: (cell.colspan ?? 1) - 1 }, () => ""),
            ])
            .join(" | ")} |`,
      );
      if (rows.length === 0) return "";
      const separator = `| ${Array.from({ length: block.columns }, () => "---").join(" | ")} |`;
      return [rows[0], separator, ...rows.slice(1)].join("\n");
    }
    case "figure": {
      const body = renderBlocks(block.body, context);
      const caption = block.caption
        ? `\n\n*${escape(block.captionPrefix ?? "")}${renderInlines(block.caption, context)}*`
        : "";
      return `${body}${caption}`;
    }
    case "image":
      return `![${block.alt ?? ""}](${block.file ?? block.source})`;
    case "page-break":
    case "spacing":
      return "";
    case "outline":
      return renderOutline(block.title, block.depth, context);
    case "bibliography": {
      const title = block.title
        ? `# ${renderInlines(block.title, context)}`
        : "";
      const entries = block.entries.map((entry) => {
        // "1." at the start of a line would turn into a Markdown list
        const prefix = entry.prefix
          ? `${escape(entry.prefix).replace(/^(\d+)\./, "$1\\.")} `
          : "";
        return prefix + renderInlines(entry.content, context);
      });
      return [title, ...entries].filter((part) => part !== "").join("\n\n");
    }
    case "unsupported":
      return block.text;
  }
}

/** Nested list of the outlined headings, linked where a heading has a label. */
function renderOutline(
  title: readonly Inline[] | undefined,
  depth: number | undefined,
  context: RenderContext,
): string {
  const entries = context.headings
    .filter((heading) => depth === undefined || heading.level <= depth)
    .map((heading) => {
      // A list item ends at a newline, so line breaks become spaces here
      const content = heading.content.map((inline): Inline =>
        inline.type === "line-break" ? { type: "text", text: " " } : inline,
      );
      const number = heading.number ? `${escape(heading.number)} ` : "";
      const text =
        heading.listedAs === undefined
          ? number + renderInlines(content, context)
          : escape(heading.listedAs);
      const entry = heading.label ? `[${text}](#${heading.label})` : text;
      return `${"  ".repeat(Math.max(heading.level - 1, 0))}- ${entry}`;
    });
  const heading = title ? `**${renderInlines(title, context)}**` : "";
  return [heading, entries.join("\n")]
    .filter((part) => part !== "")
    .join("\n\n");
}

/**
 * Markdown numbers lists only with `1.` or `1)`; other markers Typst printed,
 * such as `а)`, stay as text in a bullet list.
 */
function listMarker(list: List, index: number): string {
  if (!list.ordered) return "-";
  const marker = list.markers?.[index];
  if (marker === undefined) return `${index + 1}.`;
  return /^\d+[.)]$/.test(marker) ? marker : `- ${escape(marker)}`;
}

function escape(text: string): string {
  return text.replace(/([\\`*_[\]<>])/g, "\\$1");
}

function renderInlines(
  inlines: readonly Inline[],
  context: RenderContext,
): string {
  return inlines
    .map((inline) => {
      switch (inline.type) {
        case "text":
          return escape(inline.text);
        case "strong":
          return `**${renderInlines(inline.content, context)}**`;
        case "emph":
          return `*${renderInlines(inline.content, context)}*`;
        case "styled": {
          // Markdown has no sizes or colours, only bold and italic; scripts
          // are the HTML it allows
          const text = renderInlines(inline.content, context);
          if (text.trim() === "") return text;
          const { bold, italic, script } = inline.style;
          const tag = script && { sub: "sub", super: "sup" }[script];
          const raised = tag ? `<${tag}>${text}</${tag}>` : text;
          const mark = (bold ? "**" : "") + (italic ? "*" : "");
          return `${mark}${raised}${[...mark].reverse().join("")}`;
        }
        case "code":
          return inline.text.includes("`")
            ? `\`\` ${inline.text} \`\``
            : `\`${inline.text}\``;
        case "link": {
          const { url } = inline;
          const text = renderInlines(inline.content, context);
          const leads = url.startsWith("#")
            ? context.anchors.has(url.slice(1))
            : url !== "";
          return leads ? `[${text}](${url})` : text;
        }
        case "ref": {
          if (inline.text === undefined)
            return `[${escape(inline.target)}](#${inline.target})`;
          const text = escape(inline.text);
          return text && context.anchors.has(inline.target)
            ? `[${text}](#${inline.target})`
            : text;
        }
        case "math":
          return `$${inline.math.text}$`;
        case "footnote":
          context.footnotes.push(renderInlines(inline.content, context));
          return `[^${context.footnotes.length}]`;
        case "line-break":
          return "\\\n";
        case "fill":
          return " ";
        case "page-number":
        case "running-heading":
          return "";
      }
    })
    .join("");
}
