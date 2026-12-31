// What the diagrams share. After a change compile each twice, for a light and a
// dark page:
//   typst compile docs/diagrams/pipeline.typ docs/diagrams/pipeline.svg
//   typst compile --input theme=dark docs/diagrams/pipeline.typ docs/diagrams/pipeline-dark.svg
#import "@preview/fletcher:0.6.0" as fletcher: edge, node

#let dark = sys.inputs.at("theme", default: "light") == "dark"
#let ink = if dark { rgb("#d1d7e0") } else { rgb("#1f2328") }
#let faint = if dark { rgb("#9198a1") } else { rgb("#59636e") }

#let setup(body) = {
  set page(width: auto, height: auto, margin: 6pt, fill: none)
  set text(size: 15pt, fill: ink)
  show raw: set text(size: 1.15em)
  body
}

/// Who does the work, beside an arrow.
#let by(body) = text(size: 12pt, fill: faint, body)

#let diagram = fletcher.diagram.with(
  edge-stroke: 0.8pt + ink,
  node-inset: 9pt,
)
