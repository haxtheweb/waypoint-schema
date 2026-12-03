// Checks everything in this repository against the Waypoint schemas:
//
// - every example under examples/ must be valid (a file's name before the
//   first dot picks its schema; examples/definitions/ use waypoint);
// - every trust list must also carry a good signature, and any entry whose
//   definition is in examples/definitions/ must match its hash;
// - every file under tests/invalid/ must be rejected.
//
// Exits non-zero on any problem. `npm test` runs this.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { definitionHash, verifyTrustList } from "./canonical.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const list = (dir) =>
  fs
    .readdirSync(path.join(root, dir))
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => ({ name, file: path.join(root, dir, name) }));

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  strictTypes: false,
  strictRequired: false,
});
addFormats(ajv);
const schemas = {};
for (const { name, file } of list("schemas")) {
  const schema = read(file);
  ajv.addSchema(schema, name);
  schemas[name.replace(/\.schema\.json$/, "")] = schema.$id;
}

const definitionsByMachineName = new Map();
for (const { file } of list("examples/definitions")) {
  const definition = read(file);
  definitionsByMachineName.set(definition.identity?.machineName, definition);
}

// Returns the problems with one file, as plain strings.
function check(name, value, schemaName) {
  const id = schemas[schemaName];
  if (!id) {
    return [`no schema named ${schemaName}`];
  }
  const validate = ajv.getSchema(id);
  const problems = validate(value)
    ? []
    : validate.errors.map(
        (error) => `${error.instancePath || "/"} ${error.message}`,
      );
  if (schemaName === "trust-list" && problems.length === 0) {
    let good = false;
    try {
      good = verifyTrustList(value);
    } catch (error) {
      problems.push(`signature could not be checked: ${error.message}`);
    }
    if (!good && problems.length === 0) {
      problems.push("signature does not match");
    }
    for (const entry of value.entries) {
      const definition = definitionsByMachineName.get(entry.machineName);
      if (definition && definitionHash(definition) !== entry.sha256) {
        problems.push(
          `${entry.machineName}: sha256 does not match the definition`,
        );
      }
    }
  }
  return problems;
}

const schemaFor = (dir, name) =>
  dir === "examples/definitions"
    ? "waypoint"
    : dir === "examples/trust-lists"
      ? "trust-list"
      : name.split(".")[0];

let failed = 0;
let passed = 0;
for (const dir of [
  "examples/definitions",
  "examples/responses",
  "examples/trust-lists",
]) {
  for (const { name, file } of list(dir)) {
    const problems = check(name, read(file), schemaFor(dir, name));
    if (problems.length) {
      failed += 1;
      console.error(`FAIL ${dir}/${name} should be valid:`);
      for (const problem of problems) console.error(`  ${problem}`);
    } else {
      passed += 1;
      console.log(`ok   ${dir}/${name}`);
    }
  }
}
for (const { name, file } of list("tests/invalid")) {
  const problems = check(name, read(file), name.split(".")[0]);
  if (problems.length === 0) {
    failed += 1;
    console.error(`FAIL tests/invalid/${name} should be rejected`);
  } else {
    passed += 1;
    console.log(`ok   tests/invalid/${name} rejected (${problems[0]})`);
  }
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
