// Runs every shared trust list v2 vector through the reference check
// (scripts/verify-trust-list.mjs) and checks the answers it expects. Every
// list a vector accepts must also be valid against the schema.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { lookup, verify } from "../../scripts/verify-trust-list.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

// the same options as scripts/validate.mjs
const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  strictTypes: false,
  strictRequired: false,
});
addFormats(ajv);
const validate = ajv.compile(
  read(path.join(root, "schemas/trust-list-2.schema.json")),
);

const dir = path.join(here, "vectors");
const files = fs.readdirSync(dir).filter((name) => name.endsWith(".json"));

test("there are vectors", () => {
  assert.ok(files.length > 0);
});

test("the vector keys are marked test-only", () => {
  assert.equal(read(path.join(here, "keys.json")).testOnly, true);
});

for (const name of files.sort()) {
  test(name, () => {
    const vector = read(path.join(dir, name));
    const { expect } = vector;
    const result = verify(vector.list, {
      root: vector.root,
      state: vector.state,
      now: vector.now,
    });
    assert.equal(result.ok, expect.ok, JSON.stringify(result));
    assert.equal(result.error, expect.error);
    assert.equal(result.role, expect.role);
    if (!expect.ok) return;
    assert.ok(
      validate(vector.list),
      `schema: ${JSON.stringify(validate.errors)}`,
    );
    assert.equal(result.tookOver, expect.tookOver);
    assert.deepEqual(result.root, expect.root);
    assert.deepEqual(result.state, expect.state);
    for (const query of expect.queries || []) {
      assert.equal(
        lookup(result, query.ask),
        query.answer,
        JSON.stringify(query.ask),
      );
    }
  });
}
