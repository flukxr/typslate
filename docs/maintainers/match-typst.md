# How `--match-typst` fits the pages

A DOCX holds text and its look, not its lines and pages. Word breaks those anew,
by its own rules and with the fonts it has, so the same document prints
otherwise from Word than from Typst. The model of Word's layout in
`@typslate/word-layout` tells where Word puts each line; the difference from
Typst's layout is then known and can be made up for.

`matchTypst` takes the written DOCX and Typst's layout. It changes spaces,
letter spacing, hyphens, margins and page breaks until the model has the lines
where Typst has them. Of the ways it tries it keeps the best, or the document as
it was. The spaces it sets fit the text as it stands, so the result is for
printing, not for editing.

## Fonts

Typst's fonts go into the DOCX. `typscope` writes the files of those Typst used
to a directory, and they are embedded from there.

- Word passes over embedded fonts with PostScript outlines or variations
  without a word, so these are turned into plain TrueType fonts first.
- The table `MATH` is left out: with it Word sets the formulas next to the text
  otherwise.
- Fonts whose licence does not allow embedding, and very big ones, are left out
  with a note.

## Limits

The result is as good as the model. Where Word differs from it, so do the pages,
and only printing from Word shows it. What the DOCX has otherwise than Typst
prints it, such as a line with text at both ends made into two paragraphs,
cannot be made up for.
