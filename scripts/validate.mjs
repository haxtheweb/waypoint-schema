// Checks everything in this repository against the Waypoint schemas:
//
// - every example under examples/ must be valid (a file's name before the
//   first dot picks its schema; examples/definitions/ use waypoint and
//   examples/suppliers/ use waypoint-supplier);
// - a supplier file must also keep the rules a schema can't say: unique ids,
//   every listed URL on one origin, one sign-in for all its Waypoints, and
//   each key in identity.keys spelled one way only, as in trust list v2;
// - every trust list must also carry a good signature, and any entry whose
//   definition is in examples/definitions/ must match its hash (a version 2
//   list is checked against the test-only example root in
//   tests/trust-vectors/keys.json);
// - every file under tests/invalid/ must be rejected.
//
// Exits non-zero on any problem. `npm test` runs this.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { definitionHash, verifyTrustList } from "./canonical.mjs";
import { isKey, verify as verifyTrustList2 } from "./verify-trust-list.mjs";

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
const suppliersByMachineName = new Map();
for (const { file } of list("examples/suppliers")) {
  const supplier = read(file);
  suppliersByMachineName.set(supplier.identity?.machineName, supplier);
}

// The URLs a definition says to call, which must all share one origin.
const calledUrls = (definition) =>
  ["connect", "status", "endpoints"].flatMap((key) =>
    Object.values(definition[key] ?? {}).filter(
      (value) => typeof value === "string",
    ),
  );
const originOf = (url) => {
  try {
    return new URL(url.replace(/[{}]/g, "")).origin;
  } catch {
    return null;
  }
};

// Supplier rules a JSON schema can't express.
function supplierProblems(supplier) {
  const problems = [];
  // a key has one spelling: unused trailing bits are zero
  for (const key of supplier.identity.keys || []) {
    if (!isKey(key)) {
      problems.push(`/identity/keys ${key}: not one Ed25519 key's spelling`);
    }
  }
  const ids = new Set();
  const origins = new Set();
  const signIns = new Set();
  for (const { id, definition } of supplier.waypoints) {
    if (ids.has(id)) problems.push(`/waypoints ${id} is listed twice`);
    ids.add(id);
    for (const url of calledUrls(definition)) origins.add(originOf(url));
    if (
      definition.capabilities?.authenticate?.methods?.includes("oauth2-pkce")
    ) {
      signIns.add(
        `${definition.connect?.authorize} ${definition.connect?.token}`,
      );
    }
  }
  if (origins.size > 1) {
    problems.push(
      `/waypoints call more than one origin: ${[...origins].join(", ")}`,
    );
  }
  if (signIns.size > 1) {
    problems.push(
      "/waypoints sign in at more than one place; a supplier is one sign-in",
    );
  }
  return problems;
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
  if (schemaName === "waypoint-supplier" && problems.length === 0) {
    problems.push(...supplierProblems(value));
  }
  if (schemaName === "trust-list-2" && problems.length === 0) {
    const { exampleRoot } = read(
      path.join(root, "tests/trust-vectors/keys.json"),
    );
    const result = verifyTrustList2(value, {
      root: exampleRoot,
      now: value.issued,
    });
    if (!result.ok) {
      problems.push(
        `refused: ${result.error}${result.role ? ` (${result.role})` : ""}`,
      );
      return problems;
    }
    for (const entry of value.certify.entries) {
      const known =
        entry.type === "waypoint"
          ? definitionsByMachineName.get(entry.machineName)
          : entry.type === "waypoint-supplier"
            ? suppliersByMachineName.get(entry.machineName)
            : null;
      if (known && entry.sha256 && definitionHash(known) !== entry.sha256) {
        problems.push(
          `${entry.machineName}: sha256 does not match the definition`,
        );
      }
    }
  }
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
      if (entry.supplier) {
        const supplier = suppliersByMachineName.get(entry.supplier);
        if (
          supplier &&
          entry.sha256 &&
          definitionHash(supplier) !== entry.sha256
        ) {
          problems.push(
            `${entry.supplier}: sha256 does not match the supplier file`,
          );
        }
        continue;
      }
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
    : dir === "examples/suppliers"
      ? "waypoint-supplier"
      : dir === "examples/trust-lists"
        ? "trust-list"
        : name.split(".")[0];

let failed = 0;
let passed = 0;
for (const dir of [
  "examples/definitions",
  "examples/suppliers",
  "examples/responses",
  "examples/trust-lists",
]) {
  for (const { name, file } of list(dir)) {
    const value = read(file);
    const schemaName = schemaFor(dir, name);
    const problems = check(
      name,
      value,
      schemaName === "trust-list" && value.trustList === 2
        ? "trust-list-2"
        : schemaName,
    );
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
