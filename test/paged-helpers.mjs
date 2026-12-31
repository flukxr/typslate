/** A layout as the layout adapter reports it. */

let next = 0;

export const id = () => `id${next++}`;

/** Items of one element: its start, what it holds, and its end. */
export function el(elem, fields, ...items) {
  const at = id();
  return [
    { t: "start", elem, id: at, x: 0, y: 0, fields },
    ...items.flat(),
    { t: "end", id: at },
  ];
}

export function text(value, x, y, w = value.length * 5, size = 10) {
  return {
    t: "text",
    x,
    y,
    w,
    size,
    text: value,
    font: "Libertinus Serif",
    weight: 400,
    style: "normal",
    fill: "#000000",
    lang: "en",
  };
}

export function layoutOf(...pages) {
  return {
    format: 1,
    typst: "0.15.1",
    adapter: "0.1.0",
    warnings: [],
    pages: pages.map((items) => ({ width: 595, height: 842, items })),
  };
}
