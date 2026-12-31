import assert from "node:assert/strict";
import test from "node:test";

const part = (name) => import(`../packages/word-layout/dist/font/${name}.js`);
const { drawGlyph } = await part("charstring");
const { writeOutlines } = await part("glyf");
const { readTables, writeTables } = await part("sfnt");
const { embedFonts } = await part("embed");
const { printedFamilies, renameFonts, slotsOf } = await part("families");

/** A number of a charstring, by its shortest form. */
const number = (value) =>
  Math.abs(value) <= 107
    ? [value + 139]
    : [28, (value >> 8) & 255, value & 255];

/** A charstring of numbers and operators, those as `[12, 35]` or `{ op }`. */
const program = (...items) =>
  Uint8Array.from(
    items.flatMap((item) => (typeof item === "number" ? number(item) : item)),
  );
const RMOVETO = [21];
const HLINETO = [6];
const ENDCHAR = [14];

const ends = (contour) =>
  [{ to: contour.start }, ...contour.segments].map(({ to }) => [to.x, to.y]);

test("draws the lines of a glyph, past its width and hints", () => {
  const square = program(
    ...[500, 10, 20, 30, 40, [18]], // the width, then two stems
    ...[5, 6, [19], [0b11100000]], // a third one in front of the mask
    ...[100, 0, RMOVETO, 300, 200, -300, HLINETO, ENDCHAR],
  );
  assert.deepEqual(drawGlyph(square, [], []).map(ends), [
    [
      [100, 0],
      [400, 0],
      [400, 200],
      [100, 200],
    ],
  ]);
});

test("draws curves that turn, run straight and come in pairs", () => {
  const endOf = (...items) =>
    ends(drawGlyph(program(0, 0, RMOVETO, ...items, ENDCHAR), [], [])[0]).at(
      -1,
    );
  assert.deepEqual(endOf(10, 20, 30, 40, [31]), [30, 70]); // hvcurveto
  assert.deepEqual(endOf(10, 20, 30, 40, 5, [31]), [35, 70]);
  assert.deepEqual(endOf(10, 20, 30, 40, [30]), [60, 40]); // vhcurveto
  assert.deepEqual(endOf(10, 20, 30, 40, [27]), [70, 30]); // hhcurveto
  assert.deepEqual(endOf(7, 10, 20, 30, 40, [26]), [27, 80]); // vvcurveto
  assert.deepEqual(endOf(1, 2, 3, 4, 5, 6, 7, [12, 34]), [25, 0]); // hflex
  // flex1 goes farther up than aside here, so it ends right above its start
  assert.deepEqual(endOf(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, [12, 37]), [0, 41]);
});

test("calls the subroutines of the font by numbers around zero", () => {
  const line = program(50, HLINETO, [11]);
  const called = program(0, 0, RMOVETO, -107, [10], -107, [29], ENDCHAR);
  const [contour] = drawGlyph(called, [line], [line]);
  assert.equal(contour.segments.at(-1).to.x, 100);
  assert.throws(() => drawGlyph(called, [], []), /calls what the font has not/);
});

/** The points of a glyph without composite parts. */
function pointsOf(glyf) {
  const view = new DataView(glyf.buffer, glyf.byteOffset, glyf.byteLength);
  const contours = view.getInt16(0);
  const count = view.getUint16(8 + 2 * contours) + 1;
  const flags = glyf.subarray(12 + 2 * contours, 12 + 2 * contours + count);
  let at = 12 + 2 * contours + count;
  const read = (short, same) => {
    let value = 0;
    return Array.from(flags, (flag) => {
      if (flag & short) value += flag & same ? glyf[at++] : -glyf[at++];
      else if (!(flag & same)) {
        value += view.getInt16(at);
        at += 2;
      }
      return value;
    });
  };
  const xs = read(2, 16);
  const ys = read(4, 32);
  return xs.map((x, index) => ({
    x,
    y: ys[index],
    on: (flags[index] & 1) > 0,
  }));
}

test("turns cubic curves into quadratic ones no farther than a unit", () => {
  // A quarter of a circle, closed by lines
  const contour = {
    start: { x: 1000, y: 0 },
    segments: [
      {
        first: { x: 1000, y: 552 },
        second: { x: 552, y: 1000 },
        to: { x: 0, y: 1000 },
      },
      { to: { x: 0, y: 0 } },
    ],
  };
  const { glyf, left, maxPoints } = writeOutlines([[contour], []], 1000);
  const points = pointsOf(glyf);
  assert.equal(points.length, maxPoints);
  assert.deepEqual(left, [0, 0]);
  // The other way round than PostScript has it
  assert.deepEqual(points.slice(0, 2), [
    { x: 1000, y: 0, on: true },
    { x: 0, y: 0, on: true },
  ]);
  const curve = points.slice(2);
  for (let at = 0; at + 2 < curve.length; at += 2) {
    const [a, b, c] = curve.slice(at, at + 3);
    const middle = [a.x / 4 + b.x / 2 + c.x / 4, a.y / 4 + b.y / 2 + c.y / 4];
    assert.ok(Math.abs(Math.hypot(...middle) - 1000) < 2);
  }
});

