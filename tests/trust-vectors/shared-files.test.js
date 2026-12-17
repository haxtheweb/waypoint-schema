// kit-schema and waypoint-schema each carry a copy of the trust list v2
// files. tests/trust-shared.sha256 is the same in both repos and lists each
// shared file with its SHA-256; this fails when a copy here has drifted.
// After changing a shared file: `npm run trust-shared`, then copy the files
// and the manifest to the other repo.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  manifestProblems,
  readManifest,
  sharedFiles,
} from "../../scripts/trust-shared.mjs";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

test("every shared file matches tests/trust-shared.sha256", () => {
  assert.deepEqual(manifestProblems(root), []);
});

test("the shared set holds the schema, the check and the vectors", () => {
  const files = sharedFiles(root);
  for (const file of [
    "schemas/trust-list-2.schema.json",
    "scripts/verify-trust-list.mjs",
    "tests/trust-vectors/vectors.test.js",
    "examples/trust-lists/example-org.v2.json",
  ]) {
    assert.ok(files.includes(file), file);
  }
});

test("a manifest line that leaves the repository is refused", () => {
  const sha = "0".repeat(64);
  assert.equal(readManifest(`${sha}  ../outside.json\n`), null);
  assert.equal(readManifest(`${sha}  /etc/passwd\n`), null);
  assert.equal(readManifest(`${sha} one-space.json\n`), null);
  assert.ok(readManifest(`${sha}  tests/x.json\n`));
});
