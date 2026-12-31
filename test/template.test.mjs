import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { convert, readDocument } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { adapterOptions as options, needsAdapter } from "./layout-adapter.mjs";

// What a template prints around the text it is given is known from the
// layout alone
const needsLayout = { skip: needsAdapter };

const TEMPLATE = `
#set page(width: 400pt, height: 500pt, margin: 50pt, numbering: "1")
#set text(size: 12pt, lang: "en", hyphenate: true)
#set par(justify: true, leading: 8pt, spacing: 8pt)
#let in-appendix = state("in-appendix", false)
#set heading(numbering: "1.1")
#show heading: it => block(above: 12pt, below: 12pt, {
  if it.numbering != none { counter(heading).display(); [ ] }
  it.body
})
#show heading.where(level: 1): it => {
  pagebreak(weak: true)
  align(center, block(upper({
    if it.numbering != none { counter(heading).display(); [ ] }
    it.body
  })))
}
#set outline(depth: 2)
#show outline: set heading(numbering: none)
#show outline.entry: it => context {
  let appendix = in-appendix.at(it.element.location())
  let body = if appendix [Appendix #it.prefix() -- #it.body()] else {
    let title = if it.level == 1 { upper(it.body()) } else { it.body() }
    [#it.prefix() #title]
  }
  block(inset: (left: (it.level - 1) * 20pt), link(it.element.location())[#body #box(width: 1fr, repeat[.]) #it.page()])
}
#let row(it) = block(link(it.location())[
  #counter(heading).display(at: it.location()) #it.body #box(width: 1fr, repeat[.]) #counter(page).at(it.location()).first()
])
`;

const DOCUMENT = `
#page(numbering: none)[
  #v(100pt)
  #align(center, pad(x: 60pt, text(size: 18pt, hyphenate: false)[Extraordinarily understandable representations of internationalization]))
]
#page(numbering: none)[Assignment]
#outline()
= Overview
#text(tracking: 0.5pt)[Set apart.]

#{ set text(hyphenate: false); [Kept whole]; parbreak() }
== Scope
=== Detail
- one
- two
#figure(kind: raw, supplement: [Listing], caption: [Greeting], {
  show raw: block.with(width: 100%, stroke: 0.5pt, inset: 5pt)
  \`\`\`python
  print("hello")
  print("world")
  \`\`\`
})
\`\`\`python
print("plain")
\`\`\`
#counter(heading).update(0)
#in-appendix.update(true)
#set heading(numbering: "A.1")
#show heading.where(level: 2): set heading(outlined: false)
#show heading.where(level: 1): it => {
  pagebreak(weak: true)
  align(right, strong[APPENDIX #counter(heading).display()])
  if it.body != [Manual] { align(center, block(it.body)) }
}
= Manual
Title of the manual.
#pagebreak()
#context {
  align(center, strong[IN THIS MANUAL])
  let next = query(selector(heading.where(level: 1)).after(here())).first()
  for it in query(selector(heading).after(here()).before(next.location(), inclusive: false)) { row(it) }
}
== Install
Text.
= Source
Text.
`;

const write = async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "thesis.typ");
  await writeFile(input, TEMPLATE + DOCUMENT);
  return input;
};

