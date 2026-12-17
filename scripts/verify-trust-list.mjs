// The reference check for trust list version 2 (SPEC.md, Trust). It is what
// the shared test vectors in tests/trust-vectors/ were made with, so the
// Node and PHP backends and Make can be tested against the same answers.
// It is not a runtime library: Workbenches implement the check themselves
// (webcomponents and the HAXcms backends). The same file is carried by
// kit-schema and waypoint-schema.
//
//   node scripts/verify-trust-list.mjs <list.json> <root.json> [state.json] [--now <time>]
//
// root.json is the root the install holds ({ keys, threshold, next }), never
// a key taken from the list. state.json is what the install kept from the
// last list it accepted. Prints the result as JSON; exits 1 if refused.
import crypto from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { canonicalize } from "./canonical.mjs";

export const ROLES = ["certify", "revoke", "timestamp"];
export const SUPPLIER_TYPES = [
  "kit-supplier",
  "plugin-supplier",
  "theme-supplier",
  "waypoint-supplier",
  "lab-supplier",
  "cdn-supplier",
];
// the things a hash revocation can name
export const HASH_TYPES = ["kit", "waypoint"];

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const KEY = /^[A-Za-z0-9_-]{43}$/;
const HEX64 = /^[a-f0-9]{64}$/;
const SIG = /^[A-Za-z0-9_-]{86}$/;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
// base64url with no padding, and canonical: unused trailing bits are zero,
// so one key or signature has exactly one spelling
const canonical64 = (text, bytes) => {
  const decoded = Buffer.from(text, "base64url");
  return decoded.length === bytes && decoded.toString("base64url") === text;
};
// An Ed25519 public key as trust lists and supplier files (identity.keys)
// spell it: raw 32 bytes, base64url, one spelling only.
export const isKey = (value) =>
  typeof value === "string" && KEY.test(value) && canonical64(value, 32);
const isVersion = (value) => Number.isSafeInteger(value) && value >= 1;
const isTime = (value) =>
  typeof value === "string" && TIME.test(value) && !isNaN(Date.parse(value));

// A key's id: SHA-256 (hex) of the raw 32-byte public key.
export function keyId(key) {
  return crypto
    .createHash("sha256")
    .update(Buffer.from(key, "base64url"))
    .digest("hex");
}

const sha256 = (text) =>
  crypto.createHash("sha256").update(text, "utf8").digest("hex");

// What a section is without its signatures. For the timestamp role the
// section is the whole list, without signatures and $schema.
function signedPart(list, role) {
  const section = role === "timestamp" ? list : list[role];
  const { signatures, $schema, ...rest } = section;
  return rest;
}

// The bytes one role's signature covers. Naming the role and the publisher
// keeps a signature from being moved to another section or another list.
export function rolePayload(list, role) {
  return Buffer.from(
    canonicalize({
      trustList: 2,
      publisher: list.publisher.machineName,
      role,
      signed: signedPart(list, role),
    }),
    "utf8",
  );
}

export function sign(list, role, privateKey) {
  const key = crypto.createPublicKey(privateKey).export({ format: "jwk" }).x;
  const id = keyId(key);
  const section = role === "timestamp" ? list : list[role];
  const sig = crypto
    .sign(null, rolePayload(list, role), privateKey)
    .toString("base64url");
  section.signatures = (section.signatures || []).filter(
    (item) => item.keyId !== id,
  );
  section.signatures.push({ keyId: id, sig });
  return list;
}

function goodSignature(key, payload, sig) {
  try {
    const publicKey = crypto.createPublicKey({
      key: { kty: "OKP", crv: "Ed25519", x: key },
      format: "jwk",
    });
    return crypto.verify(
      null,
      payload,
      publicKey,
      Buffer.from(sig, "base64url"),
    );
  } catch {
    return false;
  }
}

// Counts the different keys in `allowed` (id -> key) with a good signature.
// The algorithm is always Ed25519 and the key always comes from `allowed`;
// neither is read from the signature. Keys in `blocked` never count.
function countSignatures(signatures, payload, allowed, blocked) {
  const counted = new Set();
  for (const item of signatures) {
    const key = allowed.get(item.keyId);
    if (!key || counted.has(item.keyId) || blocked.has(key)) continue;
    if (goodSignature(key, payload, item.sig)) counted.add(item.keyId);
  }
  return counted.size;
}

