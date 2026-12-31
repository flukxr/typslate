import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { LAYOUT_ADAPTER, needsAdapter } from "./layout-adapter.mjs";

const part = (name) => import(`../packages/word-layout/dist/fit/${name}.js`);
const { commonWords, printedWords } = await part("words");
const { lineStarts, withHyphensAt, withSpacings } = await part("text");
const { withChange } = await part("properties");
const { findColumns } = await part("page");

const CLI = fileURLToPath(
  new URL("../packages/cli/dist/cli.js", import.meta.url),
);

test("finds the words two texts have in common", () => {
  const pairs = (a, b) => commonWords([...a], [...b]);
  assert.deepEqual(pairs("abc", "abc"), [
    [0, 0],
    [1, 1],
    [2, 2],
  ]);
  assert.deepEqual(pairs("", "abc"), []);
  assert.deepEqual(pairs("abc", "xyz"), []);
  const [a, b] = ["abcabba", "cbabac"];
  const common = pairs(a, b);
  assert.equal(common.length, 4);
  for (const [index, [x, y]] of common.entries()) {
    assert.equal(a[x], b[y]);
    if (index > 0) {
      assert.ok(x > common[index - 1][0]);
      assert.ok(y > common[index - 1][1]);
    }
  }
});

/** Lines of text as Typst reports them, 14 points apart. */
const page = (...lines) => ({
  width: 600,
  height: 800,
  items: lines.map((line, index) => ({
    t: "text",
    text: line,
    x: 50,
    y: 100 + 14 * index,
    w: 6 * line.length,
    size: 12,
  })),
});

const run = (text) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const textOf = (xml) =>
  [...xml.matchAll(/<w:t\b[^>]*>([^<]*)</g)].map((found) => found[1]).join("");

test("breaks words where Typst broke them, but not before a hyphen", () => {
  const words = printedWords(
    [page("a time-", "consuming docu-", "ment &", "more")],
    undefined,
  );
  assert.equal(words.filter(({ startsLine }) => startsLine).length, 4);
  const paragraph = `<w:p>${run("a time-consuming ")}${run("document &amp; more")}</w:p>`;
  const starts = lineStarts(paragraph, words, 0, words.length - 1);
  assert.deepEqual(
    starts.map(({ at, hyphen }) => [at, hyphen]),
    [
      [0, false],
      [7, false],
      [21, true],
      [28, false],
    ],
  );
  const broken = withHyphensAt(
    paragraph,
    starts.flatMap(({ at, hyphen }) => (hyphen ? [at] : [])),
  );
  assert.equal(broken.match(/<w:softHyphen\/>/g).length, 1);
  assert.match(
    broken,
    />docu<\/w:t><w:softHyphen\/><w:t [^>]*>ment &amp; more</,
  );
  assert.match(broken, /^<w:p><w:pPr><w:suppressAutoHyphens\/><\/w:pPr>/);
  assert.equal(textOf(broken), textOf(paragraph));
});

test("sets letters apart from place to place, and keeps the text", () => {
  const bold = '<w:rPr><w:b/><w:sz w:val="24"/></w:rPr>';
  const paragraph = `<w:p><w:r>${bold}<w:t>one &lt;two&gt;</w:t><w:tab/></w:r>${run("three")}</w:p>`;
  const spaced = withSpacings(paragraph, [
    { at: 0, value: 0 },
    { at: 4, value: -2 },
    { at: 10, value: 3 },
  ]);
  assert.equal(textOf(spaced), textOf(paragraph));
  assert.match(
    spaced,
    /<w:b\/><w:spacing w:val="-2"\/><w:sz w:val="24"\/><\/w:rPr><w:t [^>]*>&lt;two&gt;<\/w:t><w:tab\/>/,
  );
  assert.match(spaced, /<w:spacing w:val="3"\/><\/w:rPr><w:t [^>]*>three/);
  // Back to where it was
  assert.doesNotMatch(
    withSpacings(spaced, [{ at: 0, value: 0 }]),
    /<w:spacing/,
  );
});