test(
  "carries what a template prints around its text",
  needsLayout,
  async (t) => {
    const { blocks, style, footer } = await readDocument(
      await write(t),
      options,
    );
    const textOf = (block) =>
      JSON.stringify(block.content ?? "")
        .match(/"text":"([^"]*)"(?=[,}])/g)
        ?.map((part) => part.slice(8, -1))
        .join("");
    const find = (text) => blocks.find((block) => textOf(block) === text);

    // Pages before the first page number are apart from the rest
    const starts = blocks.findIndex((block) => block.startsFurniture);
    assert.equal(blocks[starts].type, "page-break");
    assert.equal(blocks[starts + 1].type, "outline");
    assert.equal(footer.first, undefined);

    // A title's words stay whole, between the margins it was given
    const title = blocks.find((block) => block.indentLeft === 60);
    assert.equal(title.indentRight, 60);
    assert.equal(title.hyphenate, false);
    assert.ok(Math.abs(title.fromTop - 112) < 3, `${title.fromTop}`);

    assert.equal(find("Set apart.").tracking, 0.5);
    assert.equal(find("Kept whole").hyphenate, false);

    // Capitals are written where the contents repeat them, not elsewhere
    const overview = find("OVERVIEW");
    assert.equal(overview.number, "1");
    assert.equal(overview.listedAs, undefined);
    assert.equal(
      style.headings.find(({ level }) => level === 1).caps,
      undefined,
    );
    assert.equal(blocks[starts + 1].depth, 2);
    assert.equal(style.outline[1].indent, 20);

    // A line above a heading's text comes before it, on a page of its own
    const source = blocks.indexOf(find("Source"));
    assert.equal(blocks[source].number, undefined);
    assert.equal(blocks[source].listedAs, "Appendix B – Source");
    assert.equal(textOf(blocks[source - 1]), "APPENDIX B");
    assert.equal(blocks[source - 1].align, "end");
    assert.equal(blocks[source - 2].type, "page-break");

    // A heading printed as something else is written as printed
    const manual = find("APPENDIX A");
    assert.equal(manual.type, "heading");
    assert.equal(manual.listedAs, "Appendix A – Manual");
    assert.equal(manual.style.align, "end");

    // A table of contents of the template's own
    const own = blocks.findIndex((block) => block.list === "D");
    assert.equal(blocks[own].type, "outline");
    assert.equal(
      textOf(
        blocks.slice(0, own).findLast?.((b) => b.type !== "spacing") ??
          blocks[own - 1],
      ),
      "IN THIS MANUAL",
    );
    const install = find("Install");
    assert.equal(install.outlined, false);
    assert.deepEqual(install.listedIn, [
      { list: "D", text: "A.1 Install", level: 1 },
    ]);

    // Frames, and nothing behind code Typst put nothing behind
    const code = blocks.flatMap((block) =>
      block.type === "figure" ? block.body : [block],
    );
    assert.deepEqual(
      code
        .filter((block) => block.type === "code-block")
        .map(({ frame, background }) => [frame, background]),
      [
        [true, "none"],
        [false, "none"],
      ],
    );
    const list = blocks.find((block) => block.type === "list");
    assert.equal(list.markerAt, 0);
    assert.ok(list.textAt > 5 && list.textAt < 20, `${list.textAt}`);
  },
);

