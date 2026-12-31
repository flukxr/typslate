/** What only Typst's evaluation tells: captions, references, sizes a template sets. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { Journal } from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { crc32, deflateSync } from "node:zlib";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { LAYOUT_ADAPTER, convert, readDocument } from "./pipeline-helpers.mjs";

/** Without the layout adapter and, where there is one, with it. */
const MODES = [{ layout: false }, ...(LAYOUT_ADAPTER ? [{}] : [])];

const textOf = (value) =>
  Array.isArray(value)
    ? value.map(textOf).join("")
    : (value?.text ?? textOf(value?.content ?? []));

const plain = (text) => text?.replace(/\s/g, " ");

/** A document as each mode reads it, with what was noted but for frames. */
async function documents(t, ...lines) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "drawn.typ");
  await writeFile(input, [...lines, ""].join("\n"));
  return Promise.all(
    MODES.map(async (options) => {
      const journal = new Journal();
      const { blocks } = await readDocument(input, { ...options, journal });
      return {
        blocks,
        codes: journal.diagnostics
          .map(({ code }) => code)
          .filter((code) => code !== "frame"),
      };
    }),
  );
}

/** Numbers of figures in chapters, as Russian theses have them. */
const TEMPLATE = [
  '#set heading(numbering: "1")',
  "#set figure(supplement: [Рисунок])",
  "#set figure.caption(separator: [ – ])",
  "#show figure.where(kind: table): set figure.caption(position: top)",
  '#let numbered(it, at) = numbering("1.1", counter(heading).at(at).first(), it.counter.at(at).first())',
  "#show figure.caption: c => context [",
  "  #c.supplement #numbered(c, here())",
  "  #c.separator #c.body",
  "]",
  "#show ref: it => link(it.element.location(), numbered(it.element, it.element.location()))",
];

test("a caption a show rule draws keeps its name, number and place", async (t) => {
  for (const { blocks, codes } of await documents(
    t,
    ...TEMPLATE,
    "= Обзор",
    "Текст перед рисунком.",
    "#figure(rect[Схема], caption: [Устройство стенда])",
    "Текст между ними.",
    "#figure(table(columns: 2)[Имя][Число], caption: [Состав набора], supplement: [Таблица])",
    "Текст после таблицы.",
  )) {
    const figures = blocks.filter(({ type }) => type === "figure");
    assert.deepEqual(
      figures.map(({ captionPrefix, caption }) => [
        plain(captionPrefix),
        textOf(caption),
      ]),
      [
        ["Рисунок 1.1 – ", "Устройство стенда"],
        ["Таблица 1.1 – ", "Состав набора"],
      ],
    );
    assert.equal(figures[1].captionPosition, "top");
    assert.notEqual(figures[0].captionPosition, "top");
    assert.deepEqual(codes, []);
  }
});

test("a name in brackets after the number of a figure keeps them", async (t) => {
  for (const { blocks } of await documents(
    t,
    '#set heading(numbering: "1.")',
    '#show figure.where(kind: "theorem"): it => block(width: 100%, align(left)[',
    "  *Теорема #context counter(heading).display()#context it.counter.display()* (#it.caption.body). #it.body",
    "])",
    "= Глава",
    "Текст перед теоремой.",
    '#figure(kind: "theorem", supplement: [Теорема], caption: [Эйлер])[Сумма равна двум.]',
    "Текст после неё.",
  )) {
    const theorem = blocks.find(({ type }) => type === "figure");
    assert.equal(plain(theorem.captionPrefix), "Теорема 1.1 (");
    assert.equal(textOf(theorem.caption), "Эйлер)");
    assert.equal(theorem.captionPosition, "top");
  }
});

test("a reference a show rule draws has the text it prints", async (t) => {
  for (const { blocks, codes } of await documents(
    t,
    ...TEMPLATE,
    "= Обзор",
    "Стенд (рисунок @stand) собран по схеме на рисунке @plan. Далее текст.",
    "#figure(rect[Схема], caption: [Устройство стенда]) <stand>",
    "#figure(rect[План], caption: [План стенда]) <plan>",
  )) {
    assert.equal(
      textOf(blocks[1]),
      "Стенд (рисунок 1.1) собран по схеме на рисунке 1.2. Далее текст.",
    );
    assert.deepEqual(codes, []);
  }
});

/** The text of the paragraphs, of those in lists and tables as well. */
const paragraphsOf = (value) =>
  Array.isArray(value)
    ? value.flatMap(paragraphsOf)
    : value?.type === "paragraph"
      ? [plain(textOf(value.content))]
      : value && typeof value === "object"
        ? Object.values(value).flatMap(paragraphsOf)
        : [];