test("puts the properties of a paragraph in the order of the format", () => {
  const change = { before: 40, pageBreakBefore: true };
  assert.equal(
    withChange("<w:p/>", change),
    '<w:p><w:pPr><w:pageBreakBefore/><w:spacing w:before="40"/></w:pPr></w:p>',
  );
  const styled =
    '<w:p><w:pPr><w:pStyle w:val="A"/><w:keepNext/><w:spacing w:before="1" w:after="2"/><w:jc w:val="left"/><w:rPr><w:spacing w:val="5"/></w:rPr></w:pPr></w:p>';
  assert.equal(
    withChange(styled, change),
    '<w:p><w:pPr><w:pStyle w:val="A"/><w:keepNext/><w:pageBreakBefore/><w:spacing w:after="2" w:before="40"/><w:jc w:val="left"/><w:rPr><w:spacing w:val="5"/></w:rPr></w:pPr></w:p>',
  );
});

test("sees two columns, and no more than there are", () => {
  const column = (x, from) =>
    Array.from({ length: 20 }, (_, index) => ({
      t: "text",
      text: "words",
      x,
      y: from + 12 * index,
      w: 230,
      size: 10,
    }));
  const title = { t: "text", text: "Title", x: 150, y: 80, w: 300, size: 20 };
  const items = [title, ...column(60, 120), ...column(310, 120)];
  assert.deepEqual(findColumns([{ width: 600, height: 800, items }]), {
    gap: 20,
    titleEnd: 80,
  });
  assert.equal(findColumns([page(...Array(40).fill("a line"))]), undefined);
});

const cli = (...args) =>
  promisify(execFile)(process.execPath, [CLI, ...args]).then(
    ({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
    ({ code, stdout, stderr }) => ({ code, stdout, stderr }),
  );

test("--match-typst needs a DOCX and the layout", async (t) => {
  const { input } = await sampleProject(t);
  for (const [args, message] of [
    [["-t", "md"], /for the format docx only/],
    [["--no-layout"], /does not go with --no-layout/],
    [["--no-word-pages"], /does not go with --no-word-pages/],
  ]) {
    const { code, stderr } = await cli(input, "--match-typst", ...args);
    assert.equal(code, 1);
    assert.match(stderr, message);
  }
});

const SENTENCE =
  "Typst breaks paragraphs as a whole, whereas Word goes from line to line and takes what it can get. ";
const PAPER = `#set page(width: 400pt, height: 300pt, margin: 40pt)
#set par(justify: true)
#set text(hyphenate: true, lang: "en")
= First
${SENTENCE.repeat(9)}

*Bold words* and ${SENTENCE.repeat(9)}
#table(columns: 2, [one], [two], [three], [four])
= Second
${SENTENCE.repeat(5)}
`;

test(
  "--match-typst writes Typst's fonts and pages, and the same text",
  {
    skip:
      needsAdapter ||
      (!existsSync(
        path.join(process.env.SystemRoot ?? "C:/Windows", "Fonts", "times.ttf"),
      )
        ? "needs the fonts of Windows"
        : false),
  },
  async (t) => {
    const { dir } = await sampleProject(t);
    const input = path.join(dir, "paper.typ");
    await writeFile(input, PAPER);
    const convert = async (name, ...options) => {
      const output = path.join(dir, name);
      const { code, stdout, stderr } = await cli(
        input,
        "-o",
        output,
        "--layout-adapter",
        LAYOUT_ADAPTER,
        "--json",
        ...options,
      );
      assert.equal(code, 0, stderr);
      return {
        docx: await readFile(output),
        notes: JSON.parse(stdout).diagnostics.map(({ message }) => message),
      };
    };
    const [plain, matched] = await Promise.all([
      convert("plain.docx"),
      convert("matched.docx", "--match-typst"),
    ]);
    const xmlOf = ({ docx }) => zipEntry(docx, "word/document.xml");
    assert.equal(textOf(xmlOf(matched)), textOf(xmlOf(plain)));

    assert.doesNotMatch(
      zipEntry(plain.docx, "word/settings.xml"),
      /<w:embedTrueTypeFonts/,
    );
    const table = zipEntry(matched.docx, "word/fontTable.xml");
    assert.match(
      table,
      /<w:font w:name="Libertinus Serif">.*<w:embedRegular .*<w:embedBold /,
    );
    assert.ok(zipEntry(matched.docx, "word/fonts/font1.odttf").length > 1000);

    const note = matched.notes.find((message) => /were fitted/.test(message));
    const [, after, before] = /are (\d+) % alike, before (\d+) %/.exec(note);
    assert.ok(Number(after) >= 95, note);
    assert.ok(Number(after) >= Number(before), note);
  },
);