test(
  "writes what a template prints around its text",
  needsLayout,
  async (t) => {
    const docx = await convert(await write(t), {
      ...options,
      writer: docxWriter,
    });
    const xml = zipEntry(docx, "word/document.xml");
    const paragraph = (text) =>
      xml
        .match(/<w:p[ >].*?<\/w:p>/gs)
        .filter((part) => part.includes(`>${text}<`))
        .at(-1);
    assert.equal(xml.match(/<w:sectPr/g).length, 2);
    assert.match(xml, /TOC [^<]*\\f (?:&quot;)?C/);
    assert.match(xml, /TOC [^<]*\\f (?:&quot;)?D/);
    // Each table holds its lines, so Word does not ask to update them
    assert.doesNotMatch(zipEntry(docx, "word/settings.xml"), /updateFields/);
    assert.match(
      xml,
      /TOC [^<]*\\f (?:&quot;)?D(?:(?!<\/w:sdt>).)*>A\.1 Install<(?:(?!<\/w:sdt>).)*PAGEREF/s,
    );
    assert.match(
      paragraph("Install"),
      /TC (?:"|&quot;)A\.1 Install(?:"|&quot;) \\f D \\l (?:"|&quot;)1/,
    );
    // Next to nothing where Word shows hidden text, but not marked hidden
    assert.match(
      paragraph("Install"),
      /<w:sz w:val="2"\/><w:szCs w:val="2"\/><\/w:rPr><w:instrText/,
    );
    assert.doesNotMatch(paragraph("Install"), /<w:vanish/);
    assert.match(
      paragraph("APPENDIX B"),
      /<w:keepNext\/>.*<w:jc w:val="right"\/>/s,
    );
    assert.match(paragraph("Set apart."), /<w:spacing w:val="10"\/>/);
    assert.match(paragraph("Kept whole"), /<w:suppressAutoHyphens\/>/);
    assert.match(paragraph("print(&quot;hello&quot;)"), /<w:pBdr>/);
    assert.doesNotMatch(
      paragraph("print(&quot;plain&quot;)"),
      /<w:pBdr>|<w:shd/,
    );
  },
);

const STYLED = `
#set page(width: 400pt, height: 500pt, margin: 50pt)
#set text(size: 12pt, lang: "en")
#set par(leading: 8pt, spacing: 8pt)
#set table(
  inset: (x: 5pt, y: 4pt),
  align: (_, y) => horizon + if y == 0 { center } else { left },
)
#show table: set text(size: 9pt)
#show figure.where(kind: table): set figure.caption(position: top)
#show figure.caption: set text(size: 9pt)
#show par: it => { show regex("[A-Z]{3,}"): emph; it }

#page(margin: (left: 20pt, rest: 50pt))[
  #align(right, block(align(left)[Written by \\ A. Student]))
]
Text before the table mentions "quoted NAT words" and #link("http://a.example")[an address].

#figure(caption: [Devices of the network])[
  #table(columns: 3,
    table.header[Name][Path][Count],
    [Router of the building and of all of its many floors and rooms], [first-long/second-long/third-long/fourth-long/fifth-long], [--],
    [Switch], [short], [2],
  )
]
`;

test(
  "carries what set and show rules do to pages, tables and words",
  needsLayout,
  async (t) => {
    const { dir } = await sampleProject(t);
    const file = path.join(dir, "main.typ");
    await writeFile(file, STYLED);
    const { blocks, style } = await readDocument(file, options);

    // The title page has a left margin of its own
    assert.equal(style.firstPage.margin.left, 20);
    assert.equal(style.page.margin.left, 50);
    const change = blocks.find((block) => block.type === "page-break");
    assert.equal(change.page.margin.left, 50);

    // A block set to the right, its text to the left
    const [written, text] = blocks.filter(
      (block) => block.type === "paragraph",
    );
    assert.equal(written.align, "left");
    assert.ok(written.indentLeft > 200, `${written.indentLeft}`);

    // Words a show rule styles, marks as printed, a link like the text
    const styled = text.content.filter((inline) => inline.type === "styled");
    assert.deepEqual(
      styled.map(({ style, content }) => [style, content[0].text]),
      [[{ italic: true }, "NAT"]],
    );
    const words = text.content.map((inline) => inline.text ?? "").join("");
    assert.match(words, /“quoted .*words”/);
    assert.equal(style.plainLinks, true);

    // A caption above its table looks as printed, and so do the cells
    const { caption, body } = blocks.find((block) => block.type === "figure");
    assert.equal(caption[0].style?.size, 9);
    const [table] = body;
    assert.equal(table.inset.top, 4);
    const [head, first] = table.rows;
    assert.deepEqual([head[0].align, head[0].valign], ["center", "horizon"]);
    assert.deepEqual([first[0].align, first[0].valign], ["left", "horizon"]);
    for (const cell of first)
      assert.equal(cell.content[0].content[0].style?.size, 9);
    const pitch = first[0].content[0].pitch;
    assert.ok(pitch > 13 && pitch < 15, `${pitch}`);
    assert.equal(first[1].content[0].pitch, pitch);
    // Its columns fill the page together
    const width = table.widths.reduce((sum, track) => sum + track.laidOut, 0);
    assert.ok(Math.abs(width - 300) < 0.5, `${width}`);

    const xml = zipEntry(
      await convert(file, { ...options, writer: docxWriter }),
      "word/document.xml",
    );
    const margins = [...xml.matchAll(/<w:pgMar [^>]*w:left="(\d+)"/g)];
    assert.deepEqual(
      margins.map((match) => match[1]),
      ["400", "1000"],
    );
  },
);

test(
  "a coloured or underlined link keeps Word's look of links",
  needsLayout,
  async (t) => {
    const { dir } = await sampleProject(t);
    const file = path.join(dir, "main.typ");
    for (const rule of ["underline", "set text(fill: blue)"]) {
      await writeFile(
        file,
        `#show link: ${rule}\nSome text around #link("http://a.example")[an address].\n`,
      );
      const { style } = await readDocument(file, options);
      assert.equal(style.plainLinks, undefined, rule);
    }
  },
);

test("a title page does not set the style of a short document", async (t) => {
  const { dir } = await sampleProject(t);
  const file = path.join(dir, "main.typ");
  await writeFile(
    file,
    `#set page(width: 400pt, height: 500pt, margin: 50pt)
#set text(size: 12pt)
#set par(leading: 8pt)
#page(margin: 20pt)[
  #set align(center)
  #set par(leading: 3pt)
  One

  Two

  Three

  Four
]
The first page of text.
#pagebreak()
The second page of text.
`,
  );
  const { style } = await readDocument(file, options);
  assert.equal(style.body.leading, 8);
  assert.equal(style.page.margin.left, 50);
});

test("columns are not measured by the table above", needsLayout, async (t) => {
  const { dir } = await sampleProject(t);
  const file = path.join(dir, "main.typ");
  // The heading of the second table's wide column is right of where the
  // first table's second column starts
  await writeFile(
    file,
    `#set align(center)
#table(columns: 3, [First column], [B], [Some more text here])
#table(columns: (auto, 200pt), [C], [Centred])
`,
  );
  const { blocks } = await readDocument(file, options);
  const [first, second] = blocks.filter((block) => block.type === "table");
  assert.ok(first.widths[0].laidOut > 60, `${first.widths[0].laidOut}`);
  assert.ok(second.widths[0].laidOut < 25, `${second.widths[0].laidOut}`);
});
