/** The numbers of headings and captions, whatever their text holds. */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { Journal } from "@typslate/core";
import { sampleProject } from "./helpers.mjs";
import { LAYOUT_ADAPTER, readDocument } from "./pipeline-helpers.mjs";

/** Without the layout adapter and, where there is one, with it. */
const MODES = [{ layout: false }, ...(LAYOUT_ADAPTER ? [{}] : [])];

const textOf = (value) =>
  Array.isArray(value)
    ? value.map(textOf).join("")
    : (value.text ?? textOf(value.content ?? []));

/** What every figure of `blocks` prints in front of its caption, in order. */
function prefixesIn(value) {
  if (Array.isArray(value)) return value.flatMap(prefixesIn);
  if (typeof value !== "object" || value === null) return [];
  return [
    ...(value.type === "figure"
      ? [value.captionPrefix?.replace(/\s/g, " ")]
      : []),
    ...prefixesIn(Object.values(value)),
  ];
}

/** A document as each mode reads it. */
async function documents(t, ...lines) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "numbers.typ");
  await writeFile(input, [...lines, ""].join("\n"));
  return Promise.all(MODES.map((options) => readDocument(input, options)));
}

/** The blocks of a document as each mode reads them. */
const read = async (...of) =>
  (await documents(...of)).map(({ blocks }) => blocks);

test("a heading keeps its number whatever its text holds", async (t) => {
  const headings = [
    'Система "Умный дом"',
    "Rust's borrow checker",
    "Функция $a / b$",
    "$x^2$",
    "Из книги#footnote[Сноска.]",
    "Имя #h(1cm) и #context [ещё]",
    "По @first дальше",
    "Класс `Queue` -- очередь...",
  ];
  for (const blocks of await read(
    t,
    '#set text(lang: "ru")',
    '#set heading(numbering: "1.")',
    "= Первый <first>",
    ...headings.map((heading) => `= ${heading}\nТекст.`),
  ))
    assert.deepEqual(
      blocks.filter(({ type }) => type === "heading").map((b) => b.number),
      ["1.", "2.", "3.", "4.", "5.", "6.", "7.", "8.", "9."],
    );
});

test("a caption keeps its number whatever its text holds", async (t) => {
  const captions = [
    "[График функции $f(x)$]",
    "[Значения $x^2$ и $y$ в опыте 3]",
    "[$E = m c^2$]",
    "[$x$ и $y$]",
    "[Из книги#footnote[Сноска.]]",
    "[По @first дальше]",
    "[@first ещё раз]",
    '[Рис. "3" и Рис. 4]',
    "[]",
    "[Без ничего]",
  ];
  for (const blocks of await read(
    t,
    '#set text(lang: "ru")',
    "#set figure.caption(separator: [ -- ])",
    "#figure(rect[а], caption: [Первый], kind: image) <first>",
    ...captions.map(
      (caption) => `#figure(rect[а], caption: ${caption}, kind: image)`,
    ),
  ))
    assert.deepEqual(
      prefixesIn(blocks),
      Array.from({ length: 11 }, (_, index) => `Рис. ${index + 1} – `),
    );
});

test("a caption not printed takes no number from another", async (t) => {
  const figure = (caption) =>
    `#figure(rect[а], caption: ${caption}, kind: image)`;
  for (const blocks of await read(
    t,
    '#set text(lang: "ru")',
    "#show <bare>: it => it.body",
    `${figure("[$x$]")} <bare>`,
    ...Array.from({ length: 10 }, () => figure("[$y$]")),
  ))
    assert.deepEqual(prefixesIn(blocks), [
      undefined,
      ...Array.from({ length: 10 }, (_, index) => `Рис. ${index + 2}. `),
    ]);
});

