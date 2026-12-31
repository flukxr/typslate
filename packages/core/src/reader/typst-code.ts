/** Typst code the reader runs with the document. */

export const DOC_LABEL = "typslate-doc";

const PROBE_LABEL = "typslate-probe";

const TEXT_LABEL = "typslate-text";

/**
 * Show rules that record, as labelled metadata, text Typst formats itself
 * and the content tree does not hold: bibliography entries, citations and
 * what references print ("Рис. 1", "Раздел 2.1").
 * Each rule returns its element unchanged, so the document's own output is
 * untouched; the records are read back with `query` after layout.
 *
 * Inside a bibliography, `t` records each piece of text, and paired
 * markers record the structure around it: a grid cell (numbered styles put
 * the label and the entry in cells), a block (other styles put each entry in
 * one), the heading, links and emphasis.
 *
 * A reference records its text as `rt`, apart from the `t` of a citation it
 * prints, since both rules see the same text. The outline is marked so that
 * references it repeats from headings can be told apart.
 *
 * A caption records its text as `ct`, so its printed prefix ("Рисунок 1 —")
 * can be told from its body, and the separator a set rule gives it: `show
 * text` sees no spaces, so `[ — ]` prints as "—". What a formula or the mark
 * of a footnote prints stands between `gap` and `/gap`. An enum records the
 * markers of its items.
 *
 * Every paragraph and heading records the settings Typst laid it out with,
 * lengths in points: font, size, alignment, spacing and the page. A heading
 * also records how far from the left margin it starts, which catches
 * padding a template's show rule adds around it, and whether it starts at
 * the top of a page. An `align` records the page too: a title page may hold
 * no paragraph. A caption records where it sits and its alignment.
 *
 * Apart from these, every piece of text records itself under a label of its
 * own, with its width, alignment and look (weight, style, size, colour and
 * whether `upper` or `lower` changes its case), so text that only exists
 * once laid out (what a `context` block or a page footer prints) can be
 * recovered. The outline, bibliographies, references, citations, captions
 * and headings mark where they are in that stream. Vertical spacing
 * records itself there too: its place in the stream tells how much space
 * `v(1fr)` took.
 *
 * Every line of a paragraph or heading records itself as `ln`, through
 * line numbering whose numbers print nothing: a line number sits in the
 * margin at its line's baseline, so it tells where each line is without
 * touching the text. A template that numbers lines itself takes this over.
 */
export const PROBE_HEAD = `#let typslate-probe(..fields) = [#metadata(fields.named())<${PROBE_LABEL}>]
#let typslate-mark(k) = [#metadata((k: k))<${TEXT_LABEL}>]
`;

/**
 * The probes that record every piece of text and every line. A layout
 * adapter reports both itself, so these are left out when there is one.
 *
 * That `upper` or `lower` sets a text shows in its size: no other case
 * has it. The height counts too, since in a monospaced font all widths are
 * the same. There a tall letter gives a text the height of another case, so
 * one of the letters that would change has to tell it alone as well; where
 * nothing tells the two apart the text stays as written.
 */
const TEXT_PROBES = `#let typslate-size(t) = measure(text(top-edge: "bounds", bottom-edge: "bounds", t))
#let typslate-shown(t, case, other) = typslate-size(t) == typslate-size(case(t)) and typslate-size(t) != typslate-size(other(t))
#let typslate-cased(t, case, other) = t.text != case(t.text) and typslate-shown(t, case, other) and {
  let letters = t.text.clusters()
  letters.len() == 1 or letters.dedup().any(c => c != case(c) and typslate-shown(text(c), case, other))
}
#show text: t => {
  context {
    let w = measure(t).width
    [#metadata((k: "t", s: t.text, w: w / 1pt,
      al: if align.alignment.x != none { repr(align.alignment.x) },
      wt: text.weight, it: text.style != "normal", z: text.size.to-absolute() / 1pt,
      fill: if type(text.fill) == color { text.fill.to-hex() },
      up: typslate-cased(t, upper, lower), lo: typslate-cased(t, lower, upper)))<${TEXT_LABEL}>]
  }
  t
}
#set par.line(numbering: n => context [#metadata((k: "ln"))<${TEXT_LABEL}>])
`;

