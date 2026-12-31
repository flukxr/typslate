import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { applyTransforms, convert, readDocument } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { koelnGeschichteProfile } from "@typslate/styles";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { adapterOptions as options } from "./layout-adapter.mjs";

const { transforms } = koelnGeschichteProfile;
const mm = (value) => (value * 72) / 25.4;

const PAPER = `#set page(margin: 2cm, numbering: "1")
#set text(lang: "de", size: 11pt)
#set heading(numbering: "1.1")
#page(numbering: none)[
  #align(center)[Historisches Institut #v(5cm) #text(size: 18pt)[Die Hanse]]
  #v(1fr)
  Erika Musterfrau
]
#outline(title: [Inhalt])
#pagebreak()
= Einleitung
Der erste Absatz#footnote[Vgl. Müller, S. 12.] des Textes.

Der zweite Absatz.
#figure(table(columns: 2, [Jahr], [Schiffe]), caption: [Schiffe]) <tab>
Nach der Tabelle.
#pagebreak()
= Quellenlage
Zu den Quellen.
#pagebreak()
#heading(numbering: none)[Quellen- und Literaturverzeichnis]
Müller, Hans: Hanse.
`;

const text = (inlines = []) =>
  inlines.map((inline) => inline.text ?? text(inline.content)).join("");

async function paper(t, source) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "paper.typ");
  await writeFile(input, source);
  return input;
}

const format = async (t, source) =>
  applyTransforms(
    await readDocument(await paper(t, source), options),
    transforms,
    {},
  );

/** What each block is, by its text where it has one. */
const outlineOf = ({ blocks }) =>
  blocks.map((block) =>
    block.type === "page-break"
      ? `page-break${block.startsFurniture ? `, numbered from ${block.number}` : ""}`
      : text(block.content) || block.type,
  );

test("sets the page and the text by the guide", async (t) => {
  const { style, footer, header } = await format(t, PAPER);
  assert.deepEqual(style.page.margin, {
    top: mm(25),
    right: mm(35),
    bottom: mm(25),
    left: mm(25),
  });
  const { fonts, size, lineSpacing, justify, hyphenate, spacing } = style.body;
  assert.deepEqual(
    { fonts, size, lineSpacing, justify, hyphenate, spacing },
    {
      fonts: ["Times New Roman"],
      size: 12,
      lineSpacing: 1.5,
      justify: true,
      hyphenate: true,
      spacing: 0,
    },
  );
  assert.equal(header, undefined);
  assert.deepEqual(footer, {
    rest: { content: [{ type: "page-number" }], align: "center" },
  });
});

test("starts pages where the guide asks for it", async (t) => {
  assert.deepEqual(outlineOf(await format(t, PAPER)), [
    "Historisches Institut",
    "spacing",
    "Die Hanse",
    "spacing",
    "Erika Musterfrau",
    "page-break",
    "outline",
    "page-break, numbered from 1",
    "Einleitung",
    "Der erste AbsatzVgl. Müller, S. 12. des Textes.",
    "Der zweite Absatz.",
    "spacing",
    "figure",
    "spacing",
    "Nach der Tabelle.",
    "Quellenlage",
    "Zu den Quellen.",
    "page-break",
    "Quellen- und Literaturverzeichnis",
    "Müller, Hans: Hanse.",
  ]);
});

test("numbers the pages from the text on, after the lists before it", async (t) => {
  const source = `#outline()
= Abkürzungsverzeichnis
HUB: Hansisches Urkundenbuch
= Einleitung
Text.
= Literatur
#bibliography("refs.bib", title: none)
= Anhang A
Karte.
= Erklärung
Selbstständig verfasst.
`;
  const input = await paper(t, source);
  await writeFile(
    path.join(path.dirname(input), "refs.bib"),
    "@book{a, author = {Smith, John}, title = {Study}, year = {2020}}",
  );
  const document = await applyTransforms(
    await readDocument(input, options),
    transforms,
    {},
  );
  assert.deepEqual(outlineOf(document), [
    "outline",
    "page-break",
    "Abkürzungsverzeichnis",
    "HUB: Hansisches Urkundenbuch",
    "page-break, numbered from 1",
    "Einleitung",
    "Text.",
    "page-break",
    "Literatur",
    "bibliography",
    "page-break",
    "Anhang A",
    "Karte.",
    "page-break",
    "Erklärung",
    "Selbstständig verfasst.",
  ]);
});

test("moves a quote set as a block in, with single lines", async (t) => {
  const { blocks } = await format(
    t,
    [
      "= Einleitung",
      "Vor dem Zitat.",
      "#quote(block: true, attribution: [Goethe])[Ein langes Zitat.]",
      "Nach dem Zitat.",
    ].join("\n"),
  );
  assert.deepEqual(
    blocks.slice(1).map((block) => text(block.content) || block.type),
    [
      "Vor dem Zitat.",
      "spacing",
      "Ein langes Zitat.",
      "— Goethe",
      "spacing",
      "Nach dem Zitat.",
    ],
  );
  for (const paragraph of blocks.filter(({ quote }) => quote)) {
    assert.equal(paragraph.indentLeft, mm(10));
    assert.equal(paragraph.indentRight, mm(10));
    assert.equal(paragraph.firstLineIndent, 0);
    assert.equal(paragraph.lineSpacing, 1);
  }
});

test("counts the pages of Word from 1 where the text starts", async (t) => {
  const docx = await convert(await paper(t, PAPER), {
    ...options,
    writer: docxWriter,
    transforms,
  });
  const sections = zipEntry(docx, "word/document.xml").match(
    /<w:sectPr.*?<\/w:sectPr>/gs,
  );
  assert.deepEqual(
    sections.map((section) => [
      /<w:pgNumType[^>]* w:start="(\d+)"/.exec(section)?.[1],
      section.includes("<w:footerReference"),
    ]),
    [
      [undefined, false],
      [undefined, false],
      ["1", true],
    ],
  );
});
