// Property tests for the reference trust list v2 check, which reads untrusted
// input. Convention: https://github.com/haxtheweb/issues/issues/3272
// A hunt found that a signature with nonzero unused bits still verified; the
// vector malformed-signature-not-canonical pins it.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { canonicalize } from "../../scripts/canonical.mjs";
import { verify } from "../../scripts/verify-trust-list.mjs";
import { fuzzConfig } from "../_helpers/fuzz-config.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (name) =>
  JSON.parse(fs.readFileSync(path.join(here, "vectors", name), "utf8"));
const good = read("01-valid-first-list.json");
const options = { root: good.root, state: good.state, now: good.now };
const params = fuzzConfig({ defaultSeed: 3449, defaultRuns: 200 });

test("the base vector verifies", () => {
  assert.equal(verify(good.list, options).ok, true);
});

// every [path, value] leaf of a JSON value
function leaves(value, at = []) {
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, item]) =>
      leaves(item, [...at, key]),
    );
  }
  return [[at, value]];
}
const goodLeaves = leaves(good.list);

test("changing any value in a signed list is refused", () => {
  fc.assert(
    fc.property(
      fc.nat({ max: goodLeaves.length - 1 }),
      fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
      (index, replacement) => {
        const [at, before] = goodLeaves[index];
        fc.pre(replacement !== before);
        const list = structuredClone(good.list);
        let target = list;
        for (const key of at.slice(0, -1)) target = target[key];
        target[at[at.length - 1]] = replacement;
        assert.equal(verify(list, options).ok, false);
      },
    ),
    params,
  );
});

test("changing one character of a signed list never changes what is accepted", () => {
  const text = JSON.stringify(good.list);
  const original = canonicalize(good.list);
  fc.assert(
    fc.property(
      fc.nat({ max: text.length - 1 }),
      fc.string({ minLength: 1, maxLength: 1 }),
      (index, char) => {
        let list;
        try {
          list = JSON.parse(
            text.slice(0, index) + char + text.slice(index + 1),
          );
        } catch {
          return;
        }
        const result = verify(list, options);
        if (result.ok) assert.equal(canonicalize(list), original);
      },
    ),
    params,
  );
});

test("any JSON value is answered without throwing, and never accepted", () => {
  fc.assert(
    fc.property(fc.jsonValue(), (value) => {
      const result = verify(value, options);
      assert.equal(result.ok, false);
    }),
    params,
  );
});

test("a version lower than the one held is always refused", () => {
  const accepted = verify(good.list, options);
  fc.assert(
    fc.property(
      fc.constantFrom("timestamp", "root", "certify", "revoke"),
      fc.integer({ min: 2, max: Number.MAX_SAFE_INTEGER }),
      (role, held) => {
        const state = structuredClone(accepted.state);
        if (role === "timestamp") state.version = held;
        else state[role].version = held;
        const result = verify(good.list, { ...options, state });
        assert.equal(result.ok, false);
        assert.equal(result.error, "rollback");
        assert.equal(result.role, role);
      },
    ),
    params,
  );
});
