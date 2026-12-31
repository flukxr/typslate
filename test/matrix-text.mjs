/** Constructs of the matrix: text, notes, references, headings and lists. */
export const TEXT_CONSTRUCTS = [
  // Inline markup
  {
    id: "bold-italic",
    typst: "Обычный, *жирный*, _курсив_, *_оба_*.",
    status: "ok",
    expect: {
      text: ["Обычный, жирный, курсив, оба."],
      bold: ["жирный", "оба"],
      italic: ["курсив", "оба"],
    },
  },
  {
    id: "underline-strike",
    typst: "#underline[подчёркнутый] и #strike[зачёркнутый].",
    status: "unsupported",
    reason: "the IR has no underline or strike: the text is kept plain",
    lost: { underline: ["подчёркнутый"], strike: ["зачёркнутый"] },
    diagnostics: ["decoration:underline", "decoration:strike"],
    expect: { text: ["подчёркнутый и зачёркнутый."] },
  },
  {
    id: "sub-sup",
    typst: "H#sub[2]O и E=mc#super[2].",
    status: "ok",
    expect: { text: ["H2O", "E=mc2"], sub: ["2"], sup: ["2"] },
  },
  {
    id: "inline-code",
    typst: "Функция `parse()` возвращает значение.",
    status: "ok",
    // Typst's own code font, DejaVu Sans Mono, is rare where Word runs
    expect: {
      text: ["Функция parse() возвращает значение."],
      font: [{ text: "parse()", font: "Consolas" }],
    },
  },
  {
    id: "code-font",
    typst:
      '#show raw: set text(font: "Courier New")\n' +
      "Функция `parse()` и блок:\n```\nx = 1\n```",
    status: "ok",
    expect: {
      font: [
        { text: "parse()", font: "Courier New" },
        { text: "x = 1", font: "Courier New" },
      ],
      // Typst sets code at 0.8 of the text around it: 8.8pt of 11pt
      size: [
        { text: "parse()", halfPoints: 18 },
        { text: "x = 1", halfPoints: 18 },
      ],
    },
  },
  {
    id: "text-color",
    typst: "Обычный текст и #text(fill: red)[Красный текст] рядом.",
    status: "ok",
    expect: {
      text: ["Красный текст"],
      color: [{ text: "Красный текст", hex: "FF4136" }],
    },
  },
  {
    id: "text-size",
    typst: "Обычный текст и #text(size: 20pt)[Крупный текст] рядом.",
    status: "ok",
    expect: {
      text: ["Крупный текст"],
      size: [{ text: "Крупный текст", halfPoints: 40 }],
    },
  },
  {
    id: "text-font",
    typst: 'Обычный текст и #text(font: "Arial")[Другой шрифт] рядом.',
    status: "unsupported",
    lost: { font: [{ text: "Другой шрифт", font: "Arial" }] },
    silent: "the IR keeps the colour and size of text set apart, not its font",
    expect: { text: ["Другой шрифт"] },
  },
  {
    id: "highlight",
    typst: "#highlight[Выделено]",
    status: "unsupported",
    reason: "the IR has no highlight",
    lost: { shading: ["Выделено"] },
    diagnostics: ["decoration:highlight"],
    expect: { text: ["Выделено"] },
  },
  {
    id: "smallcaps",
    typst: "#smallcaps[Капитель]",
    status: "unsupported",
    reason: "the IR has no small capitals",
    lost: { smallCaps: ["Капитель"] },
    diagnostics: ["decoration:smallcaps"],
    expect: { text: ["Капитель"] },
  },
  {
    id: "overline",
    typst: "#overline[Надчёркнутый]",
    status: "unsupported",
    reason: "Word has no overline; the text is kept without it",
    diagnostics: ["decoration:overline"],
    expect: { text: ["Надчёркнутый"] },
  },
  {
    id: "custom-show",
    typst:
      "#show strong: it => text(fill: blue)[#it]\n\nОбычный текст и *Синий жирный* рядом.",
    status: "ok",
    expect: {
      text: ["Синий жирный"],
      bold: ["Синий жирный"],
      color: [{ text: "Синий жирный", hex: "0074D9" }],
    },
  },
  {
    id: "link",
    typst: 'Сайт #link("https://typst.app")[Typst].',
    status: "ok",
    expect: { text: ["Сайт Typst."], hyperlink: ["https://typst.app"] },
  },
  {
    id: "autolink",
    typst: "Ссылка https://example.com/a здесь.",
    status: "ok",
    expect: {
      text: ["Ссылка https://example.com/a здесь."],
      hyperlink: ["https://example.com/a"],
    },
  },
  // Footnotes
  {
    id: "footnote",
    typst: "Текст#footnote[Сноска внизу.] со сноской.",
    status: "ok",
    expect: { text: ["со сноской."], footnote: ["Сноска внизу."] },
  },
  {
    id: "footnote-two",
    typst: "Раз#footnote[Первая сноска.] и два#footnote[Вторая сноска.].",
    status: "ok",
    expect: { footnote: ["Первая сноска.", "Вторая сноска."] },
  },
  {
    id: "footnote-in-heading",
    typst: "= Заголовок#footnote[Сноска в заголовке.]\n\nТекст.",
    status: "ok",
    expect: { text: ["Заголовок"], footnote: ["Сноска в заголовке."] },
  },
  {
    id: "footnote-in-table",
    typst: "#table(columns: 1, [Ячейка#footnote[Сноска в таблице.]])",
    status: "ok",
    expect: { tables: [1], footnote: ["Сноска в таблице."] },
  },
  // References and headings
  {
    id: "ref-label",
    typst: "#figure(table(columns: 1, [A]), caption: [Табл]) <t1>\n\nСм. @t1.",
    status: "ok",
    expect: { tables: [1], text: ["См. Таблица 1."] },
  },
  {
    id: "heading-3-levels",
    typst: "= Раздел\n\n== Подраздел\n\n=== Подподраздел\n\nТекст.",
    status: "ok",
    expect: {
      paragraphStyle: [
        { text: "Раздел", style: "Heading1" },
        { text: "Подраздел", style: "Heading2" },
        { text: "Подподраздел", style: "Heading3" },
      ],
    },
  },
  // Lists and paragraphs
  {
    id: "bullet-list",
    typst: "- первый;\n- второй.",
    status: "ok",
    expect: { text: ["первый;", "второй."], listItem: ["первый;"] },
  },
  {
    id: "enum-list",
    typst: "+ первый;\n+ второй.",
    status: "ok",
    expect: { text: ["первый;", "второй."], listItem: ["первый;"] },
  },
  {
    id: "enum-letters",
    typst: '#set enum(numbering: "a)")\n+ первый;\n+ второй.',
    status: "ok",
    expect: { listItem: ["первый;", "второй."] },
  },
  {
    id: "enum-start",
    typst: "#enum(start: 3)[третий;][четвёртый.]",
    status: "ok",
    expect: {
      listItem: ["третий;", "четвёртый."],
      listStart: [{ text: "третий;", start: 3 }],
    },
  },
  {
    id: "list-dash",
    typst: "#set list(marker: [–])\n- первый;\n- второй.",
    status: "ok",
    expect: { listMarker: [{ text: "первый;", marker: "–" }] },
  },
  {
    id: "list-nested-markers",
    typst: "- внешний;\n  - вложенный.",
    status: "ok",
    expect: {
      listMarker: [
        { text: "внешний;", marker: "•" },
        { text: "вложенный.", marker: "‣" },
      ],
    },
  },
  {
    id: "list-call",
    typst: "#list(marker: [–])[первый;][второй.]",
    status: "ok",
    expect: {
      listItem: ["первый;", "второй."],
      listMarker: [{ text: "первый;", marker: "–" }],
    },
  },
  {
    id: "enum-cyrillic",
    typst:
      '#let ru = "абвгдежиклмнпрстуфхцшщэюя".clusters()\n' +
      '#set enum(numbering: n => ru.at(n - 1) + ")")\n' +
      "+ первый;\n+ второй.",
    status: "ok",
    expect: { listItem: ["первый;", "второй."] },
  },
  {
    id: "nested-list",
    typst: "- внешний;\n  - вложенный.",
    status: "ok",
    expect: { text: ["внешний;", "вложенный."], listItem: ["вложенный."] },
  },
  {
    id: "par-spacing",
    typst: "Первый абзац.\n\nВторой абзац.",
    status: "ok",
    expect: { separateParagraphs: [["Первый абзац.", "Второй абзац."]] },
  },
  {
    id: "term-list",
    typst: "/ Термин: определение.",
    status: "ok",
    expect: { text: ["Термин определение."], bold: ["Термин"] },
  },
];
