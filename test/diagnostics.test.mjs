import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  convert as convertWith,
  Journal,
  UnsupportedContentError,
} from "@typslate/core";
import { docxWriter } from "@typslate/docx";
import { sampleProject, zipEntry } from "./helpers.mjs";
import { adapterOptions } from "./layout-adapter.mjs";

const convert = (input, options) =>
  convertWith(input, { ...adapterOptions, ...options });
const CLI = fileURLToPath(
  new URL("../packages/cli/dist/cli.js", import.meta.url),
);

/** A document with one thing the IR does not keep, three times over. */
async function highlighted(t) {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "marked.typ");
  await writeFile(
    input,
    "Раз #highlight[первое], два #highlight[второе], три #highlight[третье].\n",
  );
  return { dir, input };
}

test("the journal groups what repeats and keeps a few samples", () => {
  const journal = new Journal();
  for (const sample of ["один", "два", "три", "четыре", "два"])
    journal.approximated("decoration", "highlight is not kept", {
      element: "highlight",
      sample,
    });
  journal.lost("image", "a picture is left out", { sample: "a".repeat(200) });
  const [image, decoration] = journal.diagnostics;
  assert.equal(image.severity, "lost", "lost content comes first");
  assert.equal(image.samples[0].length, 80);
  assert.deepEqual(decoration, {
    severity: "approximated",
    code: "decoration",
    element: "highlight",
    message: "highlight is not kept",
    count: 5,
    samples: ["один", "два", "три"],
  });
});

test("a conversion notes what it could not carry over", async (t) => {
  const { input } = await highlighted(t);
  const journal = new Journal();
  await convert(input, { writer: docxWriter, journal });
  assert.deepEqual(
    journal.diagnostics.map((entry) => [
      entry.code,
      entry.element,
      entry.count,
    ]),
    [["decoration", "highlight", 3]],
  );
});

test("a strict conversion fails, with the diagnostics and the output", async (t) => {
  const { input } = await highlighted(t);
  await assert.rejects(
    convert(input, { writer: docxWriter, strict: true }),
    (error) =>
      error instanceof UnsupportedContentError &&
      error.code === "ERR_UNSUPPORTED_CONTENT" &&
      error.diagnostics.length === 1 &&
      error.output instanceof Uint8Array,
  );
});

test("the CLI tells its version", async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    CLI,
    "--version",
  ]);
  assert.match(stdout, /^\d+\.\d+\.\d+\S*\n$/);
});

test("a strict conversion of what it carries over whole succeeds", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "plain.typ");
  await writeFile(input, "= Глава\n\nТекст с *жирным* словом.\n");
  const output = await convert(input, { writer: docxWriter, strict: true });
  assert.ok(output.length > 0);
});

test("the CLI reports losses, and with --strict writes nothing", async (t) => {
  const { dir, input } = await highlighted(t);
  const run = (...args) =>
    promisify(execFile)(process.execPath, [CLI, input, ...args, "--no-layout"]);

  const output = path.join(dir, "marked.docx");
  const { stderr } = await run("-o", output);
  assert.match(stderr, /highlight is not carried over.*\(3 times\)/);
  await access(output);

  const strict = path.join(dir, "strict.docx");
  await assert.rejects(run("-o", strict, "--strict"), (error) => {
    assert.equal(error.code, 1);
    assert.match(error.stderr, /Not written/);
    return true;
  });
  await assert.rejects(access(strict));

  const json = path.join(dir, "json.docx");
  const { stdout } = await run("-o", json, "--json");
  const result = JSON.parse(stdout);
  assert.equal(result.output, json);
  assert.equal(result.diagnostics[0].element, "highlight");
});

test("text drawn where the probes do not see it is noted", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "drawn.typ");
  await writeFile(
    input,
    [
      '#set math.equation(numbering: "(1)")',
      "#show ref: none",
      "#heading(context [Аннотация])",
      "= Метод",
      "$ x $ <eq:x>",
      "Из @eq:x следует ответ.",
    ].join("\n"),
  );
  const journal = new Journal();
  await convertWith(input, { writer: docxWriter, layout: false, journal });
  assert.deepEqual(
    journal.diagnostics.map(({ code, samples }) => [code, samples]),
    [
      ["heading-text", []],
      ["reference-text", ["eq:x"]],
    ],
  );
});

test("a picture that cannot be read does not tell where it was sought", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "bytes.typ");
  await writeFile(
    input,
    "#image(bytes(\"<svg xmlns='http://www.w3.org/2000/svg' width='9' height='9'/>\"))",
  );
  const journal = new Journal();
  const docx = await convert(input, { writer: docxWriter, journal });
  const xml = zipEntry(docx, "word/document.xml");
  assert.match(xml, /\[image: given as bytes\]/);
  assert.ok(!xml.includes(dir));
  assert.deepEqual(
    journal.diagnostics.map(({ code, samples }) => [code, samples]),
    [["image", ["given as bytes"]]],
  );
});

test("a body laid out in a context block is not lost without a word", async (t) => {
  const { dir } = await sampleProject(t);
  const input = path.join(dir, "body.typ");
  await writeFile(
    input,
    [
      "#show: doc => context doc",
      "= Введение",
      "Текст работы целиком.",
      "- Пункт",
    ].join("\n"),
  );
  const journal = new Journal();
  await convertWith(input, { writer: docxWriter, layout: false, journal });
  assert.deepEqual(
    journal.diagnostics.map(({ code, severity }) => [code, severity]),
    [["body-not-read", "lost"]],
  );

  // A term list is noted itself; a small context block says nothing of it
  await writeFile(
    input,
    [
      "#context [Дата]",
      "/ Алгоритм: последовательность действий, приводящая к решению.",
      "/ Программа: запись алгоритма на языке программирования.",
    ].join("\n"),
  );
  const terms = new Journal();
  await convertWith(input, {
    writer: docxWriter,
    layout: false,
    journal: terms,
  });
  assert.ok(!terms.diagnostics.some(({ code }) => code === "body-not-read"));
});
