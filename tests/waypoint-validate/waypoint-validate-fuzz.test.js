// Property tests for the checks behind the waypoint-validate bin, which read
// untrusted files. Convention: https://github.com/haxtheweb/issues/issues/3272
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { checkWaypointFile } from "../../scripts/validate.mjs";
import { toError } from "../../scripts/waypoint-validate.mjs";
import { fuzzConfig } from "../_helpers/fuzz-config.mjs";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const read = (file) =>
  JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const supplier = read("examples/suppliers/sample-campus.json");
const definition = read("examples/definitions/sample-campus.json");
const params = fuzzConfig({ defaultSeed: 3422, defaultRuns: 200 });

const answers = (value) => {
  const result = checkWaypointFile(value);
  assert.ok(Array.isArray(result.problems));
  for (const problem of result.problems) {
    assert.equal(typeof problem, "string");
    const error = toError(problem);
    assert.ok(error.path.startsWith("/"));
    assert.ok(error.message.length > 0);
  }
  return result;
};

test("any JSON value is answered without throwing", () => {
  fc.assert(
    fc.property(fc.jsonValue(), (value) => {
      answers(value);
    }),
    params,
  );
});

test("any JSON under a version field is answered without throwing", () => {
  fc.assert(
    fc.property(
      fc.constantFrom("waypoint", "waypointSupplier"),
      fc.dictionary(fc.string(), fc.jsonValue()),
      (field, rest) => {
        answers({ ...rest, [field]: 1 });
      },
    ),
    params,
  );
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

test("changing one value of a good file is answered without throwing", () => {
  for (const good of [supplier, definition]) {
    const all = leaves(good);
    fc.assert(
      fc.property(
        fc.nat({ max: all.length - 1 }),
        fc.jsonValue(),
        (index, replacement) => {
          const [at] = all[index];
          const value = structuredClone(good);
          let target = value;
          for (const key of at.slice(0, -1)) target = target[key];
          target[at[at.length - 1]] = replacement;
          answers(value);
        },
      ),
      params,
    );
  }
});

test("a supplier file that points one Waypoint at another origin always fails", () => {
  fc.assert(
    fc.property(
      fc.nat({ max: supplier.waypoints.length - 1 }),
      fc.domain(),
      (index, host) => {
        const value = structuredClone(supplier);
        const target = value.waypoints[index].definition;
        fc.pre(target.status && new URL(target.status.health).host !== host);
        target.status.health = `https://${host}/healthz`;
        const { kind, problems } = checkWaypointFile(value);
        assert.equal(kind, "supplier");
        assert.ok(problems.length > 0);
      },
    ),
    params,
  );
});
