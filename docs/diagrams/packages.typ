// Which package needs which, for docs/maintainers/architecture.md.
#import "style.typ": *
#show: setup

#diagram(
  spacing: (8mm, 14mm),
  node((1, 0), `typslate`),
  node((0, 1), `styles`),
  node((1, 1), `docx`),
  node((2, 1), `word-layout`),
  node((1, 2), `core`),
  node((1, 3), `typst-api`),
  node((3, 0), `typst-cli`),
  node((3, 1), `typscope`),

  for to in ((0, 1), (1, 1), (2, 1), (3, 0), (3, 1)) { edge((1, 0), to, "->") },
  for from in ((0, 1), (1, 1), (2, 1)) { edge(from, (1, 2), "->") },
  edge((1, 2), (1, 3), "->"),
)
