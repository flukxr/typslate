/** The page numbers in tables of contents: fields that refer to bookmarks. */

const PAGE_REFERENCE =
  /(PAGEREF (\S+)[^<]*<\/w:instrText><w:fldChar w:fldCharType="separate"\/>)(?:<w:t(?:\s[^>]*)?>[^<]*<\/w:t>)?(?=<w:fldChar w:fldCharType="end"\/>)/g;

export const hasPageReferences = (xml: string) => xml.includes("PAGEREF ");

/** The document with the page of each bookmark, where `pageOf` knows it. */
export function fillPages(
  xml: string,
  pageOf: (bookmark: string) => number | undefined,
): string {
  return xml.replace(
    PAGE_REFERENCE,
    (whole, start: string, bookmark: string) => {
      const page = pageOf(bookmark);
      return page === undefined ? whole : `${start}<w:t>${page}</w:t>`;
    },
  );
}

/**
 * Whether every table of contents has its lines, and each line its page:
 * Word then need not be told to update them, for which it asks the reader.
 */
export function isWhole(xml: string): boolean {
  const tables = xml.split(/<w:instrText[^>]*>\s*TOC\b/).slice(1);
  const references = xml.split("PAGEREF ").slice(1);
  return (
    tables.every((table) => table.includes("PAGEREF ")) &&
    references.every((reference) =>
      /^[^<]*<\/w:instrText><w:fldChar w:fldCharType="separate"\/><w:t[\s>]/.test(
        reference,
      ),
    )
  );
}
