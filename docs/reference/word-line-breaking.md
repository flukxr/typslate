# How Word ends a line

Since compatibility mode 15 (Word 2013 and later), Word for Windows chooses
where a line ends by its cost, with the formula TeX uses, but for one word at
a time instead of a whole paragraph:

```
badness = 100 · r³
cost    = (10 + badness)² + (10420 if the line ends with a hyphen)
```

`r` tells how far the line is from its natural width, as a share of a limit:

| Line                         | r                                                               |
| ---------------------------- | --------------------------------------------------------------- |
| justified, spaces stretched  | what each space gains ÷ **1/2** of its width                    |
| justified, spaces shrunk     | what each space loses ÷ **1/4** of its width; never more than 1 |
| not justified (left, ragged) | what is left between the last word and the edge ÷ **19.8 pt**   |

When a word does not fit, Word compares the line without the word, with each
part of it that a hyphen can end, and with the whole word squeezed in. The
lowest cost wins.

The rule was found on 17,414 recorded line ends of justified Russian text, and
agrees with Word on 17,409 of them. On 10,000 lines of English recorded
afterwards, in other words, fonts and sizes, it agrees on 9,989. The recordings
are in
[`conformance/word-line-breaking`](../../conformance/word-line-breaking), for any
layout engine to test itself against.

> **How far to trust the numbers.** 1/2, 1/4 and 10 are round numbers, but
> 10420 was fitted, and partly on the Russian recordings. Nothing was changed
> after the English ones: a cost of a hyphen from 10,350 to 10,400
> would have done a little better there, with 9 lines that differ, not 11.

## The rule step by step

Words are placed one after another. For the next word:

1. If the line holds it without shrinking anything, the word stays. No cost
   is worked out.
2. Otherwise the candidates are
   - the line without the word;
   - the line with each part of the word up to a place where it can be
     hyphenated, the hyphen included;
   - the line with the whole word.
3. A candidate that needs the spaces to shrink by more than a quarter of their
   width is out.
4. The candidate with the lowest cost ends the line. A line that takes the
   whole word this way ends after it, since one more word would only cost
   more. What is left of a hyphenated word starts the next line.

What counts as a space:

- The space in front of the word belongs to the line when the word, or a part
  of it, is on the line. Without the word that space hangs past the end: it
  takes no room and does not stretch.
- Only ordinary spaces stretch and shrink. A no-break space keeps its width.
- Spaces in front of the last tab of a line do not take part.

### Pseudocode

```
HYPHEN = 10420

cost(ratio, hyphen):
    return (10 + 100 · ratio³)² + (HYPHEN if hyphen else 0)

# free    what is left of the line; negative when the text runs past the edge
# spaces  total natural width of the spaces that can give or take
ratio(free, spaces):
    if free = 0:            return 0
    if free < −spaces / 4:  return IMPOSSIBLE
    if spaces = 0:          return INFINITY
    if free > 0:            return free / (spaces / 2)
    else:                   return −free / (spaces / 4)

# left    from the end of the space in front of the word to the edge
# last    width of that space
# spaces  total width of the spaces of the line, that one included
# parts   widths of the parts of the word with their hyphen, short to long
end_of_justified_line(word, parts, left, last, spaces):
    if word ≤ left: return WHOLE

    best, lowest = NOTHING, cost(ratio(left + last, spaces − last), no)
    if ratio(left − word, spaces) is possible:
        c = cost(ratio(left − word, spaces), no)
        if c ≤ lowest: best, lowest = WHOLE, c
    for part in parts:
        if ratio(left − part, spaces) is possible:
            c = cost(ratio(left − part, spaces), yes)
            if c ≤ lowest: best, lowest = part, c
    return best
```

`cost(IMPOSSIBLE)` and `cost(INFINITY)` are both infinite.

### Order and ties

The order above matters only when costs are equal: a later candidate wins, so
a longer part beats a shorter one, and a hyphen beats the whole word. Among
the recordings no two finite costs are equal, so for them this order is the
model's choice and not something seen in Word. It does decide a word
with no space in front of it: nothing can stretch, every cost is infinite, and
the longest part that fits is taken, as Word does.

### Units and rounding

