/** Page headers and footers, and the page numbers in them. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { Journal } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { convert, LAYOUT_ADAPTER, readDocument } from "./pipeline-helpers.mjs";

/** Without the layout adapter and, where there is one, with it. */
const MODES = [{ layout: false }, ...(LAYOUT_ADAPTER ? [{}] : [])];

const PAGES = ["One", "Two", "Three", "Four"].join(" #pagebreak()\n");

/** A document as each mode reads it, with the codes of what it noted. */
async function documents(t, ...lines) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "pages.typ");
  await writeFile(input, [...lines, ""].join("\n"));
  return Promise.all(
    MODES.map(async (options) => {
      const journal = new Journal();
      const document = await readDocument(input, { ...options, journal });
      return { ...document, input, notes: journal.diagnostics };
    }),
  );
}

/**
 * A line of a header or footer: `#` for the page's number, `##` for all,
 * `<1>` for the heading of level 1 the page is under and `<№1>` for its number.
 */
const lineOf = (line) =>
  line?.content
    .map((inline) => {
      switch (inline.type) {
        case "page-number":
          return `${inline.numerals ?? ""}${inline.total ? "##" : "#"}`;
        case "running-heading":
          return `<${inline.number ? "№" : ""}${inline.level}${inline.upper ? "^" : ""}>`;
        default:
          return inline.text;
      }
    })
    .join("");

test("the page number is a field however the document writes it", async (t) => {
  const display = "counter(page).display()";
  for (const [setup, expected] of [
    ['numbering: "1"', "#"],
    ['numbering: "1 / 1"', "# / ##"],
    ['numbering: "— 1 —"', "— # —"],
    ['numbering: "i"', "i#"],
    ['numbering: "I"', "I#"],
    ['numbering: "1", header: [Report 4]', "#"],
    [`footer: context [Page #${display}]`, "Page #"],
    [
      `footer: context [Page #${display} of #counter(page).final().first()]`,
      "Page # of ##",
    ],
    ["footer: [Lab 4, 2026]", "Lab 4, 2026"],
  ])
    for (const { footer, header, notes } of await documents(
      t,
      `#set page(${setup})`,
      PAGES,
    )) {
      assert.equal(lineOf(footer.rest), expected, setup);
      assert.equal(footer.first, undefined, setup);
      assert.equal(
        lineOf(header?.rest),
        setup.includes("header") ? "Report 4" : undefined,
      );
      assert.deepEqual(notes, [], setup);
    }
});

test("a number on the only page is the page's where nothing else is written", async (t) => {
  for (const [setup, expected] of [
    ['numbering: "1 / 1"', "# / ##"],
    ["footer: [Lab 1]", "Lab 1"],
    ["footer: [Berlin \\ 2026]", "Berlin 2026"],
  ])
    for (const { footer } of await documents(
      t,
      `#set page(${setup})`,
      "The only page.",
    ))
      assert.equal(lineOf(footer.first), expected, setup);
});

test("page numbers are fields of Word", async (t) => {
  const [{ input }] = await documents(
    t,
    '#set page(numbering: "1 / 1")',
    PAGES,
  );
  const arabic = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/footer1.xml",
  );
  assert.match(arabic, />PAGE<.*> \/ <.*>NUMPAGES</s);
  await writeFile(input, `#set page(numbering: "i")\n${PAGES}\n`);
  const roman = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/footer1.xml",
  );
  assert.match(roman, /w:instr="PAGE \\\* roman"/);
});

/** A header of the last heading of `level` up to the page. */
const running = (level, content) => [
  "#set page(header: context {",
  `  let before = query(heading.where(level: ${level}))`,
  "    .filter(it => it.location().page() <= here().page())",
  "  if before.len() > 0 {",
  "    let it = before.last()",
  "    let number = counter(heading).display(at: it.location())",
  `    ${content}`,
  "  }",
  "})",
];

const CHAPTERS = [
  "= Methods",
  "One #pagebreak() Two #pagebreak() Three #pagebreak()",
  "= Results",
  "Four #pagebreak() Five",
];

