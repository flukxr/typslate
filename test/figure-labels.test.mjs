/** What a show rule prints in front of a figure, such as a theorem. */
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

async function write(t, ...lines) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "rules.typ");
  await writeFile(input, [...lines, ""].join("\n"));
  return input;
}

/** The blocks of a document as each mode reads them. */
async function read(t, ...lines) {
  const input = await write(t, ...lines);
  return Promise.all(
    MODES.map(async (options) => (await readDocument(input, options)).blocks),
  );
}

const textOf = (value) =>
  Array.isArray(value)
    ? value.map(textOf).join("")
    : value?.type === "text"
      ? value.text
      : textOf(value?.content ?? value?.body ?? []);

const PARAGRAPH = `#${"Слова обычного абзаца, "
  .repeat(12)
  .replace(/^/, "par[")}]`;

test("blocks of context side by side each keep what they print", async (t) => {
  for (const blocks of await read(
    t,
    "#[*#context [Лемма] #context [2]*. Доказана.]",
    "",
    PARAGRAPH,
  )) {
    const [strong] = blocks[0].content;
    assert.deepEqual(strong.content.map(textOf), ["Лемма", " ", "2"]);
  }
});

const THEOREMS = [
  '#set heading(numbering: "1")',
  '#show figure.where(kind: "theorem"): set align(start)',
  '#show figure.where(kind: "theorem"): it => block({',
  "  strong({ it.supplement; [ ]; it.counter.display(it.numbering); [.] })",
  "  [ ]",
  "  emph(it.body)",
  "})",
  "#let theorem(body) = figure(",
  '  body, kind: "theorem", supplement: [Theorem],',
  '  numbering: n => counter(heading).display() + "." + str(n),',
  ")",
  "= Числа",
  "Текст до теоремы.",
  "#theorem[Квадрат числа не отрицателен.] <square>",
  "По @square это так.",
  "#theorem[",
  "  Первый абзац второй теоремы.",
  "",
  "  Второй её абзац.",
  "]",
  "#context [Напечатано на странице.]",
  "",
  "#theorem[$x^2 >= 0$ для любого $x$.]",
];

test("a figure without a caption keeps the number a show rule prints", async (t) => {
  for (const blocks of await read(t, ...THEOREMS)) {
    const figures = blocks.filter(({ type }) => type === "figure");
    assert.deepEqual(
      figures.map(({ body }) => textOf(body[0]).slice(0, 26)),
      [
        "Theorem 1.1. Квадрат числа",
        "Theorem 1.2. Первый абзац ",
        "Theorem 1.3.  для любого .",
      ],
    );
    assert.equal(textOf(figures[1].body[1]), "Второй её абзац.");
    // What was printed before the theorem is not taken for its number, nor
    // the word "Theorem" of its settings for text of the page
    const between = blocks.filter(({ type }) => type === "paragraph");
    assert.deepEqual(between.map(textOf), [
      "Текст до теоремы.",
      "По  это так.",
      "Напечатано на странице.",
    ]);
  }
});

test("the number of a theorem looks as printed, with the bookmark on it", async (t) => {
  const input = await write(t, ...THEOREMS);
  for (const options of MODES) {
    const xml = zipEntry(
      await convert(input, { writer: docxWriter, ...options }),
      "word/document.xml",
    );
    const paragraph = xml
      .match(/<w:p>.*?<\/w:p>|<w:p .*?<\/w:p>/gs)
      .find((candidate) => candidate.includes("Квадрат числа"));
    const run = paragraph
      .match(/<w:r>.*?<\/w:r>/gs)
      .find((candidate) => candidate.includes("Theorem 1.1."));
    assert.ok(run);
    // Evaluation does not see that `strong` is around it
    assert.equal(run.includes("<w:b/>"), options.layout !== false);
    const anchor = /<w:hyperlink[^>]* w:anchor="([^"]+)"/.exec(xml)?.[1];
    assert.ok(anchor);
    assert.ok(paragraph.includes(`w:name="${anchor}"`));
  }
});

test("a number printed where it is not looked for is noted", async (t) => {
  const input = await write(
    t,
    '#show figure.where(kind: "lemma"): it => block({',
    "  [*#it.counter.display(it.numbering) #it.supplement.* ]",
    "  it.body",
    "})",
    '#figure([Верна.], kind: "lemma", supplement: [Лемма], numbering: "1")',
    PARAGRAPH,
  );
  for (const options of MODES) {
    const journal = new Journal();
    const { blocks } = await readDocument(input, { ...options, journal });
    assert.equal(textOf(blocks[0].body), "Лемма. Верна.");
    assert.deepEqual(
      journal.diagnostics.map(({ code, severity }) => [code, severity]),
      [["figure-label", "approximated"]],
    );
  }
});

