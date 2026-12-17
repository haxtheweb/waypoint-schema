#!/usr/bin/env node
// waypoint-validate: check Waypoint definitions (/.well-known/waypoint.json)
// and Waypoint supplier files (/.well-known/waypoint-supplier.json) against
// this spec's schemas, and supplier files against the rules a schema can't
// express (SPEC.md, Waypoint suppliers): unique ids, every URL on one
// origin, one sign-in for all its Waypoints. The checks are the ones
// scripts/validate.mjs runs on this repository's examples.
//
//   waypoint-validate [--json] <file.json> [...]
//
// Files are read as data. Nothing is fetched and nothing in them is run.
// --json prints the same shape as the other HAX validators:
// [{ file, kind, errors: [{ path, message }], warnings: [] }].
// Exits 0 when every file passes, 1 when one fails, 2 on a usage error.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkWaypointFile } from "./validate.mjs";

const USAGE = "usage: waypoint-validate [--json] <file.json> [...]";
// a definition or supplier file is small; this stops a huge file being read
const MAX_BYTES = 1024 * 1024;

// "/waypoints/0/id must match ..." -> { path, message }
export function toError(problem) {
  const match = /^(\/\S*) (.+)$/s.exec(problem);
  return match
    ? { path: match[1], message: match[2] }
    : { path: "/", message: problem };
}

// The report for one file on disk.
export function validateFile(file) {
  const report = { file, kind: null, errors: [], warnings: [] };
  let text;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile()) throw new Error("not a file");
    if (stat.size > MAX_BYTES) {
      report.errors.push({
        path: "/",
        message: `larger than ${MAX_BYTES} bytes; not read`,
      });
      return report;
    }
    text = fs.readFileSync(file, "utf8");
  } catch {
    report.errors.push({ path: "/", message: "file not found or unreadable" });
    return report;
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    report.errors.push({ path: "/", message: `not JSON: ${error.message}` });
    return report;
  }
  const { kind, problems } = checkWaypointFile(value);
  report.kind = kind;
  report.errors.push(...problems.map(toError));
  return report;
}

export function run(args, out = console.log, err = console.error) {
  if (args.includes("--help") || args.includes("-h")) {
    out(USAGE);
    return 0;
  }
  const flags = args.filter((arg) => arg.startsWith("--"));
  const files = args.filter((arg) => !arg.startsWith("--"));
  const unknown = flags.filter((flag) => flag !== "--json");
  if (unknown.length || !files.length) {
    if (unknown.length) err(`unknown option: ${unknown.join(", ")}`);
    err(USAGE);
    return 2;
  }
  const reports = files.map((file) => validateFile(path.resolve(file)));
  if (flags.includes("--json")) {
    out(JSON.stringify(reports, null, 2));
  } else {
    for (const report of reports) {
      const label = report.kind ? ` (${report.kind})` : "";
      out(`${report.errors.length ? "FAIL" : "PASS"} ${report.file}${label}`);
      for (const error of report.errors) {
        out(`  error   ${error.path}: ${error.message}`);
      }
    }
  }
  return reports.some((report) => report.errors.length) ? 1 : 0;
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
if (ranDirectly) {
  const code = run(process.argv.slice(2));
  // exit once the output is handed over, so a long --json report isn't cut
  // off at a pipe's buffer
  process.stdout.write("", () => process.exit(code));
}