test("a dash after a formula belongs to the caption", async (t) => {
  for (const blocks of await read(
    t,
    "#set figure.caption(separator: [ --- ])",
    "#figure(rect[a], caption: [$k$-means clusters])",
    "#figure(rect[a], caption: [$v$ --- speed])",
    "#figure(rect[a], caption: [$T$: temperature])",
    "#set figure.caption(separator: [ | ])",
    "#figure(rect[a], supplement: [Fig. 1a], caption: [$q$])",
  ))
    assert.deepEqual(prefixesIn(blocks), [
      "Figure 1 — ",
      "Figure 2 — ",
      "Figure 3 — ",
      "Fig. 1a 4 | ",
    ]);
});

test("figures that float keep their numbers", async (t) => {
  const table = (n, placement) =>
    `#figure(placement: ${placement}, table[a], caption: [Results for $n = ${n}$])`;
  for (const blocks of await read(
    t,
    table(1, "none"),
    table(2, "auto"),
    table(3, "top"),
    "#figure(placement: top, rect[a], caption: [Results for $m = 1$])",
  ))
    assert.deepEqual(prefixesIn(blocks), [
      "Table 1: ",
      "Table 2: ",
      "Table 3: ",
      "Figure 1: ",
    ]);
});

test("a figure is numbered before those in it", async (t) => {
  for (const blocks of await read(
    t,
    "#figure(",
    "  grid(",
    "    figure(rect[a], caption: [$x$ graph]),",
    "    figure(rect[b], caption: [Graph $b$]),",
    "  ),",
    "  caption: [Two of them],",
    ")",
  ))
    // The first is the outer one, though its caption is printed last
    assert.deepEqual(prefixesIn(blocks), [
      "Figure 1: ",
      "Figure 2: ",
      "Figure 3: ",
    ]);
});

test("a reference in a caption keeps its text", async (t) => {
  for (const blocks of await read(
    t,
    "#figure(rect[a], caption: [One]) <one>",
    "#figure(rect[a], caption: [As in @one])",
  ))
    assert.match(JSON.stringify(blocks[1].caption), /"text":"Figure\s1"/u);
});

test("the number of a chapter stays before that of a figure", async (t) => {
  if (!LAYOUT_ADAPTER) return t.skip("no layout adapter");
  const [, blocks] = await read(
    t,
    '#set heading(numbering: "1.1")',
    "#show figure.caption: it => context [",
    "  #it.supplement #counter(heading).get().first().#it.counter.display() -- #it.body",
    "]",
    "= One",
    "#figure(rect[a], caption: [$x$ and $y$])",
  );
  assert.deepEqual(prefixesIn(blocks), ["Figure 1.1 – "]);
});

test("a heading that starts with a quotation mark has it once", async (t) => {
  if (!LAYOUT_ADAPTER) return t.skip("no layout adapter");
  const [, blocks] = await read(
    t,
    '#set text(lang: "ru")',
    '#set heading(numbering: "1.")',
    '= "Умный дом": обзор',
    "Текст.",
    '= "ОС"',
    "Текст.",
    "#show heading: it => block[Глава #counter(heading).display() #it.body]",
    '= "Умный дом"',
    "Текст.",
  );
  assert.deepEqual(
    blocks
      .filter(({ type }) => type === "heading")
      .map(({ number, content }) => [number, textOf(content)]),
    [
      ["1.", "«Умный дом»: обзор"],
      ["2.", "«ОС»"],
      ["3.", "«Умный дом»"],
    ],
  );
});

test("a heading a context block prints has its number once", async (t) => {
  const lines = [
    '#set heading(numbering: "1.1")',
    "= #context [Введение]",
    "Текст.",
    "= #context [План] работ",
    "Текст.",
    "= #context [2 способа]",
    "Текст.",
    "#show heading: it => block[Глава #counter(heading).display() #it.body]",
    "= #context [Итоги]",
    "Текст.",
  ];
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "context.typ");
  await writeFile(input, [...lines, ""].join("\n"));
  const headings = async (options) => {
    const journal = new Journal();
    const { blocks } = await readDocument(input, { ...options, journal });
    return [
      blocks
        .filter(({ type }) => type === "heading")
        .map(({ number, content }) => [number, textOf(content)]),
      journal.diagnostics.map(({ code, count }) => [code, count]),
    ];
  };
  // What such a block prints is told by the layout alone
  const [plain, notes] = await headings({ layout: false });
  assert.deepEqual(plain.slice(0, 3), [
    ["1", ""],
    ["2", "работ"],
    ["3", ""],
  ]);
  assert.deepEqual(notes, [["heading-text", 3]]);
  if (LAYOUT_ADAPTER)
    assert.deepEqual(await headings({}), [
      [
        ["1", "Введение"],
        ["2", "План работ"],
        ["3", "2 способа"],
        ["4", "Итоги"],
      ],
      [],
    ]);
});