/** A rule that draws references and one that draws captions, not centred. */
const DRAWN = [
  "#show ref: it => [рис. #it.element.counter.at(it.element.location()).first()]",
  "#show figure.caption: it => align(center)[Рис. #context it.counter.display() — #it.body]",
];

test("a reference that ends a paragraph takes nothing of what follows", async (t) => {
  for (const { blocks, codes } of await documents(
    t,
    ...DRAWN,
    "Устройство стенда вместе с его питанием, проводкой и всеми датчиками показано на @plan",
    "",
    "#figure(rect[Схема], caption: [План]) <plan>",
    "",
    "Числа собраны на @plan",
    "",
    "#table(columns: 2, [1], [2], [см. @plan], [@plan])",
    "",
    "- датчик на @plan",
    "- @plan без датчика",
    "",
    "Формула $n = 12$ и @plan",
    "$ x = 25 $",
    "@plan показывает её.",
  )) {
    assert.deepEqual(paragraphsOf(blocks), [
      "Устройство стенда вместе с его питанием, проводкой и всеми датчиками показано на рис. 1",
      "Схема",
      "Числа собраны на рис. 1",
      "1",
      "2",
      "см. рис. 1",
      "рис. 1",
      "датчик на рис. 1",
      "рис. 1 без датчика",
      "Формула  и рис. 1",
      "рис. 1 показывает её.",
    ]);
    assert.deepEqual(codes, []);
    const figure = blocks.find(({ type }) => type === "figure");
    assert.equal(plain(figure.captionPrefix), "Рис. 1 — ");
  }
});

test("references side by side have a text each", async (t) => {
  for (const { blocks, codes } of await documents(
    t,
    DRAWN[0],
    "Сначала @one @two, потом #context [вот тут] @one и дальше.",
    "#figure(rect[Схема], caption: [План]) <one>",
    "#figure(rect[Схема], caption: [Вид]) <two>",
  )) {
    assert.equal(
      textOf(blocks[0]),
      "Сначала рис. 1 рис. 2, потом вот тут рис. 1 и дальше.",
    );
    const [first, second] = blocks[0].content.filter(
      ({ type }) => type === "ref",
    );
    assert.deepEqual([first.text, second.text], ["рис. 1", "рис. 2"]);
    assert.deepEqual(codes, []);
  }
});

test("a reference a rule leaves to Typst keeps its own text", async (t) => {
  for (const { blocks } of await documents(
    t,
    DRAWN[0],
    "Смотри @one#footnote[Или @one тоже.] здесь.",
    "#figure(rect[Схема], caption: [План]) <one>",
  ))
    assert.match(textOf(blocks[0]), /^Смотри рис\. 1.*здесь\.$/);
});

test("a context block in a figure does not take the label of its caption", async (t) => {
  for (const { blocks } of await documents(
    t,
    DRAWN[1],
    "Текст перед рисунком.",
    "#figure(context [Тело], caption: [План])",
    "Текст после него.",
  )) {
    assert.deepEqual(paragraphsOf(blocks), [
      "Текст перед рисунком.",
      "Тело",
      "Текст после него.",
    ]);
    assert.equal(plain(blocks[1].captionPrefix), "Рис. 1 — ");
  }
});

test("the text above a caption is not taken for its number", async (t) => {
  for (const { blocks } of await documents(
    t,
    "#show figure.caption: it => align(center, it.body)",
    "#context [Схема показана на рис. 1]",
    "",
    "#figure(rect[Схема], caption: [План])",
  )) {
    assert.equal(textOf(blocks[0]), "Схема показана на рис. 1");
    assert.equal(blocks[1].captionPrefix, undefined);
  }
});

test("a reference printed as much text keeps the name of its label", async (t) => {
  const [{ blocks, codes }] = await documents(
    t,
    `#show ref: [${"много слов ".repeat(9)}]`,
    "= Обзор <sec>",
    "Смотри @sec, там всё.",
  );
  assert.equal(
    blocks[1].content.find(({ type }) => type === "ref").text,
    undefined,
  );
  assert.deepEqual(codes, ["reference-text"]);
});

