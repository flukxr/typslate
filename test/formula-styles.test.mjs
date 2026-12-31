/** Alphabets and weights of formulas: `bold(x)`, `cal(A)`, `bb(R)`. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  convert as convertWith,
  Journal,
  markdownWriter,
} from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { pagedLayout } from "../packages/core/dist/reader/paged.js";
import { ommlOf } from "../packages/docx/dist/math.js";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { el, layoutOf, text as printed } from "./paged-helpers.mjs";
import { convert, needsAdapter, readDocument } from "./pipeline-helpers.mjs";
import { el as node, irWithProbes, seq } from "./to-ir-helpers.mjs";

const symbol = (value) => node("symbol", { text: value });
const styled = (styles, child) => node("styled", { ...styles, child });
const formula = (body) => ({ k: "formula", body });
const exprOf = (body, probes = [formula(body)]) =>
  irWithProbes(probes, node("equation", { block: true, body: bare(body) }))
    .blocks[0].math;

/** The body as Typst's evaluation tells it: that it is styled, not how. */
function bare(value) {
  if (Array.isArray(value)) return value.map(bare);
  if (typeof value !== "object" || value === null) return value;
  if (value.kind === "styled")
    return node("sequence", {
      children: [bare(value.fields.child)],
      styled: true,
    });
  return {
    ...value,
    fields: Object.fromEntries(
      Object.entries(value.fields).map(([key, field]) => [key, bare(field)]),
    ),
  };
}

test("each letter of a formula has the look Typst prints it in", () => {
  const look = (styles, value) => exprOf(styled(styles, symbol(value))).expr;
  const cases = [
    [{ bold: true }, "x", { bold: true, italic: true }],
    [{ bold: true }, "Γ", { bold: true, italic: false }],
    [{ bold: true, italic: false }, "x", { bold: true, italic: false }],
    [{ bold: true }, "+", undefined],
    [{ italic: false }, "x", { italic: false }],
    [{ italic: true }, "Γ", { italic: true }],
    [{ italic: true }, "x", undefined],
    [{ variant: "calligraphic" }, "A", { alphabet: "calligraphic" }],
    [
      { variant: "script", bold: true },
      "L",
      { alphabet: "script", bold: true },
    ],
    [{ variant: "double-struck" }, "R", { alphabet: "double-struck" }],
    [{ variant: "fraktur" }, "g", { alphabet: "fraktur" }],
    [{ variant: "monospace" }, "m", { alphabet: "monospace" }],
    [{ variant: "sans-serif" }, "S", { alphabet: "sans-serif", italic: true }],
    // A letter the alphabet does not have falls back to the usual one
    [{ variant: "fraktur", bold: true }, "α", { bold: true, italic: true }],
    [{ variant: "serif" }, "x", undefined],
  ];
  for (const [styles, value, style] of cases)
    assert.deepEqual(
      look(styles, value),
      { kind: "atom", text: value, ...(style ? { style } : {}) },
      `${JSON.stringify(styles)} ${value}`,
    );
});

test("a style reaches all it holds, and an inner one goes before it", () => {
  const body = styled(
    { bold: true },
    seq(
      node("attach", {
        base: symbol("x"),
        b: styled({ bold: false }, symbol("n")),
      }),
      symbol("+"),
      node("text", { text: "12" }),
      node("text", { text: "if" }),
      node("op", { text: node("text", { text: "sin" }), limits: false }),
    ),
  );
  const math = exprOf(body);
  assert.deepEqual(math.expr.children, [
    {
      kind: "attach",
      base: { kind: "atom", text: "x", style: { bold: true, italic: true } },
      b: { kind: "atom", text: "n" },
    },
    { kind: "atom", text: "+" },
    { kind: "atom", text: "12", style: { bold: true } },
    {
      kind: "atom",
      text: "if",
      upright: true,
      style: { bold: true, italic: false },
    },
    {
      kind: "op",
      text: "sin",
      limits: false,
      style: { bold: true, italic: false },
    },
  ]);
  assert.equal(
    exprOf(
      seq(
        styled(
          { bold: true },
          styled({ variant: "calligraphic" }, symbol("A")),
        ),
        styled({ variant: "double-struck" }, symbol("R")),
        styled({ italic: false }, symbol("e")),
      ),
    ).text,
    "bold(cal(A))bb(R)upright(e)",
  );
});

test("formulas are found in the layout by their text, in any order", () => {
  const equation = (body) => node("equation", { block: true, body });
  const x = symbol("x");
  const boldX = styled({ bold: true }, x);
  const y = styled({ bold: true }, symbol("y"));
  // A plain x comes before the bold one in the text, as where the bold one
  // is in a footnote, and once more than the layout has it
  const { blocks } = irWithProbes(
    [boldX, y, x].map(formula),
    equation(x),
    equation(bare(boldX)),
    equation(x),
    equation(bare(y)),
  );
  const bold = { bold: true, italic: true };
  assert.deepEqual(
    blocks.map(({ math }) => math.expr.style),
    [undefined, bold, undefined, bold],
  );
});

