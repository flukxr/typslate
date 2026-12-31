import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { Journal, markdownWriter, renderMarkdown } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { LAYOUT_ADAPTER } from "./layout-adapter.mjs";
import { convert, readDocument } from "./pipeline-helpers.mjs";

test("lists outlined headings in a table of contents", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "outline.typ");
  await writeFile(
    input,
    [
      "#heading(outlined: false)[Реферат]",
      "#outline()",
      "= Введение <intro>",
      "== Цели",
      "=== Глубже",
      "==== Слишком глубоко",
      "$ mat(1, 2; 3, 4) $",
      "",
    ].join("\n"),
  );

  const markdown = new TextDecoder().decode(
    await convert(input, { writer: markdownWriter }),
  );
  assert.equal(
    markdown,
    `# Реферат

**Contents**

- [Введение](#intro)
  - Цели
    - Глубже
      - Слишком глубоко

# Введение {#intro}

## Цели

### Глубже

#### Слишком глубоко

$$
mat(1, 2; 3, 4)
$$
`,
  );

  const body = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/document.xml",
  );
  assert.match(body, /TOC \\h \\o &quot;1-6&quot;/);
  assert.match(body, /w:pStyle w:val="TypslateUnlistedHeading1"/);
});

test("lists every chapter, however a template prints the outline", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "outline.typ");
  const row = (leader) =>
    `it => link(it.element.location(), it.indented(it.prefix(), it.body() + box(width: 1fr${leader}) + it.page()))`;
  const outlines = {
    "chapters without a leader": `
#show outline.entry.where(level: 1): ${row("")}
#show outline.entry.where(level: 2): ${row(", repeat[.]")}`,
    "only chapters set by the template": `
#show outline.entry.where(level: 1): ${row(", repeat[.]")}`,
  };
  for (const [name, rules] of Object.entries(outlines)) {
    await writeFile(
      input,
      `#set heading(numbering: "1.1")${rules}
#outline()
= Layout
== Cover
= Closing
#heading(outlined: false)[Apart]
`,
    );
    const { blocks } = await readDocument(input);
    assert.deepEqual(
      blocks
        .filter((block) => block.type === "heading")
        .map(({ level, outlined, listedAs }) => [level, outlined, listedAs]),
      [
        [1, undefined, undefined],
        [2, undefined, undefined],
        [1, undefined, undefined],
        [1, false, undefined],
      ],
      name,
    );
    const body = zipEntry(
      await convert(input, { writer: docxWriter }),
      "word/document.xml",
    );
    const entries = body.match(/<w:pStyle w:val="TOC[12]"\/>/g);
    assert.equal(entries?.length, 3, name);
  }
});

test("sets the lines of the table of contents as far apart as Typst", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "outline.typ");
  for (const [outline, leading, line] of [
    // As the text around it
    [["#outline()"], undefined, undefined],
    [["#[#set par(leading: 4pt)", "#outline()]"], 4, "280"],
    [["#show outline: set par(leading: 4pt)", "#outline()"], 4, "280"],
  ]) {
    await writeFile(
      input,
      [
        '#set text(size: 14pt, top-edge: 10pt, bottom-edge: "baseline")',
        "#set par(leading: 12pt)",
        ...outline,
        "= One",
        "Text.",
        "== Two",
        "Text.",
        "",
      ].join("\n"),
    );
    const { blocks } = await readDocument(input);
    const read = blocks.find((block) => block.type === "outline");
    assert.equal(read.leading, leading, outline[0]);
    const styles = zipEntry(
      await convert(input, { writer: docxWriter }),
      "word/styles.xml",
    );
    // Word's own style of an entry has 5 pt below it
    const entry = /w:styleId="TOC1".*?<\/w:style>/s.exec(styles)[0];
    assert.match(entry, /w:after="0"/);
    assert.equal(/w:line="(\d+)"/.exec(entry)?.[1], line, outline[0]);
  }
});