test("the heading a page is under is a field", async (t) => {
  for (const [content, expected] of [
    ["it.body", "<1>"],
    ["upper(it.body)", "<1^>"],
    ["[Chapter #number #it.body]", "Chapter <№1> <1>"],
    ["[#it.body #counter(page).display()]", "<1> #"],
  ])
    for (const { header, notes } of await documents(
      t,
      '#set heading(numbering: "1.")',
      ...running(1, content),
      ...CHAPTERS,
    )) {
      assert.equal(lineOf(header.rest), expected);
      assert.deepEqual(notes, []);
    }
});

test("Word looks up the heading a page is under by its style", async (t) => {
  for (const { notes: _, input, ...document } of await documents(
    t,
    '#set heading(numbering: "1.")',
    ...running(1, "[#number #upper(it.body)]"),
    ...CHAPTERS,
  )) {
    const docx = await docxWriter.write(document, {
      baseDir: path.dirname(input),
    });
    const body = zipEntry(docx, "word/document.xml");
    const styles = zipEntry(docx, "word/styles.xml");
    const [, relation] = body.match(
      /<w:headerReference w:type="default" r:id="([^"]+)"/,
    );
    const [, target] = zipEntry(docx, "word/_rels/document.xml.rels").match(
      new RegExp(`Id="${relation}"[^>]*Target="([^"]+)"`),
    );
    const header = zipEntry(docx, `word/${target}`);
    const fields = [...header.matchAll(/STYLEREF &quot;([^&]+)&quot;([^"]*)/g)];
    assert.deepEqual(
      fields.map(([, name, rest]) => [name, rest.trim()]),
      [
        ["Heading 1 Number", ""],
        ["Heading 1 Text", "\\* Upper"],
      ],
    );
    for (const [, name] of fields) {
      const [, id] = styles.match(
        new RegExp(`w:styleId="([^"]+)"[^>]*><w:name w:val="${name}"`),
      );
      assert.equal(body.split(`<w:rStyle w:val="${id}"/>`).length - 1, 2);
    }
  }
});

test("a header that changes otherwise is noted", async (t) => {
  for (const { header, notes } of await documents(
    t,
    "#set page(header: context if here().page() == 3 [Special] else [Report])",
    ...CHAPTERS,
  )) {
    assert.equal(lineOf(header.rest), "Report");
    assert.deepEqual(
      notes.map(({ code, element, count, samples }) => [
        code,
        element,
        count,
        samples,
      ]),
      [["page-furniture", "header", 1, ["Special"]]],
    );
  }
});

test("page numbers the document counts anew are noted", async (t) => {
  for (const { footer, notes } of await documents(
    t,
    '#set page(numbering: "1")',
    "#counter(page).update(3)",
    PAGES,
  )) {
    assert.equal(lineOf(footer.rest), "#");
    assert.deepEqual(
      notes.map(({ code }) => code),
      ["page-numbers"],
    );
  }
});

test("a header that names some headings on every page is as written", async (t) => {
  for (const { header, notes } of await documents(
    t,
    "#set page(header: context [Methods · Results · #counter(page).display()])",
    ...CHAPTERS,
  )) {
    assert.equal(lineOf(header.rest), "Methods · Results · #");
    assert.deepEqual(notes, []);
  }
});

test("a header may tell a chapter and its section", async (t) => {
  const at = (level) =>
    `#query(heading.where(level: ${level})).filter(it => it.location().page() <= here().page()).last().body`;
  for (const { header, notes } of await documents(
    t,
    `#set page(header: context [${at(1)} – ${at(2)}], height: 7cm)`,
    "#show heading.where(level: 1): it => pagebreak(weak: true) + it",
    ...["One", "Two", "Three"].flatMap((name) => [
      `= Chapter ${name}`,
      ...["first", "second"].flatMap((part) => [
        `== The ${part} of ${name}`,
        "#lorem(150)",
      ]),
    ]),
  )) {
    assert.equal(lineOf(header.rest), "<1> – <2>");
    assert.deepEqual(notes, []);
  }
});
