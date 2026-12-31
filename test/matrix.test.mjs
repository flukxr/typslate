import assert from "node:assert/strict";
import test from "node:test";
import { adapterOptions as options } from "./layout-adapter.mjs";
import { CONSTRUCTS } from "./matrix-constructs.mjs";
import { CHECKS, convertConstruct, failing } from "./matrix-helpers.mjs";

/**
 * Noted only where a body is read from the layout, which some modes do:
 * what that reading loses comes on top, so it is not checked further.
 */
const FROM_LAYOUT = "read-from-layout";

test("the matrix declares each construct once, with what it needs", () => {
  const ids = CONSTRUCTS.map((construct) => construct.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const construct of CONSTRUCTS) {
    const names = [
      ...Object.keys(construct.expect ?? {}),
      ...Object.keys(construct.lost ?? {}),
    ];
    for (const name of names)
      assert.ok(CHECKS[name], `${construct.id}: ${name}`);
    if (construct.status === "ok") {
      assert.ok(construct.expect, construct.id);
      assert.equal(construct.lost, undefined, construct.id);
    } else {
      assert.equal(construct.status, "unsupported", construct.id);
      assert.ok(
        construct.reason ?? construct.silent,
        `${construct.id}: no reason`,
      );
      // An unsupported construct is noted, or its silence is explained
      assert.ok(
        (construct.diagnostics?.length ?? 0) > 0 || construct.silent,
        `${construct.id}: neither diagnostics nor silent`,
      );
    }
  }
});

for (const construct of CONSTRUCTS) {
  test(`matrix: ${construct.id}`, async (t) => {
    const doc = await convertConstruct(t, construct.typst, options);
    assert.deepEqual(failing(doc, construct.expect), [], "kept");

    const noted = doc.diagnostics.map(
      (entry) => `${entry.code}${entry.element ? `:${entry.element}` : ""}`,
    );
    if (construct.status === "ok") {
      assert.deepEqual(noted, [], "an ok construct notes nothing");
      return;
    }
    // Each loss must still happen: once it is fixed, move the construct to ok
    for (const [name, values] of Object.entries(construct.lost ?? {}))
      for (const value of values)
        assert.ok(
          !CHECKS[name](doc, value),
          `${name} ${JSON.stringify(value)} is no longer lost: move ${construct.id} to ok`,
        );
    if (construct.silent) {
      assert.deepEqual(
        noted,
        [],
        "a silent loss is noted now: list its diagnostics instead",
      );
      return;
    }
    for (const code of construct.diagnostics)
      assert.ok(noted.includes(code), `${code} not noted; noted: ${noted}`);
    if (noted.includes(FROM_LAYOUT)) return;
    const unexpected = noted.filter(
      (code) => !construct.diagnostics.includes(code),
    );
    assert.deepEqual(unexpected, [], "noted beyond the diagnostics listed");
  });
}
