// The files kit-schema and waypoint-schema share for trust list version 2,
// and the manifest that keeps the two copies the same. The manifest,
// tests/trust-shared.sha256, lists each shared file with its SHA-256 and is
// the same file in both repos. A change to a shared file lands in both repos,
// in step, with the same manifest. `npm test` fails when a file here doesn't
// match the manifest, or when a shared file is missing from it.
//
//   node scripts/trust-shared.mjs           check this repo against the manifest
//   node scripts/trust-shared.mjs --write   write the manifest from this repo
//
// The manifest uses the sha256sum format, so `shasum -a 256 -c
// tests/trust-shared.sha256` checks it too.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const MANIFEST = "tests/trust-shared.sha256";

// single files, and folders or name prefixes whose files are all shared
const FILES = [
  "schemas/trust-list-2.schema.json",
  "scripts/verify-trust-list.mjs",
  "scripts/make-trust-vectors.mjs",
  "scripts/sign-trust-list.mjs",
  "scripts/trust-shared.mjs",
  "tests/_helpers/fuzz-config.mjs",
  "examples/trust-lists/example-org.v2.json",
];
const FOLDERS = ["tests/trust-vectors"];
const PREFIXES = [["tests/invalid", "trust-list-2."]];

const toPosix = (file) => file.split(path.sep).join("/");

// Every shared file present in `root`, as sorted relative paths.
export function sharedFiles(root) {
  const found = FILES.filter((file) => fs.existsSync(path.join(root, file)));
  for (const folder of FOLDERS) {
    const dir = path.join(root, folder);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!entry.isFile()) continue;
      const full = path.join(entry.parentPath, entry.name);
      found.push(toPosix(path.relative(root, full)));
    }
  }
  for (const [folder, prefix] of PREFIXES) {
    const dir = path.join(root, folder);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith(prefix)) found.push(`${folder}/${name}`);
    }
  }
  return [...new Set(found)].sort();
}

const hashFile = (file) =>
  crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");

export function makeManifest(root) {
  return sharedFiles(root)
    .map((file) => `${hashFile(path.join(root, file))}  ${file}\n`)
    .join("");
}

// path -> sha256, from the manifest's text. Returns null if a line is not
// "<sha256>  <path>" or a path leaves the repository.
export function readManifest(text) {
  const entries = new Map();
  for (const line of text.split("\n")) {
    if (line === "") continue;
    const match = /^([a-f0-9]{64}) {2}([A-Za-z0-9._/-]+)$/.exec(line);
    if (!match) return null;
    const file = match[2];
    if (file.split("/").some((part) => part === ".." || part === "")) {
      return null;
    }
    entries.set(file, match[1]);
  }
  return entries;
}

// The ways this repo's shared files differ from the manifest, as plain
// strings. Empty when they match.
export function manifestProblems(root) {
  const manifestFile = path.join(root, MANIFEST);
  if (!fs.existsSync(manifestFile)) return [`${MANIFEST} is missing`];
  const listed = readManifest(fs.readFileSync(manifestFile, "utf8"));
  if (!listed) return [`${MANIFEST} has a line that isn't "<sha256>  <path>"`];
  const problems = [];
  const present = sharedFiles(root);
  for (const file of present) {
    if (!listed.has(file)) problems.push(`${file} is shared but not listed`);
  }
  for (const [file, sha] of listed) {
    const full = path.join(root, file);
    if (!fs.existsSync(full)) {
      problems.push(`${file} is listed but missing`);
    } else if (!present.includes(file)) {
      problems.push(`${file} is listed but isn't a shared file`);
    } else if (hashFile(full) !== sha) {
      problems.push(`${file} doesn't match the manifest`);
    }
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  if (process.argv.includes("--write")) {
    fs.writeFileSync(path.join(root, MANIFEST), makeManifest(root));
    console.log(`Wrote ${MANIFEST} (${sharedFiles(root).length} files)`);
  } else {
    const problems = manifestProblems(root);
    for (const problem of problems) console.error(problem);
    if (!problems.length) console.log(`${MANIFEST} matches`);
    process.exitCode = problems.length ? 1 : 0;
  }
}