export const OTHER_PROBES = `#show v: it => {
  context [#metadata((k: "v", a: repr(it.amount),
    pt: if type(it.amount) == length { it.amount.to-absolute() / 1pt }))<${TEXT_LABEL}>]
  it
}
#show outline: it => { context typslate-probe(k: "outline", depth: it.depth, leading: par.leading.to-absolute() / 1pt); typslate-mark("skip"); it; typslate-mark("/skip"); typslate-probe(k: "/outline") }
#let typslate-pt(v, base: 0pt) = if type(v) == length { v.to-absolute() / 1pt } else if type(v) == relative { (v.ratio / 100% * base + v.length.to-absolute()) / 1pt }
#let typslate-page() = {
  let (width, height) = (page.width, page.height)
  if type(width) != length or type(height) != length { return none }
  if page.flipped { (width, height) = (height, width) }
  let margin = page.margin
  let side(name, other, base) = {
    let v = if type(margin) == dictionary { margin.at(name, default: margin.at(other, default: auto)) } else { margin }
    if v == auto { 2.5 / 21 * calc.min(width, height) / 1pt } else { typslate-pt(v, base: base) }
  }
  (width: width / 1pt, height: height / 1pt, margin: (
    top: side("top", "top", height), right: side("right", "outside", width),
    bottom: side("bottom", "bottom", height), left: side("left", "inside", width),
  ))
}
#show align: it => {
  context typslate-probe(k: "page-at", page: typslate-page(), at: (page: here().position().page))
  it
}
#let typslate-text() = (
  fonts: (if type(text.font) == array { text.font } else { (text.font,) }).map(f => if type(f) == dictionary { f.name } else { f }),
  size: typslate-pt(text.size), weight: text.weight, line-height: measure[X].height / 1pt,
  align: if align.alignment.x != none { repr(align.alignment.x) },
  hyphenate: if text.hyphenate == auto { par.justify } else { text.hyphenate },
)
#show raw: it => {
  context typslate-probe(k: "raw-style", ..typslate-text())
  it
}
#let typslate-list-depth = state("typslate-list-depth", 0)
#show list: it => {
  context {
    let depth = typslate-list-depth.get()
    let m = it.at("marker", default: list.marker)
    typslate-probe(k: "list", items: it.children.len(), marker: if type(m) == function { m(depth) } else if type(m) == array { m.at(calc.rem(depth, m.len())) } else { m })
  }
  typslate-list-depth.update(d => d + 1)
  it
  typslate-list-depth.update(d => d - 1)
}
#show figure: it => {
  context typslate-probe(k: "figure", n: query(selector(figure).before(it.location())).len(), breakable: block.breakable)
  it
}
#show quote: it => {
  context typslate-probe(k: "quote", n: query(selector(quote).before(it.location())).len(),
    left: typslate-pt(pad.left), right: typslate-pt(pad.right))
  it
}
#show math.equation.where(block: true): it => {
  if it.numbering != none {
    place(hide({
      typslate-probe(k: "equation-number")
      typslate-mark("skip")
      show text: t => { typslate-probe(k: "et", s: t.text); t }
      numbering(it.numbering, ..counter(math.equation).at(it.location()))
      typslate-mark("/skip")
      typslate-probe(k: "/equation-number")
    }))
  }
  it
}
#show par: it => {
  context {
    let indent = par.first-line-indent
    if type(indent) != dictionary { indent = (amount: indent, all: false) }
    typslate-probe(k: "par-style", ..typslate-text(), tracking: typslate-pt(text.tracking), lang: text.lang, justify: par.justify,
      leading: typslate-pt(par.leading), spacing: typslate-pt(par.spacing),
      indent: typslate-pt(indent.amount), indent-all: indent.all, page: typslate-page(),
      at: { let p = here().position(); (page: p.page, x: p.x / 1pt, y: p.y / 1pt) })
  }
  it
}
#let typslate-cell-depth = state("typslate-cell-depth", 0)
#let typslate-cell(c) = {
  context typslate-probe(k: "cell-at", x: c.x, y: c.y, colspan: c.colspan, align: c.align,
    fill: if type(c.fill) == color { c.fill.to-hex() },
    around: if align.alignment.x != none { repr(align.alignment.x) }, leading: typslate-pt(par.leading),
    at: { let p = here().position(); (page: p.page, x: p.x / 1pt, y: p.y / 1pt) })
  typslate-cell-depth.update(d => d + 1)
  c
  typslate-cell-depth.update(d => d - 1)
}
#show table.cell: typslate-cell
#show grid.cell: typslate-cell
#let typslate-grid(kind, it) = {
  context typslate-probe(k: "grid-at", kind: kind, columns: it.columns, n: it.children.len(),
    inset: it.inset, bare: it.stroke == none,
    align: if align.alignment.x != none { repr(align.alignment.x) },
    at: { let p = here().position(); (page: p.page, x: p.x / 1pt, y: p.y / 1pt) })
  it
}
#show table: it => typslate-grid("table", it)
#show grid: it => typslate-grid("grid", it)
#show heading: it => {
  context {
    let page = typslate-page()
    typslate-probe(k: "heading-style", level: it.level, body: it.body, label: if it.has("label") { str(it.label) },
      ..typslate-text(), indent: if page != none { here().position().x / 1pt - page.margin.left },
      page-top: if page != none { here().position().y / 1pt - page.margin.top < 1 },
      in-cell: typslate-cell-depth.get() > 0,
      above: typslate-pt(block.above), below: typslate-pt(block.below))
  }
  typslate-mark("heading")
  it
}
`;

