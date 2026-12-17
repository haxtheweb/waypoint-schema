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
//
// The same checks for one file are exported for the waypoint-validate bin
// (scripts/waypoint-validate.mjs): checkWaypointFile and supplierProblems.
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

// The example definitions and supplier files by machineName, for checking
// the hashes the example trust lists pin. Read only when a trust list is
// checked, so the bin never reads examples/.
let examples = null;
function examplesByMachineName() {
  if (examples) return examples;
  examples = { definitions: new Map(), suppliers: new Map() };
  for (const { file } of list("examples/definitions")) {
    const definition = read(file);
    examples.definitions.set(definition.identity?.machineName, definition);
  }
  for (const { file } of list("examples/suppliers")) {
    const supplier = read(file);
    examples.suppliers.set(supplier.identity?.machineName, supplier);
  }
  return examples;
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

// Supplier rules a JSON schema can't express. Each problem is a string that
// starts with the JSON pointer it is about.
export function supplierProblems(supplier) {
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

// Checks one Waypoint definition or supplier file: its schema, picked by
// its version field (waypointSupplier or waypoint), and for a supplier file
// the rules a schema can't express. Reads nothing but the schemas and fetches nothing.
// Returns { kind: "supplier" | "definition" | null, problems: string[] }.
export function checkWaypointFile(value) {
  const isObject =
    value !== null && typeof value === "object" && !Array.isArray(value);
  const kind = !isObject
    ? null
    : Object.hasOwn(value, "waypointSupplier")
      ? "supplier"
      : Object.hasOwn(value, "waypoint")
        ? "definition"
        : null;
  if (!kind) {
    return {
      kind,
      problems: [
        "/ is neither a Waypoint definition (waypoint) nor a supplier file (waypointSupplier)",
      ],
    };
  }
  return {
    kind,
    problems: check(
      value,
      kind === "supplier" ? "waypoint-supplier" : "waypoint",
    ),
  };
}

// Returns the problems with one file, as plain strings.
function check(value, schemaName) {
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
    const { definitions, suppliers } = examplesByMachineName();
    for (const entry of value.certify.entries) {
      const known =
        entry.type === "waypoint"
          ? definitions.get(entry.machineName)
          : entry.type === "waypoint-supplier"
            ? suppliers.get(entry.machineName)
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
    const { definitions, suppliers } = examplesByMachineName();
    for (const entry of value.entries) {
      if (entry.supplier) {
        const supplier = suppliers.get(entry.supplier);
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
      const definition = definitions.get(entry.machineName);
      if (definition && definitionHash(definition) !== entry.sha256) {
        problems.push(
          `${entry.machineName}: sha256 does not match the definition`,
        );
      }
    }
  }
  return problems;
}

// The whole repository, when run as `node scripts/validate.mjs`.
function main() {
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
    const problems = check(read(file), name.split(".")[0]);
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
}

const ranDirectly = (() => {
  try {
    return (
      fs.realpathSync(process.argv[1] ?? "") ===
      fs.realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
})();
if (ranDirectly) main();
