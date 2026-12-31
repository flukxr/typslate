/** Constructs of the matrix: formulas, code, figures, tables and layout. */
export const BLOCK_CONSTRUCTS = [
  // Math
  {
    id: "inline-math",
    typst: "Формула $a^2 + b^2$ в строке.",
    status: "ok",
    expect: { text: ["Формула"], math: [true] },
  },
  {
    id: "block-math",
    typst: "$ a^2 + b^2 = c^2 $",
    status: "ok",
    expect: { math: [true] },
  },
  {
    id: "math-fraction",
    typst: "Дробь $frac(1, 2)$ в строке.",
    status: "ok",
    expect: { text: ["Дробь"], math: [true] },
  },
  {
    id: "equation-chapter-number",
    typst:
      '#set heading(numbering: "1")\n' +
      "#set math.equation(numbering: n => context " +
      "[(#counter(heading).get().first().#n)])\n" +
      "= Глава\nФормула:\n$ a = b $",
    status: "ok",
    expect: { math: [true], text: ["(1.1)"] },
  },
  {
    id: "par-call",
    typst:
      "#set par(first-line-indent: (amount: 1.25cm, all: true))\n" +
      "Текст до формулы.\n\n" +
      "#par(first-line-indent: 0pt)[где $t_i$ — время, мин.]",
    status: "ok",
    expect: {
      text: ["где"],
      math: [true],
      firstLine: [{ text: "где", twips: 0 }],
    },
  },
  {
    id: "pad-left",
    typst: "#pad(left: 8cm)[Допустить к защите]",
    status: "ok",
    expect: { indentLeft: ["Допустить к защите"] },
  },
  {
    id: "leading-region",
    typst:
      "Обычный абзац.\n\n#[#set par(leading: 0.2em)\n" +
      "Плотный абзац \\ в две строки.]",
    status: "ok",
    expect: { ownLineSpacing: ["Плотный абзац"] },
  },
  {
    id: "linebreak-justified",
    typst:
      "#set par(justify: true)\nСтрока, которую Typst не растягивает \\ вторая строка.",
    status: "ok",
    expect: { lineBreaks: [1], setting: ["doNotExpandShiftReturn"] },
  },
  {
    id: "par-set-in-block",
    typst:
      "#set par(first-line-indent: (amount: 1.25cm, all: true))\n" +
      "Абзац с отступом.\n\nЕщё абзац.\n\nИ ещё один.\n\n" +
      "#block[#set par(first-line-indent: 0pt)\n" +
      "Первый без отступа.\n\nВторой без отступа.]",
    status: "ok",
    expect: {
      firstLine: [
        { text: "Первый без отступа", twips: 0 },
        { text: "Второй без отступа", twips: 0 },
      ],
    },
  },
  {
    id: "text-alone-in-block",
    typst:
      "#set par(first-line-indent: (amount: 1.25cm, all: true))\n" +
      "Абзац с отступом.\n\n#pad(left: 2cm)[Текст в блоке один]",
    status: "ok",
    expect: { firstLine: [{ text: "Текст в блоке один", twips: 0 }] },
  },
  {
    id: "h-fill",
    typst: "Слева #h(1fr) справа",
    status: "ok",
    expect: { rightTab: ["справа"] },
  },
  {
    id: "row-gutter",
    typst:
      "Основной текст.\n\n#grid(columns: 2, row-gutter: 12pt, [А], [Б], [В], [Г])",
    status: "ok",
    // Word's lines already stand a line's pitch apart; the rest of the
    // gutter goes before the row's text
    expect: { spaceBefore: [{ text: "В", twips: 40 }] },
  },
  {
    id: "auto-column-measured",
    typst:
      "Основной текст.\n\n#table(columns: (auto, auto, 1fr), [№], [Очень длинный текст во второй колонке, который переносится по ширине страницы и занимает несколько строк подряд], [Конец])",
    status: "ok",
    // Typst shares the width among auto columns itself; the widths it laid
    // them out at are taken, not estimated from the text
    expect: { columnWidth: [{ index: 1, twips: 8667 }] },
  },
  {
    id: "grid-columns-set-rule",
    typst:
      "Основной текст.\n\n#set grid(columns: (60pt, 1fr))\n#grid([А], [Б], [В], [Г])",
    status: "ok",
    // Columns a set rule gives are not in the content tree; the grid's
    // probe records them
    expect: { columnWidth: [{ index: 0, twips: 1200 }] },
  },
  {
    id: "auto-column-last",
    typst:
      "Основной текст.\n\n#grid(columns: (1fr, auto), [Должность], [Компания, город])",
    status: "ok",
    // The last auto column is as wide as its text, so the fraction column
    // keeps the rest of the row
    expect: { columnWidth: [{ index: 1, twips: 1685 }] },
  },
  {
    id: "string-newline",
    typst: '#"первая\\nвторая"',
    status: "ok",
    expect: { lineBreaks: [1], text: ["первая", "вторая"] },
  },
  {
    id: "escape-keeps-size",
    typst: "Основной текст.\n\n#text(size: 9pt)[«\\_\\_» 20\\_\\_ г.]",
    status: "ok",
    expect: { size: [{ text: "_", halfPoints: 18 }] },
  },
  // Quotes and code
  {
    id: "quote",
    typst: "#quote(block: true)[Цитата в блоке.]",
    status: "ok",
    expect: { indentLeft: ["Цитата в блоке."] },
  },
  {
    id: "quote-inline",
    typst: "#quote[Инлайн цитата.]",
    status: "ok",
    expect: { text: ["Инлайн цитата."] },
  },
  {
    id: "raw-block",
    typst: "```python\ndef f():\n    return 1\n```",
    status: "ok",
    expect: { text: ["def f():"] },
  },
  {
    id: "smartquote",
    typst: 'Апостроф в слове won\'t и прямые кавычки "в тексте" в разметке.',
    status: "ok",
    expect: { text: ["в тексте"] },
  },
  {
    id: "emoji-unicode",
    typst: "Смайл 😀 и знак № и тире — есть.",
    status: "ok",
    expect: { text: ["Смайл 😀 и знак № и тире — есть."] },
  },
  // Figures and tables
  {
    id: "figure-image-png",
    typst: '#figure(image("img.png", width: 60%), caption: [Подпись рисунка])',
    status: "ok",
    expect: { image: [true], text: ["Подпись рисунка"] },
  },
  {
    id: "image-no-caption",
    typst: '#figure(image("img.png", width: 40%))',
    status: "ok",
    expect: { image: [true] },
  },
  {
    id: "inline-image",
    typst: 'Логотип #box(image("img.png", height: 1em)) в строке.',
    status: "unsupported",
    reason: "pictures inside a line of text are left out",
    lost: { image: [true] },
    diagnostics: ["image:image"],
    expect: { text: ["Логотип в строке."] },
  },
  {
    id: "table-basic",
    typst: "#figure(table(columns: 2, [A], [B], [1], [2]), caption: [Таблица])",
    status: "ok",
    expect: { tables: [1], text: ["Таблица"] },
  },
  {
    id: "table-caption-top",
    typst:
      "#show figure.where(kind: table): set figure.caption(position: top)\n" +
      "#figure(table(columns: (1fr, 1fr), [Столбец 1], [Столбец 2], [значение], [значение]), caption: [Подпись таблицы])",
    status: "ok",
    expect: { tables: [1], text: ["Подпись таблицы", "Столбец 1"] },
  },
  {
    id: "figure-block-table",
    typst:
      "#figure(block(table(columns: 2, [A], [B], [1], [2])), caption: [Таблица])",
    status: "ok",
    expect: { tables: [1] },
  },
  {
    id: "list-in-table-cell",
    typst:
      "#table(columns: (0.3fr, 0.7fr), [Шаг], [Действие], [Основной поток], " +
      "[+ Первый шаг сценария.\n+ Второй шаг сценария.])",
    status: "ok",
    expect: {
      tables: [1],
      text: ["Первый шаг сценария.", "Второй шаг сценария."],
    },
  },
  {
    id: "list-explicit-number",
    typst: "#table(columns: 1, [4. Пункт с явным номером.])",
    status: "ok",
    // Typst reads `4.` at the start of a line as an item numbered 4
    expect: { tables: [1], listItem: ["Пункт с явным номером."] },
  },
  {
    id: "bold-in-table-cell",
    typst: "#table(columns: 1, [Ячейка с *жирным*])",
    status: "ok",
    expect: { tables: [1], bold: ["жирным"] },
  },
  {
    id: "grid",
    typst: "#grid(columns: (1fr, 1fr), [Левый], [Правый])",
    status: "ok",
    expect: { tables: [1], text: ["Левый", "Правый"] },
  },
  {
    id: "table-colspan",
    typst: "#table(columns: 2, table.cell(colspan: 2)[Объединено], [A], [B])",
    status: "ok",
    expect: { tables: [1], gridSpan: [true] },
  },
  {
    id: "table-nested",
    typst: "#table(columns: 1, table(columns: 2, [A], [B]), [вне])",
    status: "ok",
    expect: { text: ["вне"], nestedTable: [true] },
  },
  // Layout
  {
    id: "align-center",
    typst: "#align(center)[По центру]",
    status: "ok",
    expect: { alignment: [{ text: "По центру", value: "center" }] },
  },
  {
    id: "place-absolute",
    typst: "#place(top + right)[В углу] Текст.",
    status: "unsupported",
    reason: "placed content is kept in the flow of text",
    lost: { textbox: [true] },
    diagnostics: ["position:place"],
    expect: { text: ["В углу", "Текст."] },
  },
  {
    id: "block-fill",
    typst: "#block(fill: luma(230), inset: 8pt)[В рамке]",
    status: "unsupported",
    reason: "a block's fill and stroke are not kept",
    lost: { paragraphShading: ["В рамке"] },
    diagnostics: ["frame:block"],
    expect: { text: ["В рамке"] },
  },
  {
    id: "columns-layout",
    typst: "#columns(2)[Колонка раз. #colbreak() Колонка два.]",
    status: "unsupported",
    reason: "columns are written as one column",
    lost: { multiColumn: [true] },
    diagnostics: ["unsupported-element:columns"],
    expect: { text: ["Колонка раз.", "Колонка два."] },
  },
  {
    id: "pagebreak",
    typst: "Первая страница.\n#pagebreak()\nВторая страница.",
    status: "ok",
    expect: { pageBreaks: [1] },
  },
  {
    id: "linebreak",
    typst: "Первая строка,\\\nвторая строка.",
    status: "ok",
    expect: { lineBreaks: [1] },
  },
  {
    id: "outline",
    typst: "= Раздел\n\n#outline()",
    status: "ok",
    expect: { tocField: [true] },
  },
  {
    id: "hyphenation",
    typst:
      "#set par(justify: true)\n" +
      "Очень длинное слово для проверки переносов: конвертирование.",
    status: "ok",
    expect: { autoHyphenation: [true] },
  },
  {
    id: "no-hyphenation",
    typst:
      "#set par(justify: true)\n#set text(hyphenate: false)\n" +
      "Очень длинное слово для проверки переносов: конвертирование.",
    status: "ok",
    expect: { autoHyphenation: [false] },
  },
  {
    id: "heading-no-hyphenation",
    typst:
      "#set par(justify: true)\n#show heading: set text(hyphenate: false)\n" +
      "= Конвертирование\nОчень длинное слово для проверки переносов.",
    status: "ok",
    expect: { autoHyphenation: [true], noHyphenationIn: ["Heading1"] },
  },
];