test("a caption whose number is not found is noted", async (t) => {
  const input = await write(
    t,
    "#show figure.caption: it => [*#it.counter.display()* #it.body]",
    "#figure([Первый.], caption: [Своя подпись])",
    "#set figure(numbering: none)",
    "#figure([Второй.], caption: [Без номера])",
    PARAGRAPH,
  );
  const journal = new Journal();
  const { blocks } = await readDocument(input, {
    layout: false,
    journal,
  });
  assert.equal(blocks[0].captionPrefix, undefined);
  assert.deepEqual(
    journal.diagnostics.map(({ code, samples }) => [code, samples]),
    [["caption-number", ["Своя подпись"]]],
  );
});

test("quotes and capitals in a caption do not hide its number", async (t) => {
  const figure = (caption) => `#figure([${PARAGRAPH}], caption: ${caption})`;
  for (const blocks of await read(
    t,
    figure(`[Схема "сервера" и it's]`),
    figure('["Сервер"]'),
    figure("upper[большие]"),
    figure("[Итог]"),
  ))
    assert.deepEqual(
      blocks.map(({ captionPrefix }) => captionPrefix.replace(/\s/g, " ")),
      [1, 2, 3, 4].map((number) => `Figure ${number}: `),
    );
});

/** Theorems numbered through, as many templates print them. */
const RULES = [
  '#show figure.where(kind: "theorem"): it => block(width: 100%, align(',
  '  left, [*#it.supplement #context it.counter.display("1").* #it.body],',
  "))",
  "#let theorem(body) = figure(",
  '  kind: "theorem", supplement: "Теорема", numbering: "1", body,',
  ")",
];

test("a footnote does not take the text after it, nor a theorem its text", async (t) => {
  for (const blocks of await read(
    t,
    ...RULES,
    "Введение#footnote[Первая сноска.] к работе.",
    "",
    "#theorem[Числа равны сами себе.]",
    "",
    "#theorem[$a = b$#footnote[Доказано раньше.]]",
    "",
    "#theorem[#footnote[Из книги.] Слова теоремы.]",
    "",
    "#[#set align(right); Подпись автора]",
    "",
    PARAGRAPH,
    "",
    PARAGRAPH,
  )) {
    const notes = [];
    const visible = (value) =>
      Array.isArray(value)
        ? value.map(visible).join("")
        : value?.type === "footnote"
          ? (notes.push(textOf(value.content)), "*")
          : value?.type === "math"
            ? "="
            : value?.type === "text"
              ? value.text
              : visible(value?.content ?? value?.body ?? []);
    assert.deepEqual(blocks.slice(0, 5).map(visible), [
      "Введение* к работе.",
      "Теорема 1. Числа равны сами себе.",
      "Теорема 2. =*",
      "Теорема 3. * Слова теоремы.",
      "Подпись автора",
    ]);
    assert.deepEqual(notes, [
      "Первая сноска.",
      "Доказано раньше.",
      "Из книги.",
    ]);
    assert.equal(blocks[4].align, "right");
  }
});

test("only the name and the number of a theorem stand before its text", async (t) => {
  for (const blocks of await read(
    t,
    ...RULES,
    '#show figure.where(kind: "part"): it => context block(width: 100%, align(',
    "  left, [*#it.supplement #counter(heading).display()." +
      '#context it.counter.display("1").* #it.body],',
    "))",
    '#show figure.where(kind: "proof"): it => block(width: 100%, align(',
    "  left, [_#it.supplement._ #it.body],",
    "))",
    '#let part(body) = figure(kind: "part", supplement: "Лемма", numbering: "1", body)',
    '#let proof(body) = figure(kind: "proof", supplement: "Доказательство", numbering: none, body)',
    '#set text(lang: "ru")',
    '#set heading(numbering: "1")',
    "= Глава",
    "#part[$c = d$ всегда.]",
    "#part[$c = d$.]",
    "#theorem[",
    "  + Первое утверждение.",
    "  + Второе утверждение.",
    "]",
    "#theorem[",
    "  - Без номера.",
    "]",
    '#theorem["Слова" в кавычках.]',
    "#proof[$x = x$, что и требовалось.]",
    "#proof[Очевидно.]",
    "",
    PARAGRAPH,
  )) {
    const shown = (value) =>
      Array.isArray(value)
        ? value.map(shown).join("")
        : value?.type === "list"
          ? `|${value.items.map(shown).join("|")}`
          : value?.type === "math"
            ? "="
            : value?.type === "text"
              ? value.text.replace(/[«»]/g, '"')
              : shown(value?.content ?? value?.body ?? []);
    assert.deepEqual(blocks.slice(1, 8).map(shown), [
      "Лемма 1.1. = всегда.",
      "Лемма 1.2. =.",
      "Теорема 1.|Первое утверждение.|Второе утверждение.",
      "Теорема 2.|Без номера.",
      'Теорема 3. "Слова" в кавычках.',
      "Доказательство. =, что и требовалось.",
      "Доказательство. Очевидно.",
    ]);
  }
});

