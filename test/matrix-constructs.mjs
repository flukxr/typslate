import { BLOCK_CONSTRUCTS } from "./matrix-blocks.mjs";
import { TEXT_CONSTRUCTS } from "./matrix-text.mjs";

/**
 * The constructs of Typst the matrix converts, each with what its DOCX
 * should hold. Taken from the matrix of typscribe, typslate's predecessor;
 * every expectation was measured against typslate's output.
 *
 * `expect` maps a check of `matrix-helpers.mjs` to the values to run it
 * with. `status: "ok"`: every check passes and the conversion notes nothing.
 * `status: "unsupported"`: `expect` holds what is carried over, `lost` what
 * is measured to be lost, and `diagnostics` the codes the conversion must
 * note, so that nothing is lost silently. Once a loss is fixed its check
 * passes, and the test fails until the construct is moved to `ok`.
 */
export const CONSTRUCTS = [...TEXT_CONSTRUCTS, ...BLOCK_CONSTRUCTS];
