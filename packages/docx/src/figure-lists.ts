import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const DOCUMENT = "word/document.xml";

/**
 * The document with each style a list of figures takes named in a switch of
 * its own, without its level, which is 1 then.
 *
 * The docx library writes `\t "First,1,Second,1"`, which Word splits at the
 * list separator of Windows: where that is a semicolon, as in Russian and
 * German settings, the list came out empty once Word updated it.
 */
export function nameStylesApart(docx: Uint8Array): Uint8Array {
  const files = unzipSync(docx);
  const xml = strFromU8(files[DOCUMENT]!);
  files[DOCUMENT] = strToU8(
    xml.replace(
      /(<w:instrText\b[^>]*>TOC\b[^<]*?) \\t &quot;([^<]*?)&quot;/g,
      (_, before: string, styles: string) =>
        before +
        [...styles.matchAll(/(.+?),1(?:,|$)/g)]
          .map(([, name]) => ` \\t &quot;${name}&quot;`)
          .join(""),
    ),
  );
  return zipSync(files);
}