test("the title of the contents is not looked for in the text", async (t) => {
  const words = Array.from(
    { length: 60 },
    (_, index) => `Абзац ${index} с _курсивом_ и ссылкой [${index}].`,
  );
  for (const { blocks } of await documents(
    t,
    "#outline(title: [Оглавление])",
    "= Введение",
    ...words.flatMap((word) => [word, ""]),
    "#align(center)[Оглавление]",
    "",
    "Последний абзац [7] с текстом.",
  )) {
    const texts = blocks
      .filter(({ type }) => type === "paragraph")
      .map(({ content }) => textOf(content));
    assert.deepEqual(texts, [
      ...words.map((word) => word.replaceAll("_", "")),
      "Оглавление",
      "Последний абзац [7] с текстом.",
    ]);
  }
});

test("a block of code is not what the context block before it prints", async (t) => {
  const code = ["def f(a, b):", '    """Сумма."""', "    return a + b"];
  for (const { blocks } of await documents(
    t,
    "= Приложение",
    "#context { counter(figure).update(0) }",
    "#figure([",
    "```python",
    ...code,
    "```",
    "], caption: [Код модели])",
    "Текст #context [после] кода.",
    "",
    "#context [До кода.]",
    "",
    "```",
    ...code,
    "```",
  )) {
    const own = blocks.filter(({ type }) => type === "paragraph").map(textOf);
    assert.deepEqual(
      own.filter((text) => text !== ""),
      ["Текст после кода.", "До кода."],
    );
    assert.equal(blocks.at(-1).text, code.join("\n"));
  }
});

test("code in a line a context block prints is not the block after it", async (t) => {
  for (const { blocks } of await documents(
    t,
    "Вводный текст.",
    "",
    "#context [Команда `npm install` ставит пакеты.]",
    "",
    "```",
    "npm install",
    "```",
    "Конец.",
  )) {
    assert.equal(textOf(blocks[1]), "Команда npm install ставит пакеты.");
    assert.equal(blocks[2].type, "code-block");
  }
});

test("the title of contents a template draws is not of the text before", async (t) => {
  for (const { blocks } of await documents(
    t,
    "#show outline: it => { strong(it.title); context for h in query(heading) [#h.body \\ ] }",
    "#context [Город, 2026]",
    "#outline(title: [Содержание])",
    "= Введение",
    "Текст.",
  ))
    assert.equal(textOf(blocks[0]), "Город, 2026");
});

test("a set rule gives the depth of the contents", async (t) => {
  for (const { blocks } of await documents(
    t,
    "#set outline(depth: 2)",
    "#outline()",
    "= Глава",
    "== Раздел",
    "=== Пункт",
    "Текст.",
  ))
    assert.equal(blocks[0].depth, 2);
});

test("spaces a show rule puts around a bare separator are kept", async (t) => {
  if (!LAYOUT_ADAPTER) return t.skip("no layout adapter");
  const documentsOf = await documents(
    t,
    "#set figure.caption(separator: [–])",
    "#show figure.caption: c => [#c.supplement #context c.counter.display() #c.separator #c.body]",
    "#figure(rect[Схема], caption: [Устройство стенда])",
  );
  for (const { blocks } of documentsOf)
    assert.equal(plain(blocks[0].captionPrefix), "Figure 1 – ");
});

test("lines of code keep their distance", async (t) => {
  for (const { blocks } of await documents(
    t,
    "#set par(leading: 1em)",
    '#show raw: set text(size: 10pt, top-edge: 10pt, bottom-edge: "baseline")',
    "До листинга.",
    "```python",
    "def main():",
    "    print(1)",
    "    return 2",
    "```",
    // A show rule prints other letters: such code is not found
    '#show raw.where(lang: "c"): it => { show "one": "два"; it }',
    "Между ними.",
    "```c",
    "one;",
    "two;",
    "```",
  )) {
    assert.equal(blocks[1].pitch, 20);
    assert.equal(blocks[3].pitch, 20);
  }
});

test("words a show rule sets apart keep the space between them", async (t) => {
  for (const { blocks } of await documents(
    t,
    "#set text(size: 14pt)",
    "Обычный текст документа, которого в нём больше всего.",
    "",
    '#[#set text(size: 12pt); #show regex("[a-zA-Z]+"): emph',
    "Модели Google Gemini и New York Times в тексте.]",
  ))
    assert.equal(
      textOf(blocks[1].content),
      "Модели Google Gemini и New York Times в тексте.",
    );
});

test("what ends a paragraph is not what starts the next", async (t) => {
  for (const { blocks } of await documents(
    t,
    "Выросло на #context [двадцать]",
    "",
    "#context [96]% случаев верны.",
  ))
    assert.deepEqual(
      blocks.map(({ content }) => textOf(content)),
      ["Выросло на двадцать", "96% случаев верны."],
    );
});

