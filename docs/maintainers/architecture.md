# Architecture

The [README](../../README.md#how-it-works) shows the way of a document. The IR,
the document model in `packages/core/src/ir`, stands between Typst and a format:
the reader alone knows Typst, a writer alone knows its format, and a style
changes nothing but the IR.

## What depends on what

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/packages-dark.svg">
  <img src="../diagrams/packages.svg" alt="typslate needs styles, docx, word-layout, typst-cli and typscope; styles, docx and word-layout need core; core needs typst-api.">
</picture>

The command needs `core` itself, too, to read the document.

- A writer never sees Typst's own content tree. What it needs is in the IR.
- A style knows no format. What a guide asks of the look goes through the IR's
  `style`, so a writer knows nothing of guides.
- What depends on the program that opens the file, such as the pages Word makes,
  is a step of its own on the written file. A writer does without it.
- A breaking change to the IR raises `IR_VERSION`. The packages stay in one
  repository while the IR is unstable, so that it and its writers change in one
  commit.

## A format of your own

A `Writer` turns the IR into bytes:

```js
import { convert, Journal } from "@typslate/core";

const headings = {
  name: "headings",
  extension: "txt",
  async write({ blocks }, { journal }) {
    const text = (inlines) =>
      inlines.map((part) => part.text ?? text(part.content ?? [])).join("");
    const lines = blocks.flatMap((block) => {
      if (block.type === "heading") return [text(block.content)];
      journal?.lost("block", `a ${block.type} is left out`);
      return [];
    });
    return new TextEncoder().encode(lines.join("\n"));
  },
};

const journal = new Journal();
const bytes = await convert("report.typ", { writer: headings, journal });
console.log(new TextDecoder().decode(bytes), journal.diagnostics);
```

`journal` takes what the writer leaves out (`lost`) or carries over without part
of its look (`approximated`). Nothing should go missing without such a note.

The command knows the writers of `packages/cli/src/writers.ts`; a format that is
to come with it is a package `@typslate/<format>` listed there.

## A style of your own

A style is a `Profile`: a name and its `transforms`, passes from IR to IR that
run in order between the reader and the writer. Those that come with typslate
share the package `@typslate/styles`, each with the rules of its guide in a
folder or file of its own, and the code that applies them in `src/shared`.