The model counts in whole 1/4096 pt:

- a length in twips (1/20 pt) is multiplied by 204.8 and rounded, halves up;
- the advance of a glyph is `advance · size · 4096 / unitsPerEm`, rounded down,
  without hinting;
- a word fits when its width is less than or equal to what is left, with no
  tolerance;
- when the whole word is weighed against leaving it out, what each space gives
  or gains is first rounded down to a whole unit. Costs with a hyphen are
  worked out in floating point.

The recorded lines do not depend on this: plain floating point gives the same
answers. Word itself rounds a little otherwise: once it shrank the spaces
0.0003 pt further than the quarter.

## What follows from it

**Without hyphenation.** The cost grows with `r`, so comparing costs is
comparing ratios. A word is squeezed in when each space loses no more than half
of what each would gain without the word, and no more than a quarter of its
width.

**With hyphenation.** A hyphen that needs no shrinking pays off once the spaces
would otherwise be 1.487 times their natural width, where
`(10 + 100 · (2 · 0.487)³)² = 100 + 10420`. The more the hyphenated part
squeezes the line, the later it pays off. A hyphen can also win over a whole
word that fits only by shrinking the spaces nearly by a quarter.

**Text that is not justified.** The same cost, with 19.8 pt in place of the
spaces. Nothing shrinks, so of the parts of a word only the longest that fits
is weighed against leaving the word out. A line that would end up to 19.3 pt
short of the edge is left as it is. On a line without any word yet the longest
part is always taken. `w:hyphenationZone` has no effect.

The 19.8 pt come from the study behind the model; its recordings are not in
this repository. Two Word documents checked again for this page hold it less
tightly: one agrees with any value from 18.5 to 20.2 pt, the other agrees best
from 19.8 to 21 pt.

**Before compatibility mode 15** there is no cost. Spaces of justified lines do
not shrink. A word is hyphenated when more than `w:hyphenationZone` (18 pt
unless set) is left for it, at the last place where both the part with its
hyphen and the part with one more letter fit.

## How it compares

The same recordings against simpler rules. Each takes the longest part of the
word its limit allows; `n` is the number of spaces.

| Rule                                                           | 5–20 spaces, 7,500 lines | 0–4 spaces, 4,000 lines | English, 10,000 lines |
| -------------------------------------------------------------- | -----------------------: | ----------------------: | --------------------: |
| no shrinking                                                   |          4,978 (66.37 %) |         3,615 (90.38 %) |       7,299 (72.99 %) |
| shrink ≤ 20 % of the spaces                                    |          6,118 (81.57 %) |         3,924 (98.10 %) |       8,706 (87.06 %) |
| shrink ≤ 25 % of the spaces                                    |          5,918 (78.91 %) |         3,997 (99.92 %) |       8,667 (86.67 %) |
| shrink ≤ 25 % of the spaces and ≤ 0.3337 + 0.215/n of the word |          6,157 (82.09 %) |         3,997 (99.92 %) |       8,883 (88.83 %) |
| **cost of the line**                                           |      **7,499 (99.99 %)** |     **3,998 (99.95 %)** |   **9,989 (99.89 %)** |

These are rules, not programs: no layout engine was measured here. Another set
in Russian, 5,914 lines set close to the limit on purpose, agrees with the cost
on 5,912. [`compare.mjs`](../../conformance/word-line-breaking/compare.mjs) prints
all of this.

Of the 16 lines that differ, ten hold a word wider than the whole line, which
the rule does not cover. In five Word took the second lowest cost, which is
higher by 0.9 to 17.6. In the last one it shrank the spaces 0.0003 pt further
than the quarter.

How tightly the recordings hold the cost of a hyphen, by lines that differ:

| Cost of a hyphen | Russian, 17,414 | English, 10,000 |
| ---------------: | --------------: | --------------: |
|            2,500 |           1,377 |             441 |
|           10,000 |              57 |              22 |
|           10,350 |              10 |               9 |
|           10,380 |               7 |               9 |
|           10,410 |               4 |              10 |
|       **10,420** |           **5** |          **11** |
|           10,430 |               9 |              11 |
|           10,500 |              18 |              16 |
|           11,000 |              78 |              36 |

