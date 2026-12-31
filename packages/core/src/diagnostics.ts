/**
 * What a conversion could not carry over, so that no content is lost
 * silently: the reader and the writers note each element they dropped or
 * carried over without part of its look.
 *
 * Entries are grouped by severity, code and element, with a count and a few
 * samples of the text, so a document with three hundred quotes gives one
 * entry.
 */

/**
 * `lost`: content is missing from the output. `approximated`: the content
 * is there, but not as Typst printed it, such as text without its frame.
 * `note`: nothing went missing, but a style profile changed or found
 * something the author should look at, such as new numbers of figures.
 */
export type DiagnosticSeverity = "lost" | "approximated" | "note";

const SEVERITIES: readonly DiagnosticSeverity[] = [
  "lost",
  "approximated",
  "note",
];

export interface Diagnostic {
  readonly severity: DiagnosticSeverity;
  /**
   * What kind of loss it is, for programs: `unsupported-element`,
   * `decoration`, `frame`, `position`, `shape`, `image`, `math-style`,
   * `figure-label`, `caption-number`, `reference-text`, `citation-note`, `nested-footnote`,
   * `heading-text`, `page-furniture`, `page-numbers`, `body-not-read`,
   * `read-from-layout`.
   */
  readonly code: string;
  /** The Typst element, such as `place` or `highlight`, where there is one. */
  readonly element?: string;
  /** What was lost, in words. */
  readonly message: string;
  /** How many times it happened. */
  readonly count: number;
  /** Text of the first few places it happened, shortened. */
  readonly samples: readonly string[];
}

export interface DiagnosticDetails {
  readonly element?: string;
  /** Text of the place it happened. */
  readonly sample?: string;
}

const MAX_SAMPLES = 3;
const MAX_SAMPLE_LENGTH = 80;

/** Whether a strict conversion fails on it: something was not carried over. */
export const isLoss = (entry: Diagnostic) => entry.severity !== "note";

/** Collects the diagnostics of one conversion. */
export class Journal {
  readonly #entries = new Map<
    string,
    Omit<Diagnostic, "count" | "samples"> & {
      count: number;
      samples: string[];
    }
  >();

  /** Content missing from the output. */
  lost(code: string, message: string, details: DiagnosticDetails = {}) {
    this.#add("lost", code, message, details);
  }

  /** Content carried over without part of its look. */
  approximated(code: string, message: string, details: DiagnosticDetails = {}) {
    this.#add("approximated", code, message, details);
  }

  /** Something for the author to look at; a strict conversion passes it. */
  note(code: string, message: string, details: DiagnosticDetails = {}) {
    this.#add("note", code, message, details);
  }

  /** The diagnostics so far, lost content first and notes last. */
  get diagnostics(): Diagnostic[] {
    return [...this.#entries.values()]
      .map((entry) => ({ ...entry, samples: [...entry.samples] }))
      .sort(
        (a, b) =>
          SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity),
      );
  }

  #add(
    severity: DiagnosticSeverity,
    code: string,
    message: string,
    { element, sample }: DiagnosticDetails,
  ) {
    const key = [severity, code, element ?? ""].join("\u0000");
    let entry = this.#entries.get(key);
    if (!entry) {
      entry = {
        severity,
        code,
        ...(element !== undefined ? { element } : {}),
        message,
        count: 0,
        samples: [],
      };
      this.#entries.set(key, entry);
    }
    entry.count += 1;
    const text = clip(sample ?? "");
    if (
      text &&
      entry.samples.length < MAX_SAMPLES &&
      !entry.samples.includes(text)
    )
      entry.samples.push(text);
  }
}

function clip(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > MAX_SAMPLE_LENGTH
    ? `${flat.slice(0, MAX_SAMPLE_LENGTH - 1)}…`
    : flat;
}

/**
 * Thrown by a strict conversion when something could not be carried over.
 * It holds the diagnostics and, where the writer ran, the output it made.
 */
export class UnsupportedContentError extends Error {
  readonly code = "ERR_UNSUPPORTED_CONTENT";

  constructor(
    readonly diagnostics: readonly Diagnostic[],
    readonly output?: Uint8Array,
  ) {
    const lost = diagnostics.filter((entry) => entry.severity === "lost");
    super(
      `${diagnostics.length} kind(s) of content could not be carried over` +
        (lost.length > 0 ? `, ${lost.length} of them lost` : ""),
    );
    this.name = "UnsupportedContentError";
  }
}