test("a number in a numbering of the rule's own stands before a list", async (t) => {
  for (const blocks of await read(
    t,
    '#show figure.where(kind: "ex"): it => align(left)[',
    '  #it.supplement #context it.counter.display("A"). #it.body',
    "]",
    '#let ex(body) = figure(kind: "ex", supplement: "Пример", body)',
    "#ex[Слова примера.]",
    "#ex[",
    "- пункт",
    "]",
    "#ex[",
    "+ пункт",
    "]",
    PARAGRAPH,
  ))
    assert.deepEqual(
      blocks.slice(0, 3).map(({ body }) => textOf(body[0])),
      ["Пример A. Слова примера.", "Пример B.", "Пример C."],
    );
});

test("the marker of a list is not taken for what a context block prints", async (t) => {
  for (const blocks of await read(
    t,
    "Всего страниц: #context counter(page).final().first()",
    "- первый",
    "- #context [второй]",
    "- #context [третий] и слово",
    "",
    "Итог #context [работы:]",
    "+ раз",
    "+ #context [два]",
    "",
    "Конец #context [7)]",
    "",
    PARAGRAPH,
  )) {
    const listed = (block) =>
      block.type === "list" ? block.items.map(textOf) : textOf(block);
    assert.deepEqual(blocks.slice(0, 5).map(listed), [
      "Всего страниц: 1",
      ["первый", "второй", "третий и слово"],
      "Итог работы:",
      ["раз", "два"],
      "Конец 7)",
    ]);
  }
});

test("a short word after a theorem's title does not shift the next numbers", async (t) => {
  for (const blocks of await read(
    t,
    '#show figure.where(kind: "th"): it => align(left)[',
    "  *#it.supplement #context it.counter.display()*",
    "  #if it.caption != none [(#it.caption.body)] #it.body",
    "]",
    '#let th(body, name: none) = figure(body, kind: "th",',
    '  supplement: "Теорема", caption: name)',
    "#th(name: [Лагранж])[Для $G$ это верно.]",
    "Текст между ними.",
    "#th[Для $G$ это верно.]",
    "#th[Для $G$ это верно.]",
  ))
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "figure")
        .map(({ body }) => textOf(body[0]).slice(0, 14).trim()),
      ["Для  это верно", "Теорема 2 Для", "Теорема 3 Для"],
    );
});

test("a context block that starts an item keeps all it prints", async (t) => {
  for (const blocks of await read(
    t,
    "#let todo(it) = context [TODO: #it]",
    "#let index(it) = context if false [#it]",
    "= Введение",
    "Первый абзац работы.",
    "",
    "- #context [2024--2025 гг.] сбор данных",
    "- #context [Дано:] масса",
    "- #context [процессор (ЦП)] считает",
    "- #index[термин] пункт",
    "- #context [a = b, 50 %] готово",
    "",
    "Второй абзац.",
    "+ #context [Рис. 2] показывает",
    "+ #context [1.] первая",
    "+ #todo[дописать]",
    "+ #index[термин] пункт",
    "+ #todo[проверить]",
    "",
    PARAGRAPH,
  )) {
    const items = blocks
      .filter(({ type }) => type === "list")
      .flatMap((list) =>
        list.items.map((item) => textOf(item).replace(/\s/g, "").trim()),
      );
    assert.deepEqual(items, [
      "2024–2025гг.сборданных",
      "Дано:масса",
      "процессор(ЦП)считает",
      "пункт",
      "a=b,50%готово",
      "Рис.2показывает",
      "1.первая",
      "TODO:дописать",
      "пункт",
      "TODO:проверить",
    ]);
  }
});

test("two theorems of one name do not hide those between them", async (t) => {
  for (const blocks of await read(
    t,
    '#show figure.where(kind: "th"): it => align(left)[',
    "  *#it.supplement #context it.counter.display()*",
    "  #if it.caption != none [(#it.caption.body)] #it.body",
    "]",
    '#let th(body, name: none) = figure(body, kind: "th",',
    '  supplement: "Теорема", caption: name)',
    "#th(name: [Лагранж])[Функция непрерывна.]",
    "#th[Функция ограничена.]",
    "#th[Функция дифференцируема.]",
    "#th(name: [Лагранж])[Функция интегрируема.]",
    PARAGRAPH,
  ))
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "figure")
        .map(({ body }) => textOf(body[0])),
      [
        "Функция непрерывна.",
        "Теорема 2 Функция ограничена.",
        "Теорема 3 Функция дифференцируема.",
        "Функция интегрируема.",
      ],
    );
});

test("the marker of a list is no part of the label before it", async (t) => {
  const input = await write(
    t,
    '#show figure.where(kind: "note"): it => align(left)[',
    "  *#it.supplement.* #it.body",
    "]",
    '#let note(body) = figure(body, kind: "note", supplement: "Замечание")',
    "#note[",
    "+ первое",
    "+ второе",
    "]",
    "#note[",
    "- пункт",
    "]",
    PARAGRAPH,
  );
  for (const options of MODES) {
    const journal = new Journal();
    const { blocks } = await readDocument(input, { ...options, journal });
    assert.deepEqual(
      blocks.slice(0, 2).map(({ body }) => [textOf(body[0]), body[1].type]),
      [
        ["Замечание.", "list"],
        ["Замечание.", "list"],
      ],
    );
    assert.deepEqual(journal.diagnostics, []);
  }
});
