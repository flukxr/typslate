// From a Typst document to a file, for the README.
#import "style.typ": *
#show: setup

#diagram(
  spacing: (24mm, 11mm),
  node((0, 1), `report.typ`),
  node((1, 0), [content]),
  node((1, 2), [layout]),
  node((2, 1), [*IR*], stroke: 0.8pt + ink, shape: "circle", inset: 9pt),
  node((3, 0), `report.docx`),
  node((3, 1), `report.md`),
  node((3, 2), `report.ir.json`),

  edge((0, 1), (1, 0), "->", by[Typst], bend: 14deg),
  edge((0, 1), (1, 2), "->", by[typscope], bend: -14deg, label-side: right),
  edge((1, 0), (2, 1), "->", by[reader], bend: 14deg, label-pos: 32%),
  edge((1, 2), (2, 1), "->", by[reader], bend: -14deg, label-pos: 32%, label-side: right),
  edge((2, 1), "->", by[styles], loop: top, size: 1.7em),
  edge((2, 1), (3, 0), "->", by[docx], bend: 14deg, label-pos: 60%),
  edge((2, 1), (3, 1), "->"),
  edge((2, 1), (3, 2), "->", bend: -14deg),
)
