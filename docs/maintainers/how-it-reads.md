# How a document is read

## From Typst's evaluation

Typst evaluates the document, so imports, functions and templates behave
exactly as in `typst compile`. A small Typst walker turns the evaluated
content into plain data. The user's file is included by path and never
copied, so diagnostics point at the user's own file and line. Show rules added
around it ("probes") record what Typst formats itself, such as bibliography
entries, citations and the text of references ("Рис. 1"), and the page and
text settings each paragraph and heading was laid out with, without changing
the output.

What a `context` block prints, such as a template's `подпись, дата` or the
`Отчёт 15 с., 3 рис.` line of an abstract, exists only once laid out. A probe
records every piece of text Typst prints; the tree's own text is matched to it
in order, and what lies between where the tree has a `context` block is taken
as that block's text. This is best effort. For `This report is #context … long.`:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../diagrams/matching-dark.svg">
  <img src="../diagrams/matching.svg" alt="The tree is what report.typ says: “This report is”, a context block, “long.” The page is what Typst printed: “This report is 15 pages long.” The words around are the same in both, so “15 pages” is the text of the context block.">
</picture>

The same stream gives the page header and footer: what most pages print, with
the page number, the number of pages and the heading the page is under as
fields, and the first page's own when it differs (DOCX writes it as a different
first page). A number is the page's where it follows the page counter from page
to page. A text is that of a running heading where the pages under two headings
or more each print their own; in DOCX a `STYLEREF` field looks it up by a
character style on the text of the headings. The table of contents carries the
page numbers Typst laid the headings out on, unless those of Word are known.

The stream also tells how text looks. Text whose weight, style, size or
colour differs from the body text, as `text(..)` sets it, keeps that look;
text `upper` capitalises is written in capitals, except in headings, whose
look is their style's. Text that `sub` or `super` sets is Word's own subscript
and superscript. Markdown keeps bold, italic and scripts only. Vertical space
set with `v` is kept as an empty line of that height: a fixed length as it
is, and `v(1fr)` as 90% of the space it took in Typst, since Word sets text
a little differently and space that overflows a page pushes what follows
onto the next one.

## From the layout

Evaluation cannot look into `layout` and `context` blocks. The reader can
therefore also read the document as Typst laid it out, through a layout
adapter built for exactly the Typst release in use (`typscope`, through
typst-api's `layout()`). The layout tells where it drew such blocks, not which
of the tree each one is, so the two are paired in order by the text around
them, and what the block printed is read in its place: headings, paragraphs
with their alignment, line breaks and links, lists, tables, figures, formulas,
pictures, code, footnotes and the look of the text. When the content tree holds
less than half the text the layout prints all the same, as with a template that
draws the body in a way of its own, the whole document is read so.

With a layout adapter, what a template prints around the text it is given is
carried too: lines above a heading, such as `ПРИЛОЖЕНИЕ А`, the entries of the
table of contents as the template writes them, a contents of an appendix's
own, and the words its show rules style.

`layoutExecutable` (`--layout-adapter <file>`) names the adapter; without one
for the Typst release in use the reader works from evaluation alone. `layout:
false` (`--no-layout`) skips the layout.

## How it is written

**Unknown elements** are kept as their text and noted. Bibliography entries
are kept as formatted text, not as structured data.

**Numbers** are taken as Typst printed them: heading numbers, caption prefixes
such as `Таблица 1 — `, equation numbers, list markers and the outline title.

**Theorems** are figures without a caption in most templates, whose show rule
prints the name and the number. Typst's evaluation does not tell what it
prints, so they are looked for in the text of the page, right before the
figure's own, by the figure's supplement.

**Tables and grids** keep their layout: spanning cells, cell alignment, column
widths, `table.hline` lines and cells inside cells, whether a call or a set
rule gives them. A grid, or a table with `stroke: none`, is written without
lines, so a title page laid out with them reads as in Typst. Word sizes no
column to its content as Typst does with `auto`; such a column gets the width
Typst gave it and a little more, since Word sets text a little differently, or
the width of its longest line, estimated, where Typst's is not known.

**References** to a heading, a figure or an equation link to a bookmark on it
in DOCX: the heading, the caption, or the equation number. Citations are not
linked to their bibliography entries, since the entries carry no keys. The
table of contents is Word's own field; its entries link to the headings.

**Formulas** are written as Word equations (OMML) in DOCX and in Typst's own
syntax in Markdown. Evaluation tells that part of a formula is styled but not
how, so `bold(x)` and `bb(R)` are read from the layout, where `typscope`
gives the body of each formula with its styles. Word has
one script alphabet, so `cal` and `scr` look the same there. The number of an
equation sits at the right margin: an equation of one line stays a displayed
one, one of several lines is set inline, centred with a tab.

**The style** is the one most paragraphs, and most headings of each level,
share: page size and margins, font, size, alignment, first-line indent, line
and paragraph spacing, and whether headings start a page. A heading keeps
what sets it apart from its level, such as alignment. Pages with a size or
margins of their own, such as a title page, are a section of their own in
DOCX. Typst's own fonts, such as Libertinus Serif, are named as they are; Word
shows them only where they are installed.