test("a caption a context block chooses keeps to its own figure", async (t) => {
  for (const blocks of await read(
    t,
    '#let short = state("short", false)',
    "#let either(long, brief) = context if short.get() { brief } else { long }",
    "#figure([Тело.], caption: either([Длинная подпись, 2 части], [Краткая]))",
    "#figure([Тело.], caption: either([Ещё одна], [Ещё]))",
    "#figure([Тело.], caption: [Простая])",
    `#par[${"Слова обычного абзаца. ".repeat(12)}]`,
  ))
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "figure")
        .map(({ captionPrefix, caption }) =>
          `${captionPrefix}| ${textOf(caption)}`.replace(/\s/g, " "),
        ),
      [
        "Figure 1: | Длинная подпись, 2 части",
        "Figure 2: | Ещё одна",
        "Figure 3: | Простая",
      ],
    );
});

test("a heading keeps its number where its text has the same one", async (t) => {
  for (const blocks of await read(
    t,
    '#set heading(numbering: "1.")',
    "= #context [Лабораторная] 1",
    "Текст.",
    "= #context [Лабораторная] работа 2",
    `#par[${"Слова обычного абзаца. ".repeat(12)}]`,
  ))
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "heading")
        .map(({ number }) => number),
      ["1.", "2."],
    );
});

test("a nested enum is numbered as Typst prints it", async (t) => {
  const markersIn = (blocks) =>
    blocks.flatMap((block) =>
      block.type === "list"
        ? [
            ...(block.markers ? [block.markers.join(" ")] : []),
            ...block.items.flatMap(markersIn),
          ]
        : [],
    );
  const nested = ["+ раз", "  + два", "  + два", "    + три", "+ раз"];
  const journal = new Journal();
  for (const blocks of await read(
    t,
    '#set enum(numbering: "1.a)")',
    ...nested,
    "5. пять",
    "+ шесть",
    "  - пункт",
    "    + внутри",
    '#set enum(numbering: "1.1.", full: true)',
    ...nested,
    "  7. семь",
    '#set enum(numbering: "(I.a.i)")',
    ...nested,
    '#set enum(numbering: "A.", full: false, reversed: true)',
    "+ раз",
    "+ два",
    "",
    '#enum(numbering: "a", start: 26, reversed: false)[я][а]',
    "#quote(block: true)[",
    "+ в цитате",
    "+ в цитате",
    "]",
    "/ Термин: определение",
    "  + в термине",
    '#set enum(numbering: "I)", reversed: false)',
    "+ раз",
    "+ два",
  ))
    assert.deepEqual(markersIn(blocks), [
      "1) 2) 5) 6)",
      "a) b)",
      "a)",
      "a)",
      "1. 2.",
      "1.1. 1.2.",
      "1.2.1.",
      "2.7.",
      "(I) (II)",
      "(I.a) (I.b)",
      "(I.b.i)",
      "B. A.",
      "z aa",
      "B. A.",
      "A.",
      "I) II)",
    ]);
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "function.typ");
  await writeFile(
    input,
    [
      '#set enum(full: true, numbering: (..n) => n.pos().map(str).join("-"))',
      ...nested,
      '#set enum(full: false, numbering: "1.α)")',
      ...nested,
    ].join("\n"),
  );
  await readDocument(input, { layout: false, journal });
  assert.deepEqual(
    journal.diagnostics.map(({ code, count }) => [code, count]),
    [["list-marker", 4]],
  );
});