test("writes the bibliography and citations as Typst formats them", async (t) => {
  const { dir } = await sampleProject(t);
  await writeFile(
    path.join(dir, "refs.bib"),
    [
      "@book{a, author = {Иванов, Иван}, title = {Первая книга}, year = {2020}, publisher = {Питер}}",
      "@article{b, author = {Smith, John}, title = {A Study}, journal = {Journal}, year = {2021}}",
      "",
    ].join("\n"),
  );
  const input = path.join(dir, "cites.typ");
  await writeFile(
    input,
    [
      '#set text(lang: "ru")',
      "Один @a, группа @a @b.",
      '#bibliography("refs.bib", style: "gost-r-705-2008-numeric")',
      "",
    ].join("\n"),
  );

  const markdown = new TextDecoder().decode(
    await convert(input, { writer: markdownWriter }),
  );
  assert.equal(
    markdown,
    `Один \\[1\\], группа \\[1,2\\].

# Библиография

1\\. Иванов И. Первая книга. Питер, 2020.

2\\. Smith J. A Study // Journal. 2021.
`,
  );

  const body = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/document.xml",
  );
  assert.ok(body.includes("Иванов И. Первая книга. Питер, 2020."));
  assert.ok(body.includes("[1,2]"));
});

const SOURCES = [
  "@book{a, author = {Smith, John}, title = {Study}, year = {2020}, publisher = {Press}}",
  "@online{b, author = {Lee, Ann}, title = {Notes}, url = {https://example.org/notes/about/typesetting}, year = {2021}}",
].join("\n");

test("keeps the footnotes a citation style cites in", async (t) => {
  const { dir } = await sampleProject(t);
  await writeFile(path.join(dir, "refs.bib"), SOURCES);
  const input = path.join(dir, "notes.typ");
  await writeFile(
    input,
    `One @a, two #footnote[Own.] and three @a[p.~7] @b.
#pagebreak()
Again #cite(<b>).
#bibliography("refs.bib", style: "chicago-notes", title: none)
`,
  );
  const journal = new Journal();
  const document = await readDocument(input, { journal });
  const markdown = renderMarkdown(document);
  if (LAYOUT_ADAPTER) {
    assert.deepEqual(journal.diagnostics, []);
    assert.ok(markdown.startsWith("One[^1], two[^2] and three[^3].\n"));
    assert.match(markdown, /^Again\[\^4\]\.$/m);
    assert.match(
      markdown,
      /^\[\^1\]: John Smith, \*Study\* \(Press, 2020\)\.$/m,
    );
    assert.match(markdown, /^\[\^2\]: Own\.$/m);
    assert.match(markdown, /^\[\^3\]: Smith, \*Study\*, p\. 7; Ann Lee, /m);
    assert.match(markdown, /^\[\^4\]: Lee, “Notes\.?”\.?$/m);
  } else
    assert.deepEqual(
      journal.diagnostics.map(({ severity, code, count, samples }) => [
        severity,
        code,
        count,
        samples,
      ]),
      [
        ["lost", "citation-note", 2, ["a"]],
        ["lost", "citation-note", 1, ["b"]],
      ],
    );
});

