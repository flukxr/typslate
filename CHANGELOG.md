# Changelog

All notable changes to typslate are documented here, based on [Keep a
Changelog](https://keepachangelog.com/). The packages share one version.
Until 1.0.0 any release may change the document model, the API and the
options.

## [0.1.0-beta.2] - 2027-01-01

### Changed

- `docx`, the library that writes the DOCX, is pinned to 9.24.0, the version
  the tests run with. Before, npm installed the latest one.

## [0.1.0-beta.1] - 2027-01-01

The first beta. The README lists what is carried over and what is lost.

### Added

- Conversion of Typst documents to DOCX, with Word's own headings, lists,
  tables, footnotes, captions, equations and table of contents, and to
  Markdown. Typst 0.15.1 evaluates the document.
- The document model (IR) as JSON, `-t ir`, and an API with transforms and
  writers.
- Notes on what was left out or changed, on stderr or with `--json`, and
  `--strict`, which writes nothing when there are any.
- The style `vkr`, which formats bachelor theses in Russian (ВКР) by a
  university's guide of 2023.
- The style `gost-7.32`, which formats research reports by ГОСТ 7.32-2017.
- The style `gost-r-7.0.11`, which formats dissertations by ГОСТ Р 7.0.11-2011.
- The style `koeln-geschichte`, by the guide of the University of Cologne for
  papers in modern history.
- A model of Word's layout for the mode of Word 2013 and later. With the fonts
  of Windows at hand it gives the table of contents the page numbers of Word.
- The rule by which Word ends a line, described in
  `docs/reference/word-line-breaking.md`, and `conformance/word-line-breaking`: 27,414
  line ends measured in Word, for testing other engines.
- The layout Typst makes of a document, read through `typscope`, which is
  installed with the command: what `layout` and `context` blocks print, and
  what templates add. `--layout-adapter` names another build of it.
- Experimental: `--match-typst`, which fits the lines and pages of the DOCX
  to those of Typst.

[0.1.0-beta.2]: https://github.com/flukxr/typslate/releases/tag/v0.1.0-beta.2
[0.1.0-beta.1]: https://github.com/flukxr/typslate/releases/tag/v0.1.0-beta.1