/**
 * The probes that record what each reference, citation, figure caption and
 * bibliography printed, and the markers of each enum. A layout adapter reports these itself, so they are
 * left out when there is one.
 */
const LAID_OUT_PROBES = `#show bibliography: it => {
  show text: t => { typslate-probe(k: "t", s: t.text); t }
  show grid.cell: c => { typslate-probe(k: "cell", x: c.x, y: c.y); c }
  show block: b => { typslate-probe(k: "block"); b }
  show heading: it => {
    show h: gap => { typslate-probe(k: "t", s: " "); gap }
    typslate-probe(k: "heading"); it; typslate-probe(k: "/heading")
  }
  show link: l => {
    typslate-probe(k: "link", dest: if type(l.dest) == str { l.dest } else { none })
    l
    typslate-probe(k: "/link")
  }
  show emph: e => { typslate-probe(k: "emph"); e; typslate-probe(k: "/emph") }
  show strong: e => { typslate-probe(k: "strong"); e; typslate-probe(k: "/strong") }
  typslate-probe(k: "bibliography"); typslate-mark("skip"); it; typslate-mark("/skip"); typslate-probe(k: "/bibliography")
}
#show figure.caption: it => {
  context typslate-probe(k: "caption", body: it.body, kind: if type(it.kind) == str { it.kind } else { repr(it.kind) },
    separator: if figure.caption.separator != auto { figure.caption.separator },
    position: repr(figure.caption.position), align: if align.alignment.x != none { repr(align.alignment.x) })
  context [#metadata((k: "caption", a: repr(figure.caption.position),
    of: if type(it.kind) == str { it.kind } else { repr(it.kind) }))<${TEXT_LABEL}>]
  {
    let gap(e) = { typslate-probe(k: "gap"); e; typslate-probe(k: "/gap") }
    show text: t => { typslate-probe(k: "ct", s: t.text); t }
    show math.equation: gap
    show footnote: gap
    it
  }
  typslate-mark("/caption")
  typslate-probe(k: "/caption")
}
#show enum: it => {
  context {
    let reversed = it.at("reversed", default: enum.reversed)
    let style = it.at("numbering", default: enum.numbering)
    let next = it.at("start", default: enum.start)
    if next == auto { next = if reversed { it.children.len() } else { 1 } }
    let numbers = ()
    for item in it.children {
      let own = item.at("number", default: auto)
      if type(own) == int { next = own }
      numbers.push(next)
      next += if reversed { -1 } else { 1 }
    }
    typslate-probe(k: "enum", markers: numbers.map(n => numbering(style, calc.max(n, 0))),
      pattern: if type(style) == str { style }, numbers: numbers, full: it.at("full", default: enum.full))
  }
  it
}
#show footnote: it => { typslate-mark("skip"); it; typslate-mark("/skip") }
#show raw.where(block: false): it => { typslate-mark("code"); it; typslate-mark("/code") }
#show footnote.entry: it => {
  context [#metadata((k: "note", s: numbering(it.note.numbering, ..counter(footnote).at(it.note.location()))))<${TEXT_LABEL}>]
  it
}
#let typslate-cited(it) = {
  show footnote: note => { typslate-probe(k: "cited-note"); note }
  it
}
#show ref: it => {
  typslate-probe(k: "ref", target: str(it.target))
  typslate-mark("skip")
  { show text: t => { typslate-probe(k: "rt", s: t.text); t }; typslate-cited(it) }
  typslate-mark("/skip")
  typslate-probe(k: "/ref")
}
#show cite: it => {
  typslate-probe(k: "cite", key: str(it.key))
  typslate-mark("skip")
  { show text: t => { typslate-probe(k: "t", s: t.text); t }; typslate-cited(it) }
  typslate-mark("/skip")
  typslate-probe(k: "/cite")
}
`;

/**
 * What a layout adapter cannot tell in place of `LAID_OUT_PROBES`: where
 * the bibliography is, so its entries' paragraphs and title are left out of
 * the document's style, as with the full probe.
 */
export const LAYOUT_PROBES = `#show bibliography: it => { typslate-probe(k: "bibliography-span"); it; typslate-probe(k: "/bibliography-span") }
`;

