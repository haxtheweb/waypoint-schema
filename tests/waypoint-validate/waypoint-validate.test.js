// Tests for the waypoint-validate bin (scripts/waypoint-validate.mjs). Every
// example definition and supplier file passes, and every definition and
// supplier file in tests/invalid/ fails, through the bin as a person runs it.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkWaypointFile } from "../../scripts/validate.mjs";
import { run, toError } from "../../scripts/waypoint-validate.mjs";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const bin = path.join(root, "scripts/waypoint-validate.mjs");
const files = (dir, keep = () => true) =>
  fs
    .readdirSync(path.join(root, dir))
    .filter((name) => name.endsWith(".json") && keep(name))
    .sort()
    .map((name) => path.join(root, dir, name));
const examples = [
  ...files("examples/definitions"),
  ...files("examples/suppliers"),
];
const invalid = files("tests/invalid", (name) =>
  /^waypoint(-supplier)?\./.test(name),
);
const cli = (...args) =>
  spawnSync(process.execPath, [bin, ...args], { encoding: "utf8" });
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

test("package.json exposes the bin, and ships what it imports", () => {
  const pkg = read(path.join(root, "package.json"));
  assert.equal(pkg.bin["waypoint-validate"], "scripts/waypoint-validate.mjs");
  for (const file of [
    "scripts/waypoint-validate.mjs",
    "scripts/validate.mjs",
    "scripts/verify-trust-list.mjs",
    "scripts/canonical.mjs",
    "schemas/",
  ]) {
    assert.ok(pkg.files.includes(file), file);
  }
  assert.ok(pkg.dependencies.ajv && pkg.dependencies["ajv-formats"]);
  assert.match(fs.readFileSync(bin, "utf8"), /^#!\/usr\/bin\/env node\n/);
});

test("every example definition and supplier file passes", () => {
  const result = cli("--json", ...examples);
  assert.equal(result.status, 0, result.stdout);
  const reports = JSON.parse(result.stdout);
  assert.equal(reports.length, examples.length);
  for (const report of reports) {
    assert.deepEqual(report.errors, [], report.file);
    assert.deepEqual(report.warnings, []);
    assert.ok(["definition", "supplier"].includes(report.kind), report.file);
  }
});

test("examples/suppliers are read as supplier files, definitions as definitions", () => {
  for (const file of files("examples/suppliers")) {
    assert.equal(checkWaypointFile(read(file)).kind, "supplier");
  }
  for (const file of files("examples/definitions")) {
    assert.equal(checkWaypointFile(read(file)).kind, "definition");
  }
});

for (const file of invalid) {
  test(`${path.basename(file)} fails`, () => {
    const result = cli(file);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stdout, /^FAIL /);
    assert.match(result.stdout, /\n {2}error {3}\//);
  });
}

test("the supplier rules a schema can't express are checked", () => {
  const twoOrigins = path.join(
    root,
    "tests/invalid/waypoint-supplier.two-origins.json",
  );
  const [report] = JSON.parse(cli("--json", twoOrigins).stdout);
  assert.equal(report.kind, "supplier");
  assert.equal(report.errors[0].path, "/waypoints");
  assert.match(report.errors[0].message, /more than one origin/);
});

test("one failing file fails the run, and each file gets its own report", () => {
  const result = cli("--json", examples[0], invalid[0]);
  assert.equal(result.status, 1);
  const reports = JSON.parse(result.stdout);
  assert.deepEqual(
    reports.map((report) => report.errors.length > 0),
    [false, true],
  );
});

test("a file that is missing, not JSON or not a Waypoint fails without throwing", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "waypoint-validate-"));
  try {
    const notJson = path.join(dir, "not.json");
    const other = path.join(dir, "other.json");
    fs.writeFileSync(notJson, "{ nope");
    fs.writeFileSync(other, JSON.stringify({ kitSupplier: 1 }));
    const result = cli(
      "--json",
      path.join(dir, "missing.json"),
      notJson,
      other,
      dir,
    );
    assert.equal(result.status, 1);
    const messages = JSON.parse(result.stdout).map((r) => r.errors[0].message);
    assert.match(messages[0], /not found/);
    assert.match(messages[1], /^not JSON/);
    assert.match(messages[2], /neither a Waypoint definition/);
    assert.match(messages[3], /not found/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("usage errors exit 2, and --help exits 0", () => {
  assert.equal(cli().status, 2);
  assert.equal(cli("--json").status, 2);
  const unknown = cli("--fetch", examples[0]);
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /unknown option: --fetch/);
  const help = cli("--help");
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^usage: waypoint-validate/);
});

test("plain output names each file and its errors", () => {
  const lines = [];
  const code = run([invalid[0]], (line) => lines.push(line));
  assert.equal(code, 1);
  assert.match(lines[0], /^FAIL .* \((definition|supplier)\)$/);
  assert.match(lines[1], /^ {2}error {3}\/\S*: /);
});

test("a problem string splits into its pointer and message", () => {
  assert.deepEqual(toError("/waypoints a is listed twice"), {
    path: "/waypoints",
    message: "a is listed twice",
  });
  assert.deepEqual(toError("no pointer here"), {
    path: "/",
    message: "no pointer here",
  });
});

test("the bin runs from an installed copy's bin link", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "waypoint-validate-"));
  try {
    const link = path.join(dir, "waypoint-validate");
    fs.symlinkSync(bin, link);
    const out = execFileSync(process.execPath, [link, examples[0]], {
      encoding: "utf8",
    });
    assert.match(out, /^PASS /);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
