// How the reader finds what a context block printed, for
// docs/maintainers/how-it-reads.md.
#import "style.typ": *
#show: setup

#let row(y, name, note, hole) = {
  node((0, y), box(width: 46mm, align(right, stack(spacing: 7pt, name, by(note)))))
  node((1, y), [This report is])
  node((2, y), hole, stroke: 0.8pt + ink, corner-radius: 4pt)
  node((3, y), [long.])
  node(enclose: ((1, y), (2, y), (3, y)), stroke: 0.6pt + faint, corner-radius: 6pt, inset: 7pt)
}

#diagram(
  spacing: (6mm, 19mm),
  row(0, [The tree], [what `report.typ` says], `#context …`),
  row(1, [The page], [what Typst printed], [15 pages]),
  edge((1, 0), (1, 1), "-", by[the same]),
  edge((3, 0), (3, 1), "-", by[the same]),
  edge((2, 1), (2, 0), "->", by[so this is its text]),
)