/** Every probe, as the reader adds them when there is no layout adapter. */
export const PROBES = PROBE_HEAD + TEXT_PROBES + OTHER_PROBES + LAID_OUT_PROBES;

/**
 * Typst code that serialises evaluated content into plain dictionaries.
 *
 * It runs inside Typst, so it can tell elements apart that Typst's own JSON
 * output merges (a `list.item` and an `enum.item` both serialise as "item").
 * Every node is `{ kind, fields, label? }`; labels become plain strings.
 * Nested sequences and styled content come out as one flat sequence: the
 * styles cannot be read, and a long document nests them too deep to walk
 * them one call per level. Its `rules` tell before which children styles
 * begin or end. Labelled ones keep their place.
 */
export const WALK_EXPRESSION = `{
  // Sequences and styled content nest once per set or show rule, deeper
  // than Typst lets functions recurse: they are spliced flat with a loop
  let nested(it) = repr(it.func()) in ("sequence", "styled") and not it.has("label")
  let flat(it) = {
    let (out, stack, rules) = ((), (it,), ())
    // Typst stops a while loop after 10000 rounds, fewer than a long
    // document has pieces, but counts the rounds of an inner one anew
    while stack.len() > 0 {
      let rounds = 0
      while stack.len() > 0 and rounds < 5000 {
        rounds += 1
        let node = stack.pop()
        if node == none { rules.push(out.len()) }
        else if not nested(node) { out.push(node) }
        else if repr(node.func()) == "sequence" { stack += node.children.rev() }
        else {
          rules.push(out.len())
          stack += (none, node.child)
        }
      }
    }
    (out, rules)
  }
  // In a formula it is told that content is styled, though not how
  let walk(it, math: false) = {
    let walk = walk.with(math: math or (type(it) == content and it.func() == std.math.equation))
    if type(it) == array { return it.map(walk) }
    if type(it) != content { return it }
    if nested(it) {
      let (children, rules) = flat(it)
      let fields = (children: children.map(walk))
      if rules.len() > 0 { fields.insert(..if math { ("styled", true) } else { ("rules", rules.dedup()) }) }
      return (kind: "sequence", fields: fields)
    }
    let f = it.func()
    let kind = if f == enum.item { "enum-item" } else if f == list.item { "list-item" } else if f == terms.item { "terms-item" } else { repr(f) }
    let fields = (:)
    for (key, value) in it.fields() {
      if key != "label" { fields.insert(key, walk(value)) }
    }
    let out = (kind: kind, fields: fields)
    if it.has("label") { out.insert("label", str(it.label)) }
    out
  }
  walk(query(<${DOC_LABEL}>).first())
}`;

/**
 * One record after the document with the numbers Typst shows for its
 * headings, figures and equations, each counter displayed at its element's
 * location. Unlike show rules, a query also sees elements whose show rule a
 * template replaces with content of its own.
 */
export const NUMBERS_PROBE = `#context {
  let number(it, counter) = if it.numbering != none { counter.display(it.numbering, at: it.location()) }
  let label(it) = if it.has("label") { str(it.label) }
  let titles = query(selector(heading).within(outline))
  let skipped = (titles + query(selector(heading).within(bibliography))).map(it => it.location())
  typslate-probe(
    k: "numbers",
    headings: query(heading).filter(it => it.location() not in skipped).map(it => (
      body: it.body, number: number(it, counter(heading)), label: label(it), level: it.level,
      page: counter(page).display(at: it.location()),
      at: it.location().page(), y: it.location().position().y / 1pt,
    )),
    equations: query(math.equation.where(block: true)).map(it => (
      number: number(it, counter(math.equation)), label: label(it),
      numbered: it.numbering != none,
    )),
    outline-titles: titles.map(it => it.body),
    quotes: query(quote).map(it => (body: it.body, block: it.block, quotes: it.quotes)),
    bibliography-pages: query(bibliography).map(it => counter(page).display(at: it.location())),
    figures: query(figure).map(it => (
      kind: if type(it.kind) == str { it.kind } else { repr(it.kind) },
      number: number(it, it.counter),
      numbered: it.numbering != none,
      page: counter(page).display(at: it.location()),
    )),
  )
}
`;

/** The content tree and the probe records, from one Typst run. */
export const READ_EXPRESSION = `(
  root: ${WALK_EXPRESSION},
  probes: query(<${PROBE_LABEL}>).map(it => it.value),
  texts: query(<${TEXT_LABEL}>).map(it => {
    let at = it.location().position()
    (..it.value, page: at.page, x: at.x / 1pt, y: at.y / 1pt,
      n: counter(page).at(it.location()).first())
  }),
)`;
