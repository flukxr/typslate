import assert from "node:assert/strict";
import test from "node:test";
import { normalizeInlines } from "../packages/core/dist/reader/inlines/normalize.js";

const text = (value) => ({ type: "text", text: value });
const styled = (style, value) => ({
  type: "styled",
  style,
  content: [text(value)],
});

test("runs joined for looking the same keep the space before the next run", () => {
  const cell = { size: 12 };
  const name = { size: 12, italic: true };
  assert.deepEqual(
    normalizeInlines([
      styled(cell, "Источник один"),
      text(" "),
      styled(cell, "–"),
      styled(cell, " документ "),
      styled(name, "Typst"),
    ]),
    [styled(cell, "Источник один – документ "), styled(name, "Typst")],
  );
});