test("keeps the footnotes of footnotes", async (t) => {
  const { dir } = await sampleProject(t);
  await writeFile(path.join(dir, "refs.bib"), SOURCES);
  const input = path.join(dir, "nested.typ");
  await writeFile(
    input,
    `One#footnote[Outer #footnote[Inner.] text.] and #footnote[See @a.] then @b.
#bibliography("refs.bib", style: "chicago-notes", title: none)
`,
  );
  const journal = new Journal();
  const document = await readDocument(input, { journal });
  if (LAYOUT_ADAPTER) {
    const markdown = renderMarkdown(document);
    assert.match(markdown, /: John Smith, \*Study\* \(Press, 2020\)\.$/m);
    assert.match(markdown, /: See\[\^\d\]\.$/m);
    assert.match(markdown, /: Ann Lee, “Notes,” 2021, /m);
  }

  // Word drops a footnote of a footnote
  const notes = zipEntry(
    await convert(input, { writer: docxWriter, journal }),
    "word/footnotes.xml",
  );
  assert.equal(notes.includes("w:footnoteReference "), false);
  const texts = [
    ...notes.matchAll(/<w:footnote w:id="[1-9].*?<\/w:footnote>/gs),
  ].map(([note]) =>
    [...note.matchAll(/<w:t[ >][^<]*/g)]
      .map(([run]) => run.slice(run.indexOf(">") + 1))
      .join(""),
  );
  assert.equal(texts[0], "Outer [Inner.] text.");
  if (LAYOUT_ADAPTER)
    assert.equal(texts[1], "See [John Smith, Study (Press, 2020).].");
  assert.ok(journal.diagnostics.some(({ code }) => code === "nested-footnote"));
});

test("joins the parts of an address Typst broke", async (t) => {
  const { dir } = await sampleProject(t);
  await writeFile(path.join(dir, "refs.bib"), SOURCES);
  const input = path.join(dir, "address.typ");
  for (const width of ["9cm", "7cm", "5cm", "4cm"]) {
    await writeFile(
      input,
      `#set page(width: ${width}, margin: 1cm)
Text @b.
#bibliography("refs.bib", style: "ieee")
`,
    );
    const { blocks } = await readDocument(input);
    const { entries } = blocks.find((block) => block.type === "bibliography");
    assert.match(
      JSON.stringify(entries),
      /"text":"https:\/\/example\.org\/notes\/about\/typesetting"/,
      width,
    );
  }
});

test("keeps the number of a bibliography's title apart from it", async (t) => {
  const { dir } = await sampleProject(t);
  await writeFile(
    path.join(dir, "refs.bib"),
    "@book{a, author = {Smith, John}, title = {Study}, year = {2020}}",
  );
  const input = path.join(dir, "titles.typ");
  const drawn =
    "#show heading: it => block(counter(heading).display() + h(0.5em) + it.body)";
  for (const rule of ["", drawn]) {
    await writeFile(
      input,
      `#show bibliography: set heading(numbering: "A.1")
${rule}
Text @a.
#bibliography("refs.bib", title: [Sources])
`,
    );
    const { blocks } = await readDocument(input);
    const { title } = blocks.find((block) => block.type === "bibliography");
    assert.deepEqual(title, [{ type: "text", text: "A Sources" }], rule);
  }
});

test("prints references as Typst does", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "refs.typ");
  await writeFile(
    input,
    [
      '#set text(lang: "ru")',
      '#set heading(numbering: "1.1")',
      "= Введение <intro>",
      "См. @intro, @fig и @fig[Схема].",
      "#figure(table(columns: 1, [x]), caption: [Схема]) <fig>",
      "",
    ].join("\n"),
  );
  const document = await readDocument(input);
  const refs = document.blocks[1].content.filter(
    (inline) => inline.type === "ref",
  );
  assert.deepEqual(
    refs.map((ref) => ref.text),
    ["Раздел\u00a01", "Таблица\u00a01", "Схема\u00a01"],
  );
});

test("links references to the headings, figures and equations", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "links.typ");
  await writeFile(
    input,
    [
      '#set text(lang: "ru")',
      '#set heading(numbering: "1.1")',
      '#set math.equation(numbering: "(1)")',
      "= Введение <intro>",
      "См. @intro, @tab:схема, @eq и @pic.",
      "#figure(table(columns: 1, [x]), caption: [Схема]) <tab:схема>",
      "$ a = b $ <eq>",
      '#figure(image("pixel.png")) <pic>',
      "",
    ].join("\n"),
  );
  const xml = zipEntry(
    await convert(input, { writer: docxWriter }),
    "word/document.xml",
  );
  const bookmark = (name, text) =>
    new RegExp(
      `<w:bookmarkStart w:name="${name}" w:id="(\\d+)"/>.*?${text}.*?<w:bookmarkEnd w:id="\\1"/>`,
      "s",
    );
  // Word takes only letters, digits and underscores in a bookmark name
  assert.match(xml, bookmark("_Ref1_intro", "Введение"));
  assert.match(xml, bookmark("_Ref2_tab", "Таблица.*?Схема"));
  assert.match(xml, bookmark("_Ref3_eq", "\\(1\\)"));
  assert.match(xml, bookmark("_Ref4_pic", "<w:drawing>"));
  const links = [...xml.matchAll(/<w:hyperlink [^>]*w:anchor="([^"]+)"/g)].map(
    (match) => match[1],
  );
  for (const anchor of ["_Ref1_intro", "_Ref2_tab", "_Ref3_eq", "_Ref4_pic"])
    assert.ok(links.includes(anchor), `no link to ${anchor}`);
});