// id -> key, refusing any id that isn't the key's own.
function keyMap(value) {
  if (!isObject(value) || Object.keys(value).length === 0) return null;
  const map = new Map();
  for (const [id, key] of Object.entries(value)) {
    if (!isKey(key)) return null;
    if (keyId(key) !== id) return null;
    map.set(id, key);
  }
  return map;
}

function keySet(value, keys) {
  if (!isObject(value) || !Array.isArray(value.keys)) return null;
  if (!value.keys.length || new Set(value.keys).size !== value.keys.length) {
    return null;
  }
  if (!value.keys.every((id) => keys.has(id))) return null;
  if (!Number.isSafeInteger(value.threshold) || value.threshold < 1) {
    return null;
  }
  if (value.threshold > value.keys.length) return null;
  return {
    keys: new Map(value.keys.map((id) => [id, keys.get(id)])),
    threshold: value.threshold,
  };
}

function rootConfig(value) {
  if (!isObject(value) || !isObject(value.next)) return null;
  const keys = keyMap(value.keys);
  const next = keyMap(value.next.keys);
  if (!keys || !next) return null;
  const ok = (threshold, map) =>
    Number.isSafeInteger(threshold) && threshold >= 1 && threshold <= map.size;
  if (!ok(value.threshold, keys) || !ok(value.next.threshold, next)) {
    return null;
  }
  return {
    keys,
    threshold: value.threshold,
    next: { keys: next, threshold: value.next.threshold },
  };
}

const signaturesOk = (value) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every(
    (item) =>
      isObject(item) &&
      typeof item.keyId === "string" &&
      HEX64.test(item.keyId) &&
      typeof item.sig === "string" &&
      SIG.test(item.sig) &&
      canonical64(item.sig, 64),
  );

const sectionOk = (value) =>
  isObject(value) &&
  isVersion(value.version) &&
  Array.isArray(value.entries) &&
  value.entries.every(isObject) &&
  signaturesOk(value.signatures);

function shapeOk(list) {
  return (
    isObject(list.publisher) &&
    typeof list.publisher.machineName === "string" &&
    isVersion(list.version) &&
    isTime(list.issued) &&
    isTime(list.expires) &&
    isObject(list.root) &&
    isVersion(list.root.version) &&
    isTime(list.root.expires) &&
    isObject(list.root.roles) &&
    signaturesOk(list.root.signatures) &&
    (list.takeover === undefined ||
      (isObject(list.takeover) && signaturesOk(list.takeover.signatures))) &&
    sectionOk(list.certify) &&
    sectionOk(list.revoke) &&
    list.certify.entries.every(
      (entry) =>
        !SUPPLIER_TYPES.includes(entry.type) ||
        (Array.isArray(entry.keys) && entry.keys.every(isKey)),
    ) &&
    list.revoke.entries.every(
      (entry) => entry.type !== "key" || isKey(entry.key),
    ) &&
    list.revoke.entries.every(
      (entry) =>
        !HASH_TYPES.includes(entry.type) ||
        (typeof entry.sha256 === "string" && HEX64.test(entry.sha256)),
    ) &&
    signaturesOk(list.signatures)
  );
}

const sameRoot = (a, b) =>
  a.threshold === b.threshold &&
  a.keys.size === b.keys.size &&
  [...a.keys.keys()].every((id) => b.keys.has(id)) &&
  a.next.threshold === b.next.threshold &&
  a.next.keys.size === b.next.keys.size &&
  [...a.next.keys.keys()].every((id) => b.next.keys.has(id));

const plainRoot = (root) => ({
  keys: Object.fromEntries(root.keys),
  threshold: root.threshold,
  next: {
    keys: Object.fromEntries(root.next.keys),
    threshold: root.next.threshold,
  },
});

// The hashes a list revokes as malicious, as "<type>:<sha256>", sorted.
const maliciousIn = (list) =>
  list.revoke.entries
    .filter(
      (entry) =>
        HASH_TYPES.includes(entry.type) && entry.reason === "malicious",
    )
    .map((entry) => `${entry.type}:${entry.sha256}`);

const refuse = (error, role) =>
  role ? { ok: false, error, role } : { ok: false, error };