test("writes the tables of a font so that they add up", () => {
  const tables = new Map([
    ["head", new Uint8Array(54).fill(3)],
    ["cmap", Uint8Array.of(1, 2, 3, 4, 5)],
  ]);
  const font = writeTables(tables);
  const back = readTables(font);
  assert.deepEqual([...back.keys()], ["cmap", "head"]);
  assert.deepEqual([...back.get("cmap")], [1, 2, 3, 4, 5]);
  const view = new DataView(font.buffer);
  let sum = 0;
  for (let at = 0; at < font.length; at += 4)
    sum = (sum + view.getUint32(at)) >>> 0;
  assert.equal(sum, 0xb1b0afba);
});

const DOCUMENT = {
  "[Content_Types].xml": '<Types xmlns="x"></Types>',
  "word/_rels/document.xml.rels": "<Relationships></Relationships>",
  "word/settings.xml":
    '<w:settings><w:zoom w:percent="100"/><w:compat/></w:settings>',
};

test("puts fonts into a document, hidden by their keys", () => {
  const data = Uint8Array.from({ length: 64 }, (_, at) => at);
  const parts = { ...DOCUMENT };
  const files = embedFonts(parts, [{ family: "A & B", slot: "bold", data }]);
  const table = parts["word/fontTable.xml"];
  assert.match(table, /w:name="A &amp; B".*<w:embedBold r:id="rIdFont1"/);
  assert.match(
    parts["word/settings.xml"],
    /<w:zoom [^>]*\/><w:embedTrueTypeFonts\/><w:compat\/>/,
  );
  const key = /w:fontKey="\{([^}]+)\}"/.exec(table)[1];
  const bytes = Buffer.from(key.replaceAll("-", ""), "hex").reverse();
  const hidden = files["word/fonts/font1.odttf"];
  assert.deepEqual(
    hidden.map((byte, at) => (at < 32 ? byte ^ bytes[at % 16] : byte)),
    data,
  );
});

test("gives no type or link to the fonts twice", () => {
  // Word takes such a document for a broken one
  const data = new Uint8Array(64);
  const parts = { ...DOCUMENT };
  embedFonts(parts, [{ family: "A", slot: "regular", data }]);
  const once = { ...parts };
  embedFonts(parts, [{ family: "A", slot: "regular", data }]);
  for (const name of ["[Content_Types].xml", "word/_rels/document.xml.rels"])
    assert.equal(parts[name], once[name]);
});

const text = (string, font, weight = 400) => ({
  t: "text",
  text: string,
  font,
  weight,
  style: "normal",
});

const runs = (family, string) =>
  `<w:r><w:rPr><w:rFonts w:ascii="${family}" w:hAnsi="${family}"/></w:rPr><w:t>${string}</w:t></w:r>`;

test("names the families Typst printed the text in", () => {
  const layout = {
    pages: [
      {
        items: [
          text("body text of the document", "Libertinus Serif"),
          text("code", "DejaVu Sans Mono"),
          text("Title", "PT Sans"),
        ],
      },
    ],
  };
  const parts = {
    "word/styles.xml": "",
    "word/document.xml":
      runs("Missing", "body text") +
      runs("Consolas", "code") +
      runs("Pt Sans", "Title") +
      runs("Arial", "elsewhere") +
      runs("Unknown", "elsewhere"),
  };
  const hasWord = (family) => ["Consolas", "Arial"].includes(family);
  const names = printedFamilies(parts, layout, { hasWord });
  assert.deepEqual(Object.fromEntries(names), {
    Missing: "Libertinus Serif",
    Consolas: "DejaVu Sans Mono",
    "Pt Sans": "PT Sans",
    Unknown: "Libertinus Serif",
  });
  assert.match(
    renameFonts(parts, names)["word/document.xml"],
    /w:ascii="Libertinus Serif" w:hAnsi="Libertinus Serif"/,
  );
  // A style names its fonts itself
  assert.equal(
    printedFamilies(parts, layout, { hasWord, restyled: true }).has("Consolas"),
    false,
  );
});

test("takes the weight most of the text is in", () => {
  const font = (weight) => ({ family: "A", weight, style: "normal" });
  const slots = slotsOf("A", {
    pages: [{ items: [text("a", "A", 300), text("much more", "A", 400)] }],
    fonts: [font(300), font(400), font(600)],
  });
  assert.equal(slots.get("regular").weight, 400);
  assert.equal(slots.get("bold").weight, 600);
  assert.equal(slots.size, 2);
});