test("the space at the edge of a context block is kept", async (t) => {
  for (const blocks of await read(
    t,
    '#set text(lang: "ru")',
    "Обычный абзац, в котором больше текста, чем в блоках под ним.",
    "",
    "#context [*ЦП*: ]устройство",
    "",
    "До #context [раз ]после#context [ (два)], #context [12]% и",
    "#context [3]-й *слог*#context [ом].",
  ))
    assert.deepEqual(blocks.slice(1).map(textOf), [
      "ЦП: устройство",
      "До раз после (два), 12% и 3-й слогом.",
    ]);
});

test("a space before a unit or a bracket is kept in justified text", async (t) => {
  const text =
    "Масса образца равна 100#context [ кг], а его длина равна 5#context [ м], как видно из данных the 2#context [nd] test#context [ (см. ниже)] и из метода с рис. 5#context [а] и H2#context [O]. ";
  for (const [paragraph] of await read(
    t,
    "#set par(justify: true)",
    text.repeat(6),
  ))
    assert.equal(
      textOf(paragraph),
      text
        .replace(/#context \[(.*?)\]/g, "$1")
        .repeat(6)
        .trim(),
    );
});

test("what a context block draws in a figure is not in its caption", async (t) => {
  for (const blocks of await read(
    t,
    "#show figure.where(kind: table): set figure.caption(position: top)",
    "#figure(context [Схема из блока], caption: [Подпись под схемой])",
    "Текст между рисунком и таблицей.",
    '#figure(context [Ячейки], kind: table, supplement: "Таблица",',
    "  caption: [Подпись над таблицей])",
    `#par[${"Слова обычного абзаца. ".repeat(12)}]`,
  ))
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "figure")
        .map(({ body, captionPrefix, caption }) => [
          textOf(body),
          `${captionPrefix}${textOf(caption)}`.replace(/\s/g, " "),
        ]),
      [
        ["Схема из блока", "Figure 1: Подпись под схемой"],
        ["Ячейки", "Таблица 1: Подпись над таблицей"],
      ],
    );
});

test("a context block in what is kept as text does not shift the next", async (t) => {
  for (const blocks of await read(
    t,
    "Обычный абзац, в котором больше текста, чем в блоках под ним.",
    "",
    "#quote(block: true)[Цитата со страницы #context [пять].]",
    "",
    "В рамке #box[#context [шесть] и ещё] слов, потом #context [семь].",
    "",
    "Конец на странице #context [девять].",
  ))
    assert.deepEqual(blocks.slice(1).map(textOf), [
      "Цитата со страницы пять.",
      "В рамке шесть и ещё слов, потом семь.",
      "Конец на странице девять.",
    ]);
});

test("what is printed before a marker is no part of the item after it", async (t) => {
  for (const blocks of await read(
    t,
    "Обычный абзац, в котором больше текста, чем в блоках под ним.",
    "- запустить `make`",
    "- #context [Потом] ждать",
    "- конец#footnote[Сноска.]",
    "- #context [Далее] шаг",
    "",
    "#context [Цели]",
    "",
    "#context [Задачи]",
    "",
    "+ #context [Первая] задача",
  )) {
    const [, bullets, aims, tasks, numbered] = blocks;
    assert.deepEqual(
      [bullets, numbered].map(({ items }) =>
        items.map(([first]) => textOf(first)),
      ),
      [
        ["запустить make", "Потом ждать", "конецСноска.", "Далее шаг"],
        ["Первая задача"],
      ],
    );
    assert.deepEqual([aims, tasks].map(textOf), ["Цели", "Задачи"]);
  }
});