test("writes page footers and the pages of the table of contents", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "pages.typ");
  await writeFile(
    input,
    [
      "#set page(footer: context {",
      "  if counter(page).get() == (1,) { align(center)[Город 2022] }",
      "  else { align(center, counter(page).display()) }",
      "})",
      "Титул #context [стр. #counter(page).display()]",
      "#pagebreak()",
      "#outline()",
      "#pagebreak()",
      "= Первый",
      "#pagebreak()",
      "= Второй",
      "",
    ].join("\n"),
  );
  const docx = await convert(input, { writer: docxWriter });
  const xml = zipEntry(docx, "word/document.xml");
  // What a context block printed is kept
  assert.match(xml, /Титул.*?стр\. 1/s);
  assert.match(xml, /<w:titlePg\/>/);
  const footers = [1, 2].map((n) => zipEntry(docx, `word/footer${n}.xml`));
  assert.ok(
    footers.some(
      (footer) => /PAGE/.test(footer) && /w:val="center"/.test(footer),
    ),
  );
  assert.ok(footers.some((footer) => /Город 2022/.test(footer)));
  // Entries of the table of contents carry Typst's page numbers
  const toc = xml.slice(xml.indexOf("TOC \\"), xml.indexOf("</w:sdt>"));
  assert.match(toc, /Первый.*?<w:t[^>]*>3<\/w:t>/s);
  assert.match(toc, /Второй.*?<w:t[^>]*>4<\/w:t>/s);
});

test("prints numbers, caption prefixes and list markers as Typst does", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "numbers.typ");
  await writeFile(
    input,
    [
      '#set text(lang: "ru")',
      '#set heading(numbering: "1.1")',
      '#set math.equation(numbering: "(1)")',
      // As modern-g7-32 does: Cyrillic letters through a function
      '#set enum(numbering: n => ("а", "б").at(n - 1) + ")")',
      "#set figure.caption(separator: [ — ])",
      "#outline()",
      "= Введение",
      "== Цели",
      "+ первый",
      "+ второй",
      "$ x = 1 $",
      "#figure(table(columns: 1, [x]), caption: [Данные])",
      // A template may replace a heading with content of its own; the number
      // still comes from the heading's counter
      '#show heading.where(level: 1): it => block(upper("Глава ") + it.body)',
      "= Итоги",
      "",
    ].join("\n"),
  );
  const markdown = new TextDecoder().decode(
    await convert(input, { writer: markdownWriter }),
  );
  assert.equal(
    markdown,
    `**Содержание**

- 1 Введение
  - 1.1 Цели
- 2 Итоги

# 1 Введение

## 1.1 Цели

- а) первый
- б) второй

$$
x = 1
$$ (1)

| x |
| --- |

*Таблица\u00a01 — Данные*

# 2 Итоги
`,
  );

  const docx = await convert(input, { writer: docxWriter });
  const body = zipEntry(docx, "word/document.xml");
  for (const expected of ["1.1 ", "(1)", "Таблица\u00a01 — "])
    assert.ok(body.includes(expected), `document.xml contains ${expected}`);
  // Word counts the list itself
  assert.match(
    zipEntry(docx, "word/numbering.xml"),
    /<w:numFmt w:val="russianLower"\/><w:lvlText w:val="%1\)"\/>/,
  );
});

test("links to a place in the document lead to its bookmark", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "links.typ");
  await writeFile(
    input,
    [
      "= Введение <intro>",
      "См. #link(<intro>)[начало], #link(<word>)[слово],",
      '#link((page: 1, x: 0pt, y: 0pt))[страницу], #link("https://a.example")[сайт].',
      "",
      "Здесь слово <word>.",
    ].join("\n"),
  );
  const docx = await convert(input, { writer: docxWriter });
  const xml = zipEntry(docx, "word/document.xml");
  const [, anchor] = /<w:bookmarkStart w:name="(\w+_intro)"/.exec(xml);
  const inside = [
    ...xml.matchAll(/<w:hyperlink ([^>]*)>(.*?)<\/w:hyperlink>/g),
  ];
  assert.deepEqual(
    inside.map(([, , runs]) => /<w:t[^>]*>([^<]*)/.exec(runs)[1]),
    ["начало", "сайт"],
  );
  assert.ok(inside[0][1].includes(`w:anchor="${anchor}"`));
  // A place without a bookmark, or on a page of Typst's, is no address
  assert.match(xml, /слово.*страницу/s);
  const addresses = zipEntry(docx, "word/_rels/document.xml.rels").match(
    /Target="[^"]*" TargetMode="External"/g,
  );
  assert.deepEqual(addresses, [
    'Target="https://a.example" TargetMode="External"',
  ]);
  const markdown = new TextDecoder().decode(
    await convert(input, { writer: markdownWriter }),
  );
  assert.match(
    markdown,
    /\[начало\]\(#intro\), слово, страницу, \[сайт\]\(https:\/\/a\.example\)/,
  );
});