// Checks a version 2 list. Returns { ok: true, root, tookOver, state,
// entries, revocations, compromised, malicious } or { ok: false, error,
// role? }.
// Checks run in this order and the first failure is the answer:
//   unsupported-version, malformed, bad-takeover, bad-root-signature,
//   root-expired, bad-signature (revoke, then timestamp, then certify),
//   expired, rollback / version-reused (root, timestamp, certify, revoke),
//   revocation-dropped (a compromised key or a malicious hash left out).
export function verify(list, options = {}) {
  try {
    return check(list, options);
  } catch {
    return refuse("malformed");
  }
}

function check(list, { root: trusted, state = null, now = new Date() }) {
  if (!isObject(list)) return refuse("malformed");
  if (list.trustList !== 2) return refuse("unsupported-version");
  if (!shapeOk(list)) return refuse("malformed");
  let root = rootConfig(trusted);
  if (!root) return refuse("malformed");
  const at = now instanceof Date ? now.getTime() : Date.parse(now);
  const previouslyCompromised = new Set(state?.compromised || []);

  // A takeover is signed only by the next keys of the root the install
  // holds. One that names the root already held was applied before.
  let tookOver = false;
  if (list.takeover !== undefined) {
    const proposed = rootConfig(list.takeover.root);
    if (!proposed) return refuse("malformed");
    if (!sameRoot(proposed, root)) {
      const count = countSignatures(
        list.takeover.signatures,
        rolePayload(list, "takeover"),
        root.next.keys,
        previouslyCompromised,
      );
      if (count < root.next.threshold) return refuse("bad-takeover");
      root = proposed;
      tookOver = true;
    }
  }

  // root: the delegation, signed by the root the install holds
  const delegated = keyMap(list.root.keys);
  if (!delegated) return refuse("malformed");
  const roles = {};
  for (const role of ROLES) {
    roles[role] = keySet(list.root.roles[role], delegated);
    if (!roles[role]) return refuse("malformed");
  }
  const rootCount = countSignatures(
    list.root.signatures,
    rolePayload(list, "root"),
    root.keys,
    previouslyCompromised,
  );
  if (rootCount < root.threshold) return refuse("bad-root-signature");
  if (at >= Date.parse(list.root.expires)) return refuse("root-expired");

  // revoke first, so a key it names as compromised counts for nothing,
  // its own signature on revoke included
  const roleOk = (role, blocked) =>
    countSignatures(
      role === "timestamp" ? list.signatures : list[role].signatures,
      rolePayload(list, role),
      roles[role].keys,
      blocked,
    ) >= roles[role].threshold;
  if (!roleOk("revoke", previouslyCompromised)) {
    return refuse("bad-signature", "revoke");
  }
  const compromised = new Set(previouslyCompromised);
  for (const entry of list.revoke.entries) {
    if (entry.type === "key" && entry.reason === "compromise") {
      compromised.add(entry.key);
    }
  }
  for (const role of ["revoke", "timestamp", "certify"]) {
    if (!roleOk(role, compromised)) return refuse("bad-signature", role);
  }

  if (at >= Date.parse(list.expires)) return refuse("expired");

  // versions only go up; the same version must mean the same contents
  const next = {
    version: list.version,
    sha256: sha256(canonicalize(signedPart(list, "timestamp"))),
    root: {
      version: list.root.version,
      sha256: sha256(canonicalize(signedPart(list, "root"))),
    },
    certify: {
      version: list.certify.version,
      sha256: sha256(canonicalize(signedPart(list, "certify"))),
    },
    revoke: {
      version: list.revoke.version,
      sha256: sha256(canonicalize(signedPart(list, "revoke"))),
    },
  };
  if (state) {
    const pairs = [
      ["root", state.root, next.root],
      ["timestamp", state, next],
      ["certify", state.certify, next.certify],
      ["revoke", state.revoke, next.revoke],
    ];
    for (const [role, before, after] of pairs) {
      if (!before) continue;
      if (after.version < before.version) return refuse("rollback", role);
      if (after.version === before.version && after.sha256 !== before.sha256) {
        return refuse("version-reused", role);
      }
    }
  }

  // a hard block is never taken back: a key revoked for compromise, or a
  // hash revoked as malicious
  const listed = new Set(
    list.revoke.entries
      .filter((entry) => entry.type === "key" && entry.reason === "compromise")
      .map((entry) => entry.key),
  );
  for (const key of previouslyCompromised) {
    if (!listed.has(key)) return refuse("revocation-dropped");
  }
  const malicious = new Set(maliciousIn(list));
  for (const item of state?.malicious || []) {
    if (!malicious.has(item)) return refuse("revocation-dropped");
  }

  return {
    ok: true,
    root: plainRoot(root),
    tookOver,
    state: {
      ...next,
      compromised: [...compromised].sort(),
      malicious: [...malicious].sort(),
    },
    entries: list.certify.entries,
    revocations: list.revoke.entries,
    compromised: [...compromised].sort(),
    malicious: [...malicious].sort(),
  };
}

