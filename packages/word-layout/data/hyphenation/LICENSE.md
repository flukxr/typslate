# Where the hyphenation data comes from

The files of this directory are not covered by the licence of typslate but
by the licences below.

## Patterns: `*.pat.txt` and `ru.hyp.txt`

Unmodified copies of the plain-text files of
[hyph-utf8](https://github.com/hyphenation/tex-hyphen), from
`hyph-utf8/tex/generic/hyph-utf8/patterns/txt` at commit
`5684c0f51c0b81133db2efbe60a408b4155a3ff5`. The complete work can be had there.
The notices are those of the matching files in `patterns/tex`.

| File                       | Origin         | Version    | Copyright                                                                                                                                   | Licence                     |
| -------------------------- | -------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `de.pat.txt`               | `hyph-de-1996` | 2024-02-28 | (c) 2013-2024 Stephan Hennig, Werner Lemberg, Günter Milde, Sander van Geloven, Georg Pfeiffer, Gisbert W. Selke, Tobias Wendorf, Keno Wehr | MIT                         |
| `en.pat.txt`               | `hyph-en-us`   | 2005-05-30 | (C) 1990, 2004, 2005 Gerard D.C. Kuiken                                                                                                     | permissive notice, below    |
| `es.pat.txt`               | `hyph-es`      | 5.0        | (C) 1993, 1997 Javier Bezos, 2001-2019 Javier Bezos, CervanTeX                                                                              | MIT                         |
| `fr.pat.txt`               | `hyph-fr`      | 2.13       | (C) 1994-2002 Daniel Flipo, Bernard Gaulle, 2016 Arthur Reutenauer                                                                          | MIT                         |
| `ru.pat.txt`, `ru.hyp.txt` | `hyph-ru`      | 2003-03-10 | (C) 1999-2003 Alexander I. Lebedev                                                                                                          | LPPL 1.2 or later           |
| `uk.pat.txt`               | `hyph-uk`      | 2001-05-10 | (C) 1998-2001 Maksym Polyakov                                                                                                               | MIT or LPPL; used under MIT |

### MIT, for `de`, `es`, `fr` and `uk`

With the copyright notices of the table:

> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in
> all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

### Notice of `en`

> Copying and distribution of this file, with or without modification,
> are permitted in any medium without royalty provided the copyright
> notice and this notice are preserved.

### LPPL, for `ru`

This work may be distributed and/or modified under the conditions of the LaTeX
Project Public License, either version 1.2 of this licence or any later
version. Version 1.3c is in [LPPL-1.3c.txt](LPPL-1.3c.txt). The two files are
part of the work and unmodified. Their author does not support typslate.

## Words of Word: `*.word.txt`

Words that desktop Word hyphenates otherwise than the patterns do, with the
hyphens Word gives them, recorded in Word 16.0.20625 in December 2026.

The words were taken from the lists of the most frequent words in
[FrequencyWords](https://github.com/hermitdave/FrequencyWords) (`content/2018`)
by Hermit Dave, made from the OpenSubtitles 2018 texts and licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); five of the
Russian words come from elsewhere. The lists here keep only the words that
differ and add the hyphens. They are licensed under CC BY-SA 4.0 as well.
