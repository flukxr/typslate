#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  applyTransforms,
  convert,
  isLoss,
  Journal,
  readDocument,
  readLayout,
  TypstError,
  type Diagnostic,
} from "@typslate/core";
import { styles } from "@typslate/styles";
import { matchTypst, settlePages } from "@typslate/word-layout";
import { findProfile } from "./profiles.js";
import { installedPrograms } from "./programs.js";
import { builtinWriters, findWriter } from "./writers.js";

const USAGE = `Usage: typslate <input.typ> [options]

Options:
  -o, --output <file>   Output file (default: input name with the format's extension)
  -t, --to <format>     Output format: ${builtinWriters.map((writer) => writer.name).join(", ")}, ir
                        (default: taken from --output, otherwise docx)
  -s, --style <name>    Style to write the document in, by its own rules
                        (default: as Typst laid it out):
${styles.map(({ name, description }) => `${" ".repeat(26)}${name}  ${description}`).join("\n")}
      --root <dir>      Typst project root (default: the input's directory)
      --input <k=v>     sys.inputs value; may be repeated
      --font-path <dir> Additional font directory; may be repeated
      --layout-adapter <file>
                        Layout adapter (typscope) for the Typst release in use
      --no-layout       Read the document without its layout
      --no-word-pages   Keep Typst's page numbers in a DOCX, without working
                        out where Word breaks its pages
      --match-typst     Make a DOCX print in Word as Typst prints it: with
                        Typst's fonts inside it, and its lines and pages
                        broken where Typst breaks them, by changed spaces and
                        margins; needs the layout adapter
      --strict          Fail, writing nothing, when any content could not be
                        carried over
      --json            Print the result and diagnostics as JSON on stdout
  -v, --version         Show the version
  -h, --help            Show this help`;

/** The version of this package. */
async function version(): Promise<string> {
  const manifest = new URL("../package.json", import.meta.url);
  return (JSON.parse(await readFile(manifest, "utf8")) as { version: string })
    .version;
}

async function main(argv: readonly string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      output: { type: "string", short: "o" },
      to: { type: "string", short: "t" },
      style: { type: "string", short: "s" },
      root: { type: "string" },
      input: { type: "string", multiple: true },
      "font-path": { type: "string", multiple: true },
      "layout-adapter": { type: "string" },
      "no-layout": { type: "boolean" },
      "no-word-pages": { type: "boolean" },
      "match-typst": { type: "boolean" },
      strict: { type: "boolean" },
      json: { type: "boolean" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
    },
  });

  if (values.version) {
    console.log(await version());
    return 0;
  }

  if (values.help || positionals.length !== 1) {
    (values.help ? console.log : console.error)(USAGE);
    return values.help ? 0 : 2;
  }

  const input = positionals[0]!;
  const format =
    values.to ??
    (values.output ? path.extname(values.output).slice(1) : "docx");
  if (values["match-typst"]) {
    if (format !== "docx")
      throw new Error("--match-typst is for the format docx only");
    for (const other of ["no-layout", "no-word-pages"] as const)
      if (values[other])
        throw new Error(`--match-typst does not go with --${other}`);
  }
  const inputs = Object.fromEntries(
    (values.input ?? []).map((pair) => {
      const separator = pair.indexOf("=");
      if (separator <= 0)
        throw new Error(`--input expects key=value, got "${pair}"`);
      return [pair.slice(0, separator), pair.slice(separator + 1)];
    }),
  );
  const readOptions = {
    ...installedPrograms(),
    ...(values.root ? { root: values.root } : {}),
    ...(Object.keys(inputs).length > 0 ? { inputs } : {}),
    ...(values["font-path"] ? { fontPaths: values["font-path"] } : {}),
    ...(values["layout-adapter"]
      ? { layoutExecutable: values["layout-adapter"] }
      : {}),
    ...(values["no-layout"] ? { layout: false } : {}),
  };

  const transforms = values.style ? findProfile(values.style).transforms : [];
  const journal = new Journal();
  let bytes: Uint8Array;
  let extension: string;
  if (format === "ir") {
    bytes = new TextEncoder().encode(
      JSON.stringify(
        await applyTransforms(
          await readDocument(input, { ...readOptions, journal }),
          transforms,
          { journal },
        ),
        null,
        2,
      ) + "\n",
    );
    extension = "ir.json";
  } else {
    const writer = findWriter(format);
    bytes = await convert(input, {
      ...readOptions,
      writer,
      transforms,
      journal,
    });
    if (values["match-typst"])
      bytes = matchTypst(bytes, await readLayout(input, readOptions), {
        journal,
        restyled: values.style !== undefined,
      });
    else if (writer.name === "docx" && !values["no-word-pages"])
      bytes = settlePages(bytes, { journal });
    extension = writer.extension;
  }

  const diagnostics = journal.diagnostics;
  const failed = values.strict === true && diagnostics.some(isLoss);
  const output =
    values.output ??
    path.join(path.dirname(input), `${path.parse(input).name}.${extension}`);
  if (!failed) await writeFile(output, bytes);

  if (values.json) {
    console.log(
      JSON.stringify(
        {
          input,
          ...(failed
            ? {
                error: {
                  code: "ERR_UNSUPPORTED_CONTENT",
                  message: "content could not be carried over",
                },
              }
            : { output }),
          diagnostics,
        },
        null,
        2,
      ),
    );
  } else {
    if (!failed) console.log(`${input} → ${output}`);
    if (diagnostics.length > 0) console.error(report(diagnostics, failed));
  }
  return failed ? 1 : 0;
}

const SEVERITY = { lost: "lost  ", approximated: "approx", note: "note  " };

/** The diagnostics as lines for a person to read. */
function report(diagnostics: readonly Diagnostic[], failed: boolean): string {
  const line = (entry: Diagnostic) => {
    const severity = SEVERITY[entry.severity];
    const times = entry.count > 1 ? ` (${entry.count} times)` : "";
    const sample = entry.samples[0]
      ? `\n          e.g. "${entry.samples[0]}"`
      : "";
    return `  ${severity}  ${entry.message}${times}${sample}`;
  };
  const losses = diagnostics.filter(isLoss);
  const notes = diagnostics.filter((entry) => !isLoss(entry));
  return [
    ...(losses.length > 0
      ? [
          failed
            ? "Not written: some content could not be carried over (--strict):"
            : "Some content could not be carried over:",
          ...losses.map(line),
          ...(failed ? [] : ["Run with --strict to fail instead."]),
        ]
      : []),
    ...(notes.length > 0 ? ["To check in the document:"] : []),
    ...notes.map(line),
  ].join("\n");
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    if (error instanceof TypstError) {
      // The message holds only the first line; Typst's full diagnostic with
      // file, line and source excerpt is in the raw stderr.
      const raw = (error as { process?: { stderr?: Uint8Array } }).process
        ?.stderr;
      const stderr = raw ? new TextDecoder().decode(raw).trimEnd() : "";
      console.error(stderr || error.message);
    } else {
      console.error(error instanceof Error ? error.message : error);
    }
    process.exitCode = 1;
  },
);