test("the layout tells the formulas of the text, each once", () => {
  const body = {
    elem: "styled",
    fields: { bold: true, child: { elem: "symbol", fields: { text: "x" } } },
  };
  const equation = (...items) => {
    const [start, ...rest] = el("equation", {}, ...items);
    return [{ ...start, math: body }, ...rest];
  };
  const { probes } = pagedLayout(
    layoutOf([
      ...el("outline", { target: "heading" }, equation(printed("𝒙", 70, 60))),
      ...el("artifact", { kind: "header" }, equation(printed("𝒙", 70, 30))),
      // A package prints the formula again inside its own
      ...equation(equation(printed("𝒙", 70, 80))),
    ]),
  );
  assert.deepEqual(
    probes.filter(({ k }) => k === "formula"),
    [formula(styled({ bold: true }, symbol("x")))],
  );
});

test("the styles are written as Word's own", () => {
  const omml = (style, extra = {}) =>
    ommlOf({ kind: "atom", text: "A", ...extra, style }, false).replace(
      /^<m:oMath[^>]*>|<\/m:oMath>$/g,
      "",
    );
  const run = (properties) =>
    `<m:r><m:rPr>${properties}</m:rPr><m:t xml:space="preserve">A</m:t></m:r>`;
  const scr = (value) => `<m:scr m:val="${value}"/>`;
  const sty = (value) => `<m:sty m:val="${value}"/>`;
  assert.equal(omml({ bold: true, italic: true }), run(sty("bi")));
  assert.equal(omml({ bold: true, italic: false }), run(sty("b")));
  assert.equal(omml({ bold: true }), run(sty("b")));
  assert.equal(omml({ italic: false }), run(sty("p")));
  for (const [alphabet, value] of [
    ["double-struck", "double-struck"],
    ["fraktur", "fraktur"],
    ["monospace", "monospace"],
    ["calligraphic", "script"],
    ["script", "script"],
  ])
    assert.equal(omml({ alphabet }), run(scr(value) + sty("p")));
  assert.equal(
    omml({ alphabet: "sans-serif", italic: true }),
    run(scr("sans-serif") + sty("i")),
  );
  // Quoted text is ordinary text, bold by the properties of ordinary text
  assert.equal(
    omml({ bold: true, italic: false }, { upright: true }),
    '<m:r><m:rPr><m:nor/></m:rPr><w:rPr><w:b/></w:rPr><m:t xml:space="preserve">A</m:t></m:r>',
  );
});

const SOURCE = `$ bold(x) + cal(A) in bb(R)^n, integral f(x) dif x $

Inline $bold(v)$ and $v$.
`;

async function write(t, source) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "formulas.typ");
  await writeFile(input, source);
  return input;
}

test(
  "styles of formulas are read through the layout adapter",
  { skip: needsAdapter },
  async (t) => {
    const input = await write(t, SOURCE);
    const journal = new Journal();
    const xml = zipEntry(
      await convert(input, { writer: docxWriter, journal }),
      "word/document.xml",
    );
    assert.deepEqual(journal.diagnostics, []);
    const runs = [...xml.matchAll(/<m:r>.*?<\/m:r>/gs)].map(([run]) => run);
    const has = (text, ...properties) =>
      runs.some(
        (run) =>
          run.includes(`>${text}</m:t>`) &&
          properties.every((property) => run.includes(property)),
      );
    assert.ok(has("x", 'm:sty m:val="bi"'));
    assert.ok(has("v", 'm:sty m:val="bi"'));
    assert.ok(has("A", 'm:scr m:val="script"'));
    assert.ok(has("R", 'm:scr m:val="double-struck"'));
    assert.ok(has("d", 'm:sty m:val="p"'));

    const markdown = new TextDecoder().decode(
      await convert(input, { writer: markdownWriter }),
    );
    assert.match(markdown, /bold\(x\) \+ cal\(A\) ∈ bb\(R\)\^n/);
    assert.match(markdown, /Inline \$bold\(v\)\$ and \$v\$\./);

    // What Word has no counterpart for here is noted
    const rest = new Journal();
    await readDocument(await write(t, "$ display(x) + #text(red)[$y$] $\n"), {
      journal: rest,
    });
    assert.deepEqual(
      rest.diagnostics.map(({ code, severity, count }) => [
        code,
        severity,
        count,
      ]),
      [["math-style", "approximated", 1]],
    );
  },
);

test("without the layout adapter styles of formulas are noted", async (t) => {
  const read = async (source) => {
    const journal = new Journal();
    const xml = zipEntry(
      await convertWith(await write(t, source), {
        writer: docxWriter,
        layout: false,
        journal,
      }),
      "word/document.xml",
    );
    return { xml, diagnostics: journal.diagnostics };
  };
  const { diagnostics } = await read(SOURCE);
  assert.deepEqual(
    diagnostics.map(({ code, severity, count }) => [code, severity, count]),
    [["math-style", "approximated", 2]],
  );
  assert.match(diagnostics[0].message, /layout adapter/);
  // The d of a differential is known without it
  const plain = await read("$ integral f(x) dif x + sin x + NN $\n");
  assert.deepEqual(plain.diagnostics, []);
  assert.match(plain.xml, /<m:sty m:val="p"\/><\/m:rPr><m:t[^>]*>d</);
});