test("lists in notes and context blocks take no numbers of others", async (t) => {
  for (const blocks of await read(
    t,
    "Обычный абзац, в котором больше текста, чем в списках под ним.",
    "",
    "#context [",
    "+ Из контекста",
    "]",
    "",
    '#set enum(numbering: "a)")',
    "Текст#footnote[Сноска",
    "+ раз",
    "+ два",
    "+ три",
    "] и дальше.",
    "",
    '#set enum(numbering: "I.")',
    "+ первое",
    "+ второе",
    "+ третье",
    "#pagebreak()",
    '#set enum(numbering: "(1)", start: 4)',
    "+ на новой",
    "+ странице",
  ))
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "list")
        .map(({ markers }) => markers)
        .slice(-2),
      [
        ["I.", "II.", "III."],
        ["(4)", "(5)"],
      ],
    );
});

test("a caption a context block prints stays with its figure", async (t) => {
  for (const blocks of await read(
    t,
    "#set figure.caption(position: top)",
    "Обычный абзац, в котором больше текста, чем в подписях под ним.",
    "",
    "#figure(rect[A], caption: context [Схема прибора])",
    "#figure(rect[B], caption: context [Схема установки])",
    "#figure(rect[C], caption: context [Схема $x$ установки])",
    "#figure(rect[D], caption: [Обычная подпись])",
  ))
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "figure")
        .map(({ captionPrefix, caption }) => [
          captionPrefix.replace(/\s/g, " "),
          textOf({ type: "paragraph", content: caption }).replace(/\s+/g, " "),
        ]),
      [
        ["Figure 1: ", "Схема прибора"],
        ["Figure 2: ", "Схема установки"],
        ["Figure 3: ", "Схема установки"],
        ["Figure 4: ", "Обычная подпись"],
      ],
    );
});

test("a caption a context block prints is found where its figure floats", async (t) => {
  for (const blocks of await read(
    t,
    "#set page(height: 12cm)",
    "#set figure(placement: top)",
    "Начало #context [первое] текста. #lorem(90)",
    "",
    "#figure(rect(height: 5cm)[A], caption: context [Схема прибора])",
    "Текст #context [второй] после рисунка. #lorem(90)",
    "",
    "#figure(rect[B], caption: [Обычная подпись])",
    "Конец #context [третий] документа.",
  )) {
    const figures = blocks.filter(({ type }) => type === "figure");
    assert.deepEqual(
      figures.map(({ caption }) =>
        textOf({ type: "paragraph", content: caption }),
      ),
      ["Схема прибора", "Обычная подпись"],
    );
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "paragraph")
        .map((block) => textOf(block).split(" ").slice(0, 2).join(" ")),
      ["Начало первое", "Текст второй", "Конец третий"],
    );
  }
});

test("the mark of a footnote is no part of a context block's text", async (t) => {
  for (const blocks of await read(
    t,
    "Обычный абзац, в котором больше текста, чем в блоках под ним.",
    "",
    "Термин #context [ЦП]#footnote[Сноска 1.] дальше.",
    "",
    "#context [Память]#footnote[Вторая.]",
    "",
    "#figure(rect[A], caption: [Подпись #context [тут]#footnote[Третья.]])",
  )) {
    const [, first, second, figure] = blocks;
    assert.equal(textOf(first), "Термин ЦПСноска 1. дальше.");
    assert.equal(textOf(second), "ПамятьВторая.");
    assert.equal(
      textOf({ type: "paragraph", content: figure.caption }),
      "Подпись тутТретья.",
    );
  }
});

test("a caption a show rule prints is not taken for that of another figure", async (t) => {
  for (const blocks of await read(
    t,
    '#show figure.where(kind: "thm"): it => ' +
      "block(align(left)[*#it.supplement.* #it.caption.body #it.body])",
    "Начало #context [первое] текста.",
    '#figure(kind: "thm", supplement: [Теорема], caption: [Поиск #context [пути]])[Тело.]',
    "Далее #context [второе] и ещё.",
    "#figure(rect[Схема], caption: [Поиск #context [решения]])",
    "Далее #context [третье] и ещё.",
  )) {
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "paragraph")
        .map((block) => textOf(block)),
      ["Начало первое текста.", "Далее второе и ещё.", "Далее третье и ещё."],
    );
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "figure")
        .map(({ caption }) => textOf({ type: "paragraph", content: caption })),
      ["Поиск пути", "Поиск решения"],
    );
  }
});