const originOf = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

// How a verified list answers for one thing, as a Workbench shows it:
//   blocked       signed by a key revoked for compromise, or a Kit or
//                 Waypoint hash revoked as malicious; no override
//   revoked       certification taken back; a super admin may override, logged
//   key-mismatch  listed, but not with this key; treated as untrusted
//   hax-approved  a file Kit whose exact hash HAX approved
//   certified     from a certified supplier, or a certified Waypoint
//   not-listed    nothing on this list
//
// ask is one of
//   { kind: "supplier", type, machineName, key }
//   { kind: "kit", supplier, sha256, key }      a file Kit; key signed it
//   { kind: "hosted-kit", origin, key }         key from the supplier's file
//   { kind: "waypoint", sha256 }
export function lookup(result, question) {
  if (!result.ok) return "not-listed";
  // compare keys by their bytes, so another spelling of a key is the same key
  const ask =
    typeof question.key === "string"
      ? {
          ...question,
          key: Buffer.from(question.key, "base64url").toString("base64url"),
        }
      : question;
  const compromised = new Set(result.compromised);
  const malicious = new Set(result.malicious || []);
  const policy = result.revocations.filter(
    (entry) => entry.reason === "policy",
  );
  const supplier = (type, machineName, key) => {
    if (compromised.has(key)) return "blocked";
    if (
      policy.some(
        (entry) =>
          (entry.type === "key" && entry.key === key) ||
          (entry.type === type && entry.machineName === machineName),
      )
    ) {
      return "revoked";
    }
    const entry = result.entries.find(
      (item) => item.type === type && item.machineName === machineName,
    );
    if (!entry) return "not-listed";
    return entry.keys.includes(key) ? "certified" : "key-mismatch";
  };
  if (ask.kind === "supplier") {
    return supplier(ask.type, ask.machineName, ask.key);
  }
  if (ask.kind === "kit") {
    // a malicious pack is blocked whoever signed it
    if (malicious.has(`kit:${ask.sha256}`)) return "blocked";
    const answer = supplier("kit-supplier", ask.supplier, ask.key);
    if (answer !== "certified") return answer;
    if (
      policy.some(
        (entry) => entry.type === "kit" && entry.sha256 === ask.sha256,
      )
    ) {
      return "revoked";
    }
    const approved = result.entries.some(
      (item) =>
        item.type === "kit" &&
        item.sha256 === ask.sha256 &&
        item.supplier === ask.supplier,
    );
    return approved ? "hax-approved" : "certified";
  }
  if (ask.kind === "hosted-kit") {
    if (compromised.has(ask.key)) return "blocked";
    const entry = result.entries.find(
      (item) =>
        item.type === "kit-supplier" &&
        (originOf(item.definition) === ask.origin ||
          (item.origins || []).includes(ask.origin)),
    );
    if (!entry) return "not-listed";
    return supplier("kit-supplier", entry.machineName, ask.key);
  }
  if (ask.kind === "waypoint") {
    if (malicious.has(`waypoint:${ask.sha256}`)) return "blocked";
    if (
      policy.some(
        (entry) => entry.type === "waypoint" && entry.sha256 === ask.sha256,
      )
    ) {
      return "revoked";
    }
    const listed = result.entries.some(
      (item) => item.type === "waypoint" && item.sha256 === ask.sha256,
    );
    return listed ? "certified" : "not-listed";
  }
  return "not-listed";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--now");
  const now = at >= 0 ? args.splice(at, 2)[1] : new Date();
  const [listPath, rootPath, statePath] = args;
  if (!listPath || !rootPath) {
    console.error(
      "Usage: node scripts/verify-trust-list.mjs <list.json> <root.json> [state.json] [--now <time>]",
    );
    process.exit(2);
  }
  const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
  const result = verify(read(listPath), {
    root: read(rootPath),
    state: statePath ? read(statePath) : null,
    now,
  });
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.ok ? 0 : 1;
}