In TeX the term is the square of the penalty: 100² would be 10,000, and the
50 of plain TeX gives 2,500.

## What it does not cover

- **Where a word may be hyphenated.** That is Word's dictionary. The model uses
  the patterns of TeX with corrections, at least two letters before the hyphen
  and three after. They come close: of the 469 words of the English recordings
  348 are hyphenated in the same places. A line that ends in one of the others
  may end elsewhere in Word.
- **A word wider than the line.** It is broken between letters, without a
  hyphen.
- **Limits that forbid a hyphen**, such as `w:consecutiveHyphenLimit` and
  `w:suppressAutoHyphens`, and pages: Word moves a line that would end a page
  with a hyphen to the next page.
- **Breaks after a hyphen or a dash of the text.** They are free; what follows
  is the next word. An optional hyphen (`w:softHyphen`) costs as much as one
  from the dictionary.
- **Chinese, Japanese and Korean.** Lines there have more that can stretch and
  shrink. The model handles them by a similar comparison, which this page does
  not describe.
- **Other alignments, scripts and versions.** The recordings are of justified
  text in Russian and English. Word for Mac, Word for the web and other versions of Word
  for Windows were not recorded.

## How it was measured

|                    | Russian                                                | English                                                          |
| ------------------ | ------------------------------------------------------ | ---------------------------------------------------------------- |
| Word               | Word 2024 for Windows, 16.0.20625                      | the same                                                         |
| Date               | 24 December 2026                                       | 31 December 2026, after the rule was settled                     |
| Compatibility mode | 15                                                     | 15                                                               |
| Text               | Times New Roman 14 pt, no kerning                      | Times New Roman 12 pt, Calibri 11, Georgia 10, Arial 11.5        |
| Settings           | justified, automatic hyphenation                       | the same                                                         |
| Lines              | random short words, a longer word, a random line width | the same, 0–18 spaces, with 469 longer words in place of Russian |

Word saved each document as PDF, and the end of the opening line of each
paragraph was read from there. The places where a word can be hyphenated were
recorded from Word too, except in the set close to the limit, which takes them
from the patterns here.

The code is in
[`lines.ts`](../../packages/word-layout/src/model/lines.ts): `demerits`,
`squeezes`, `hyphenJustified` and `hyphenRagged`. `test/conformance.test.mjs`
runs it over the recordings.

## Where the ideas come from

- The cost of a line is Donald Knuth's, from TeX: `(l + b)² + p²`, with badness
  `100 · r³` and a line penalty of 10 (_The TeXbook_, chapter 14; D. E. Knuth
  and M. F. Plass, _Breaking Paragraphs into Lines_, 1981). TeX weighs whole
  paragraphs and caps badness at 10,000; with that cap 1,175 recordings would
  differ instead of 5.
- How far a justified line shrinks to take a word was measured earlier by
  [WordCraft](https://github.com/storytold/wordcraft): the quarter of a space
  ([#3202](https://github.com/storytold/wordcraft/pull/3202)), the half of the
  stretch ([#6655](https://github.com/storytold/wordcraft/issues/6655)) and the
  share of the word
  ([#7007](https://github.com/storytold/wordcraft/pull/7007)).
  [F-Office](https://github.com/f-hq/f-office) has the quarter too, and the
  half as `E(3k − 2) ≤ k(g + s)`. For whole words the cost gives the same rule.
- Two pull requests to WordCraft, open in December 2026, already choose between
  leaving a whole word out and squeezing it in by a cost, where shrinking counts
  twice as much as stretching:
  [#2604](https://github.com/storytold/wordcraft/pull/2604) of October and
  [#12196](https://github.com/storytold/wordcraft/pull/12196) of December 2026.
  Neither weighs a word that hyphenation breaks.
- The same cost, with a price for the hyphen, was already in the code of
  [twip](https://github.com/jaxcksn/twip) and
  [MROffice](https://github.com/XinaTian/MROffice) in November 2026, and for
  whole words in [ooxml](https://github.com/ChristopherVR/ooxml) in December. We
  did not know of them: the rule on this page was found from our own recordings
  of Word.
- We have not seen the form for text that is not justified anywhere else.
