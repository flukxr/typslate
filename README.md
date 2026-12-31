# typslate

Typst is a great language, and if I could hand everything in as PDF, I would.
But my university asks for DOCX, so I wrote typslate.

This is my second take. The first one kept its formatting rules in two places,
so I started over with what I had learned. The main part turned out to be the
model of the document: on my own papers it already gives good, stable results.

typslate is for anyone who writes in Typst and has to hand over another format.
Today that is Word. The model does not depend on it, so any other format only
needs a [writer](#how-it-works) of its own: if yours is missing, write it.

typslate converts [Typst](https://typst.app) documents to DOCX. Typst itself
evaluates the document, so imports, functions and templates behave as in
`typst compile`. The DOCX holds Word's own headings, lists, tables, footnotes,
captions, equations and table of contents, so it can be edited further. The
numbers of headings, captions and equations are text, as Typst printed them:
Word does not count them anew.

This project is not affiliated with or endorsed by Typst GmbH.

## Install

Needs Node.js 22 or later. The Typst compiler, 0.15.1, and the [layout
adapter](#the-layout-adapter) come with it.

```sh
npm install --global typslate
```

typslate is in beta: the document model, the API and the options will change.

## Usage

```sh
typslate report.typ                 # report.docx
typslate report.typ -o report.md    # format from the extension
typslate report.typ -t ir           # the document model as JSON
typslate chapters/main.typ --root . # project root for absolute imports
typslate report.typ --strict        # write nothing if a loss is noted
typslate report.typ --style vkr     # by a guide, not as Typst laid it out
```

`--help` lists the other options. Look through the DOCX in Word before you
send it: some losses are [not noted](#lost-without-a-note).

## What is carried over

- **Text:** bold, italic, colour, size, subscripts and superscripts, links,
  also to places in the document, footnotes, inline code, line breaks,
  hyphenation.
- **Structure:** headings with the numbers Typst printed; bullet and numbered
  lists, nested ones too; term lists, as paragraphs; quotes, with their marks,
  indent and source; references, linked to their heading, caption or equation
  number; citations and the bibliography, as text, in footnotes where the
  citation style cites in them; the table of contents, as Word's field.
- **Tables and grids:** spanning cells, cells inside cells, alignment, column
  widths, horizontal lines.
- **Figures:** PNG and JPEG pictures, tables and code listings, with captions;
  theorems and the like, with the number a template prints in front of them.
- **Formulas**, as Word equations: fractions, scripts, limits, sums,
  integrals, roots, delimiters, matrices, `cases`, accents, braces, alignment
  at `&`, equation numbers; with the [layout adapter](#the-layout-adapter) also
  `bold`, `italic`, `upright` and the alphabets `bb`, `cal`, `scr`, `frak`,
  `sans` and `mono`.
- **Pages:** size, margins, headers, footers, page numbers, the name of the
  chapter in a header, page breaks, and sections with settings of their own,
  such as a title page.

`test/matrix-constructs.mjs` lists constructs of Typst with what their DOCX
has to hold; the tests convert each one.

## What is lost

Templates with two columns, frames, drawings or an elaborate title page lose
part of their look.

### With a note

The conversion notes each element it left out (`lost`) or carried over
without part of its look (`approximated`), with a count and a few samples of
the text. The CLI prints the notes on stderr. `--json` prints the result with
them as JSON. `--strict` writes nothing and exits with 1 when there are any.

| Construct                                                    | What the DOCX has                         |
| ------------------------------------------------------------ | ----------------------------------------- |
| `underline`, `strike`, `highlight`, `overline`               | plain text                                |
| `smallcaps`                                                  | plain text                                |
| a `quote` a show rule prints in its own way                  | its text and its author                   |
| fill and stroke of a `block`, `box` or `rect`                | the text without the frame                |
| `columns(..)`                                                | one column                                |
| `place`, `move`, `rotate`                                    | the text where it stands in source        |
| `line`, `circle`, `polygon` and other drawings               | nothing                                   |
| a picture inside a line of text                              | nothing                                   |
| SVG and other pictures that are not PNG or JPEG              | a note in italics with the file's name    |
| `stack` and other elements not listed here                   | their text                                |
| a theorem's number printed before its name                   | the name without the number               |
| a caption whose number does not stand in front of it         | the caption without its number            |
| a reference a show rule turns into a long text               | the name of its label                     |
| `display(..)`, `text(red)[..]` in a formula                  | the usual size and colour                 |
| a footnote inside a footnote                                 | its text in brackets in the outer one     |
| a header or footer that changes, but for the heading in it   | on all pages the one most of them have    |
| a table a `context` or `layout` block lays out               | no widths, alignment or fill of its cells |
| pages counted anew with `counter(page).update(..)`           | numbers counted from the first page       |
| without the [layout adapter](#the-layout-adapter):           |                                           |
| `bold(x)`, `bb(R)`, `cal(A)` in a formula                    | plain letters                             |
| a `context` block a heading starts with                      | the heading without it                    |
| a reference a show rule draws, broken at the end of a line   | the name of its label                     |
| a nested list a function numbers with `full: true`           | the numbers without those around them     |
| a nested list numbered as `"1.α)"`, with other scripts       | the numbers of the first level            |
| a `layout` block                                             | its text in one paragraph                 |
| a template that lays the whole body out in a `context` block | little or nothing of the body             |

### Lost without a note

These are the silent losses known so far. Neither the notes nor `--strict`
tell of them.

Text and paragraphs:

- the font, the letter spacing and the outline of a piece of text, weights
  other than bold, gradients; the font of headings, and the colour of one that
  is not its level's; text close to white is black, unless a table's cell has a
  colour behind it or it is a light grey of 48 pt or more;
- that a citation style raises its marks, as `nature` does;
- what a show rule adds inside a heading or after it, or after the text of a
  caption it draws itself, such as a stop;
- the width of a block, the hanging indent of a paragraph; `h(2cm)` is one
  space;
- the `separator` of a term list; lists and tables in a term's description
  that a `context` block prints are lines of its paragraph;
- the alignment of a list, and of a formula alone in its paragraph where
  `set align(center)` gives it;
- an alignment set again inside `align(..)[..]` where a block narrower than
  the page holds a line of text, or a reference starts it;
- footnote marks other than 1, 2, 3; the page number of a reference with
  `form: "page"` stays Typst's;
- the colours of code;
- the right-to-left direction of text.

Tables, pictures, formulas, pages:

- the lines of tables: a table has all its lines, thin and black, or
  with `stroke: none` only those of `table.hline`, and a grid has none;
- a picture its width and height crop is whole;
- the size and the colour set around a whole formula, as in
  `#text(red)[$x$]`; equation numbers set at the left stand at the right;
- pages set in columns with `set page(columns: 2)`, the fill of a page, line
  numbers; the background of a page, though its text may be written in the
  header.

Without the [layout adapter](#the-layout-adapter), also:

- the structure of what a `context` block prints: its text is one paragraph,
  together with that of the blocks right after it, without its formulas and
  without what follows a heading in it;
- a `context` block a heading starts with, where the heading's own text starts
  with its number, as in `= #context [Part] 1`;
- quotation marks and apostrophes stay as typed: `"да"`, which Typst prints
  as «да» in Russian, is `"да"` in the DOCX;
- the look a show rule gives to words or cells, such as a bold header row;
- the alignment of headings a show rule draws anew, as in
  `align(center, it.body)`;
- a space a `context` block prints at its own edge between two words, or
  between a number and what is no common unit, as in `see#context [ below]` or
  `12#context [ %]`, in justified text or where the text before it runs over a
  line;
- the place of a caption given to the caption itself, as in
  `figure.caption(position: top)[..]`; a set rule for it is carried over.

With the layout adapter, also:

- `set align(center)` inside a table cell or a block that holds one paragraph;
- a heading whose number is printed larger than its text on the same line is
  written in the size of the number;
- the pages of two citations of one source change places where a figure with
  one of them floats;
- two paragraphs that only `set align` tells apart are one where the later
  starts with a reference;
- which of several `context` blocks prints a text, where show rules print
  others alike around them: what they print may change places.

## Styles

By default the output looks as Typst laid the document out. `--style <name>`
formats it by a guide instead, whatever the document sets itself.

| Style              | Guide                                                                                                                                                                      |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vkr`              | Bachelor theses (`ВКР`, final qualifying work) in Software Engineering at a Russian-language university, 2023 edition                                                      |
| `gost-7.32`        | Research reports in Russian, ГОСТ 7.32-2017                                                                                                                                |
| `gost-r-7.0.11`    | Dissertations in Russian, ГОСТ Р 7.0.11-2011                                                                                                                               |
| `koeln-geschichte` | [Term papers and theses in modern history](https://historicum-estudies.uni-koeln.de/en/leitfaeden/leitfaden-neuere-geschichte/formalia) (in German), University of Cologne |

ГОСТ (GOST) is an interstate standard of the CIS countries, ГОСТ Р (GOST R) a
national one of Russia.

`vkr`, `gost-7.32` and `gost-r-7.0.11` set the page, text, headings, lists,
captions, tables, listings and the table of contents, and number chapters,
figures, tables, formulas and appendices; references follow the new numbers.
They take the structure from the document: a level 1 heading is a chapter,
unless it is one of the parts the guide names, such as `Введение`
(introduction), `Заключение` (conclusion) or `Список источников` (list of
sources); those after the sources are appendices, `Приложение`. The title page
is the author's to write; it keeps its design and gets no page number, nor does
the assignment (`Задание`) of `vkr`.

What to check in the document is printed under `To check in the document`,
such as numbers that changed: a number typed as text does not follow. These
notes do not fail `--strict`. Beyond them:

- Where the pages of Word could not be worked out (see below), Word asks to
  update the fields when it opens the document; agree, so that the table of
  contents is filled in.
- A table that runs onto another page repeats its header row, without the
  words `Продолжение таблицы` (continuation of the table): Word cannot place
  them by itself.
- The grammatical case of `рисунок` (figure), `таблица` (table) and the like in
  a reference follows the preposition before it. Where it comes out wrong, write
  the word yourself, such as the dative in `@fig[рисунку]` (to the figure).
- What the guide asks of the content, such as its volume, is not checked.

In the API a style is a `Profile`: pass its `transforms`, or your own, to
`convert`. The command knows only the styles in `packages/styles`.

### `gost-7.32`

The style formats by the standard; whether the report meets it is for you to
check. Where the standard leaves a choice, the style takes what is common:
14 pt, figures, tables and formulas numbered through the report rather than by
section, letters for numbered lists and digits for those inside them. The
standard says nothing of listings, which are named as tables are, of empty
cells, which stay empty, or of the space around headings, which is half a line.

What it asks and the style does not do:

- Footnotes start at the margin rather than at the indent of a paragraph.
- An appendix is listed by its letter and name, without its status, such as
  `(обязательное)` (mandatory).
- Bold stays where the text has it, though the standard keeps it for headings.
- Key words of `Реферат` (the abstract) are yours to write in capitals, with
  commas between them: such a paragraph starts at the margin.
- After `в соответствии с` (in accordance with) a reference needs its word
  written out, in the instrumental case: `@fig[рисунком]`.

### `gost-r-7.0.11`

For a dissertation in the form of a manuscript: `научный доклад` (a report on
published work, defended instead) and `автореферат` (the printed summary) have
rules of their own. This style too formats by the standard and does not check
the work against it. Figures, tables and formulas follow ГОСТ Р 2.105-2019 (text
documents), which replaced the ГОСТ 2.105 the standard names. Where the two
leave a choice, the style takes what is common: 14 pt, numbers within
chapters, bold headings in the case they are written in. The three intervals
above and below a heading are 42 pt, three times the size of the text; those of
two headings in a row, or of a heading and an empty line, do not add up.

What it asks and the style does not do:

- The list of figures, which comes after the sources, is yours to put in. Give
  it a heading of level 1, so that the contents list it, and below that
  `#outline(title: none, target: figure.where(kind: image))`.
- Abbreviations and what they mean are parted by a dash, not set in columns.
- The case of a term, small, and of its definition, capital, is yours to write.
- Sources and citations look as your bibliography style prints them; the
  standard asks for ГОСТ 7.1 (entries of a bibliography) and ГОСТ Р 7.0.5
  (references to them).

### `koeln-geschichte`

For a term paper (`Hausarbeit`), a bachelor's or a master's thesis at the
Department of History of the University of Cologne. The style sets what the
guide of its modern history section recommends:

- **Page:** margins of 2.5 cm, and of 3.5 cm at the right for corrections; the
  page number centred at the foot, in the font and the size of the text.
- **Text:** Times New Roman, 12 pt, one and a half lines, justified and
  hyphenated. There is no space between paragraphs, so their first lines are
  indented. Footnotes have 10 pt and single lines.
- **Quotes:** one longer than three lines is yours to set as a block, with
  `quote(block: true)`. It is moved in on both sides, has single lines and
  stands apart from the text.
- **Page numbers:** they start at 1 with the introduction (`Einleitung`). The
  title page and the table of contents (`Inhaltsverzeichnis`) have none.
- **New pages:** chapters follow each other without one; a `pagebreak()` before
  a chapter is dropped. The parts around the text start a page, and the style
  knows them by their headings: sources (`Quellenverzeichnis`), literature
  (`Literaturverzeichnis`), lists of figures, tables and abbreviations
  (`Abbildungsverzeichnis`, `Tabellenverzeichnis`, `Abkürzungsverzeichnis`),
  the appendix (`Anhang`) and the declaration that the work is your own
  (`Erklärung`).

What it leaves to you:

- The numbering of chapters and the size of headings stay the document's, as the
  guide leaves them open. That a section 1.1 needs a 1.2 is not checked.
- The title page keeps its design; the guide lists what it has to name.
- Footnotes and sources look as your bibliography style prints them. The guide
  asks for footnotes, which `chicago-notes` gives, and has rules of its own for
  what stands in them.
- The guide also allows Arial at 11 pt, which the style does not offer.

## Pages of Word

Word breaks lines and pages in its own places, so Typst's page numbers do not
hold in a DOCX. The CLI works out the pages Word will make with a model of its
layout (`packages/word-layout`), without Word itself. The tables of contents
then carry the page numbers of Word, and an empty line between two blocks is
taken out where a page break already parts them. The text stays as it is.

The model follows Word for Windows in the mode of Word 2013 and later. It
needs the fonts of the document and looks for them in the font directory of
Windows only. Without them, as on Linux and macOS, the DOCX is written with a
note, and Word asks to update the table of contents when it opens the file.
`--no-word-pages` skips the step. In the API, pass the DOCX `convert` returns
to `settlePages`.

[How Word ends a line](docs/reference/word-line-breaking.md) describes the rule the model
follows and the evidence for it. The line ends measured in Word are there as
[test data for other engines](conformance/word-line-breaking/README.md).

## The layout adapter

[typscope](https://github.com/flukxr/typscope) is a separate program that tells
where Typst put each piece of text; without it typslate works from Typst's
evaluation alone. It is installed with the command; a program that uses
`@typslate/core` installs `@flukxr/typscope` next to it, where it is found by
itself. `--layout-adapter <file>` names another build, `--no-layout` skips
it. It has to be built for the release of Typst in use, now 0.15.1. With it
typslate also reads what `layout` and `context` blocks lay out, up to a
template that lays the whole body out in one, and carries over what a template
prints around the text it is given, such as a line above a heading.

### `--match-typst` (experimental)

This option is here to show what the model of Word's layout can do. To print a
document the way Typst sets it, print the PDF Typst makes.

It makes Word print the document as Typst does, as near as it gets. It puts the
fonts Typst used into the DOCX, breaks lines and pages where Typst breaks
them, and to do so changes letter spacing, the spaces between blocks and the
margins.

```sh
typslate report.typ --match-typst
```

It needs `typscope`. A note tells how alike the pages became by the model; only
printing from Word shows how they are. Such a DOCX is for printing, not for
further editing. [How it fits the pages](docs/maintainers/match-typst.md) has
the details.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/pipeline-dark.svg">
  <img src="docs/diagrams/pipeline.svg" alt="Typst evaluates report.typ into content and typscope lays it out; the reader makes the IR of both, styles change the IR, and writers turn it into DOCX, Markdown or JSON.">
</picture>

The reader turns what Typst evaluates into a versioned document model, the IR
(`packages/core/src/ir/types.ts`). Styles are sets of `IR → IR` passes, and
writers know only the IR. The [pages of Word](#pages-of-word) are worked out on the
finished DOCX.

| Package                 | Directory              | Contents                                                  |
| ----------------------- | ---------------------- | --------------------------------------------------------- |
| `@typslate/core`        | `packages/core`        | Typst reader, IR, transforms, `Writer` contract, Markdown |
| `@typslate/docx`        | `packages/docx`        | DOCX writer                                               |
| `@typslate/word-layout` | `packages/word-layout` | Model of Word's layout: the pages of a DOCX without Word  |
| `@typslate/styles`      | `packages/styles`      | The styles for `--style`                                  |
| `typslate`              | `packages/cli`         | Command-line tool                                         |

`src/model` and `data` of `word-layout` come from a study of Word kept apart
from this repository.

| Document                                                              | Contents                                                     |
| --------------------------------------------------------------------- | ------------------------------------------------------------ |
| [Architecture](docs/maintainers/architecture.md)                      | How the packages fit together; a format or style of your own |
| [How a document is read](docs/maintainers/how-it-reads.md)            | What the reader takes from Typst and how it is written       |
| [How `--match-typst` fits the pages](docs/maintainers/match-typst.md) | What it changes in the DOCX, and its limits                  |
| [How Word ends a line](docs/reference/word-line-breaking.md)          | The rule, with the evidence for it                           |
| [Diagrams](docs/diagrams)                                             | Sources of the diagrams, in Typst with `fletcher`            |

## Development

```sh
npm ci
npm test      # builds, then runs node:test against a real Typst executable
npm run lint  # typecheck + prettier
```

The tests read documents through `typscope`, or without it when
`TYPSLATE_TEST_LAYOUT_ADAPTER` is `none`. Those that need the fonts of Windows
are skipped where there are none.

Pull requests need their author's agreement to the [contributor licence
agreement](.github/CLA.md), given in a comment. With it the licence of typslate
can change later; the versions already published keep theirs.

## Licence

This Source Code Form is subject to the terms of the Mozilla Public License, v.
2.0. If a copy of the MPL was not distributed with this file, You can obtain one
at https://mozilla.org/MPL/2.0/.

In short: any program may use typslate, a closed one too; whoever distributes
changed files of it has to offer the source of those files under the same
[licence](LICENSE).

The styles, `packages/styles`, and the line ends measured in Word,
`conformance/word-line-breaking`, are under the [MIT
License](packages/styles/LICENSE).

The hyphenation patterns and word lists in
`packages/word-layout/data/hyphenation` come from other projects under their own
terms: see [their notices](packages/word-layout/data/hyphenation/LICENSE.md).