/** The size of each picture in a DOCX, in points. */
const picturesIn = (docx) =>
  [
    ...zipEntry(docx, "word/document.xml").matchAll(
      // From EMU; pixels of a 96th of an inch are the finest step
      /<wp:extent cx="(\d+)" cy="(\d+)"/g,
    ),
  ].map(([, ...sides]) => sides.map((side) => Math.round(side / 12700)));

/** A grey PNG of `width` by `height` pixels, with `perInch` where given. */
function png(width, height, perInch) {
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  const resolution = Buffer.alloc(9, 1);
  resolution.writeUInt32BE(Math.round((perInch ?? 0) / 0.0254));
  resolution.writeUInt32BE(Math.round((perInch ?? 0) / 0.0254), 4);
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", header),
    ...(perInch ? [chunk("pHYs", resolution)] : []),
    chunk("IDAT", deflateSync(Buffer.alloc((width + 1) * height))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("pictures have the size Typst gives them", async (t) => {
  const { dir } = await sampleProject(t);
  await writeFile(path.join(dir, "plain.png"), png(200, 100));
  await writeFile(path.join(dir, "fine.png"), png(200, 100, 144));
  const input = path.join(dir, "pictures.typ");
  await writeFile(
    input,
    [
      "#set page(width: 500pt, height: 700pt, margin: 50pt)",
      '#image("plain.png", width: 50%)',
      '#image("plain.png", height: 30pt)',
      '#image("plain.png", width: 40pt, height: 40pt, fit: "stretch")',
      '#image("plain.png")',
      '#image("fine.png")',
      "",
    ].join("\n"),
  );
  for (const options of MODES) {
    const docx = await convert(input, { ...options, writer: docxWriter });
    assert.deepEqual(picturesIn(docx), [
      [200, 100],
      [60, 30],
      [40, 40],
      [200, 100],
      [100, 50],
    ]);
  }
});

test("pictures are fit into what is around them", async (t) => {
  const { dir } = await sampleProject(t);
  await writeFile(path.join(dir, "wide.png"), png(200, 100));
  await writeFile(path.join(dir, "tall.png"), png(400, 3000));
  const input = path.join(dir, "fit.typ");
  await writeFile(
    input,
    [
      "#set page(width: 500pt, height: 700pt, margin: 50pt)",
      "Текст.",
      '#block(width: 50%, inset: 10pt, image("wide.png", width: 100%))',
      '#align(center, block(width: 120pt, image("wide.png", width: 50%)))',
      '#image("wide.png", width: 300pt, height: 50pt, fit: "contain")',
      '#image("tall.png")',
      "",
    ].join("\n"),
  );
  for (const options of MODES) {
    const { blocks } = await readDocument(input, options);
    assert.deepEqual(
      blocks.flatMap(({ type, align }) => (type === "image" ? [align] : [])),
      ["start", "center", "start", "start"],
    );
    const docx = await convert(input, { ...options, writer: docxWriter });
    assert.deepEqual(picturesIn(docx), [
      [180, 90],
      [60, 30],
      [100, 50],
      [80, 600],
    ]);
  }
});

/** The head of a JPEG a camera held on its side saved, of 300 by 200. */
function photo(orientation) {
  const exif = Buffer.from(
    "4578696600004d4d002a00000008000101120003000000010000000000000000",
    "hex",
  );
  exif.writeUInt16BE(orientation, 24);
  const part = (marker, data) => {
    const length = Buffer.alloc(2);
    length.writeUInt16BE(data.length + 2);
    return Buffer.concat([Buffer.from([0xff, 0xff, marker]), length, data]);
  };
  return Buffer.concat([
    Buffer.from("ffd8", "hex"),
    part(0xe1, exif),
    part(0xc0, Buffer.from("0800c8012c01011100", "hex")),
    Buffer.from("ffd9", "hex"),
  ]);
}

test("a photo is turned as the camera says", async (t) => {
  const { dir } = await sampleProject(t);
  await writeFile(path.join(dir, "side.jpg"), photo(6));
  await writeFile(path.join(dir, "over.jpg"), photo(3));
  const image = (source) => ({ type: "image", source });
  const docx = await docxWriter.write(
    { blocks: [image("side.jpg"), image("over.jpg")] },
    { baseDir: dir },
  );
  const xml = zipEntry(Buffer.from(docx), "word/document.xml");
  assert.deepEqual(xml.match(/<a:xfrm [^>]*rot="\d+"/g)?.length, 2);
  assert.match(xml, /rot="5400000"[^]*rot="10800000"/);
  // Word takes the sizes from before the turn
  assert.deepEqual(picturesIn(Buffer.from(docx)), [
    [300, 200],
    [300, 200],
  ]);
});