test("code in a line is no part of a context block's text", async (t) => {
  for (const [paragraph] of await read(
    t,
    "Вызов `fit` #context [СНС] здесь, и ещё немного обычного текста.",
  ))
    assert.equal(
      textOf(paragraph),
      "Вызов fit СНС здесь, и ещё немного обычного текста.",
    );
});

test("text after a table of contents of two pages keeps its place", async (t) => {
  for (const blocks of await read(
    t,
    "#set page(width: 300pt, height: 200pt, margin: 30pt)",
    "#outline()",
    ...Array.from({ length: 14 }, (_, i) => `= Глава ${i + 1}`),
    "Обычный #text(blue)[синий] текст и #context [ответ] в нём.",
  )) {
    const paragraph = blocks.at(-1);
    assert.equal(textOf(paragraph), "Обычный синий текст и ответ в нём.");
    assert.ok(
      paragraph.content.some(({ style }) => style?.color === "0074d9"),
      "the colour of the text",
    );
  }
});

test("markers of any numbering are told from what context blocks print", async (t) => {
  for (const blocks of await read(
    t,
    "Обычный абзац, в котором больше текста, чем в списках под ним.",
    ...["RQ1:", "Шаг 1.", "№ 1"].flatMap((numbering) => [
      "",
      `#set enum(numbering: "${numbering}")`,
      "+ Первый #context [икс]",
      "+ #context [Второй] пункт",
      "+ #context [Третий]",
    ]),
  ))
    assert.deepEqual(
      blocks
        .filter(({ type }) => type === "list")
        .map(({ items }) => items.map(([first]) => textOf(first))),
      Array(3).fill(["Первый икс", "Второй пункт", "Третий"]),
    );
});

test("many items of nothing but context blocks are read at once", async (t) => {
  const items = Array.from({ length: 300 }, (_, i) => `Пункт номер ${i}`);
  for (const blocks of await read(
    t,
    ...items.map((item) => `+ #context [${item}]`),
  ))
    assert.deepEqual(
      blocks.flatMap(({ items }) => items.map(([first]) => textOf(first))),
      items,
    );
});

test("a caption partly printed by a context block is read where it floats", async (t) => {
  for (const blocks of await read(
    t,
    "Абзац перед рисунком, в котором есть #context [свой] блок и текст.",
    "",
    "#figure(rect[Схема], caption: [Точность #context [новой] модели], placement: top)",
    "",
    "Абзац после рисунка.",
  )) {
    const figure = blocks.find(({ type }) => type === "figure");
    assert.equal(figure.captionPrefix.replace(/\s/g, " "), "Figure 1: ");
    assert.equal(
      textOf({ type: "paragraph", content: figure.caption }),
      "Точность новой модели",
    );
  }
});

test("code a context block or a page header prints is kept", async (t) => {
  for (const { blocks, header } of await documents(
    t,
    "#set page(header: [Отчёт по `main.rs`])",
    "#let api(x) = context raw(x)",
    '= Метод #api("run")',
    'Вызов #api("main()") возвращает `ноль` и #context [вызов `f` тут].',
    "",
    'Код #raw("let a = 1", lang: "rust") и #context [после] него.',
  )) {
    assert.deepEqual(blocks.map(textOf), [
      "Метод run",
      "Вызов main() возвращает ноль и вызов f тут.",
      "Код let a = 1 и после него.",
    ]);
    assert.match(JSON.stringify(header), /main\.rs/);
  }
});

test("a caption a context block prints is not in a body that ends in one", async (t) => {
  for (const blocks of await read(
    t,
    "До #context [один].",
    "#figure(table(columns: 2)[Имя][#context [сумма]], caption: context [Таблица а])",
    "Конец #context [два].",
    "#figure(rect[Рис #context [внутри]], caption: context [Рисунок б])",
    "Всё #context [три].",
  )) {
    const [, table, , figure] = blocks;
    assert.equal(textOf(table.body[0].rows[0][1].content[0]), "сумма");
    assert.equal(textOf(figure.body[0]), "Рис внутри");
    assert.deepEqual(
      [table, figure].map(({ caption }) =>
        textOf({ type: "paragraph", content: caption }),
      ),
      ["Таблица а", "Рисунок б"],
    );
    assert.deepEqual(
      [blocks[0], blocks[2], blocks[4]].map((block) => textOf(block)),
      ["До один.", "Конец два.", "Всё три."],
    );
  }
});

test("the number of a figure is kept out of a caption with a context block", async (t) => {
  for (const blocks of await read(
    t,
    ...[
      "`main` #context [два]",
      "$x$ #context [три]",
      "#context [пять] $x$",
      "#context [Девять]#footnote[Да]",
    ].map((caption) => `#figure(rect[Схема], caption: [${caption}])`),
  ))
    assert.deepEqual(
      blocks.map(({ captionPrefix, caption }) => [
        captionPrefix?.replace(/\s/g, " "),
        caption.map(({ type, text }) => text?.trim() ?? type).filter(Boolean),
      ]),
      [
        ["Figure 1: ", ["main", "два"]],
        ["Figure 2: ", ["math", "три"]],
        ["Figure 3: ", ["пять", "math"]],
        ["Figure 4: ", ["Девять", "footnote"]],
      ],
    );
});

test("the body of a figure is not taken for the label of its caption", async (t) => {
  for (const [, figure] of await read(
    t,
    '#show figure.where(kind: "t"): it => block[#it.body #it.caption.body]',
    "Абзац перед фигурой.",
    '#figure(kind: "t", supplement: [Т], caption: [Подпись тут], context [Шаг 1])',
    "Абзац после фигуры.",
  ))
    assert.equal(textOf(figure.body[0]), "Шаг 1");
});

test("a context block after a footnote printed in the line is read", async (t) => {
  for (const [paragraph] of await read(
    t,
    "#show footnote: it => super(it.body)",
    "Слово#footnote[Первая] #context [икс] идёт дальше.",
  ))
    assert.match(textOf(paragraph), /икс идёт дальше\.$/);
});

test("the same code further on does not take the text up to it", async (t) => {
  for (const blocks of await read(
    t,
    "#figure(rect[Схема], caption: [`main` и `x`], placement: top)",
    "",
    "Поле #context [первое] хранит #context [число], это `x`, а #context [второе] есть `main` тут.",
    "",
    "Скрыто #hide(`b`) и #context [пять] потом, и #context [шесть], и `b` да.",
    "",
    "Вызов `git commit",
    "-m x` делает #context [это] и пишет #context [запись], снова `git commit -m x` да.",
  )) {
    const texts = blocks
      .filter(({ type }) => type === "paragraph")
      .map((block) => textOf(block).replace(/\s+/g, " "));
    assert.equal(
      texts[0],
      "Поле первое хранит число, это x, а второе есть main тут.",
    );
    assert.match(texts[1], /и пять потом, и шесть, и b да\.$/);
    assert.equal(
      texts[2],
      "Вызов git commit -m x делает это и пишет запись, снова git commit -m x да.",
    );
  }
});

test("a body drawn by a context block is found under any name of a figure", async (t) => {
  for (const [, figure] of await read(
    t,
    "#set figure(supplement: [Теорема])",
    '#show figure.where(kind: "z"): it => block[#it.supplement #context it.counter.display(). #it.caption.body \\ #it.body]',
    "Абзац перед фигурой.",
    '#figure(kind: "z", caption: [Подпись тут], context [Пусть дано])',
    "Абзац после фигуры.",
  ))
    assert.equal(textOf(figure.body[0]), "Пусть дано");
});
