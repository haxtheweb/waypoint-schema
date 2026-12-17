// Property tests for the reference trust list v2 check, which reads untrusted
// input. Convention: https://github.com/haxtheweb/issues/issues/3272
// A hunt found that a signature with nonzero unused bits still verified; the
// vector malformed-signature-not-canonical pins it. The properties that sign
// their own lists use keys made in memory here; no private key is written.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { canonicalize } from "../../scripts/canonical.mjs";
import {
  HASH_TYPES,
  SUPPLIER_TYPES,
  isKey,
  keyId,
  lookup,
  sign,
  verify,
} from "../../scripts/verify-trust-list.mjs";
import { fuzzConfig } from "../_helpers/fuzz-config.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (name) =>
  JSON.parse(fs.readFileSync(path.join(here, "vectors", name), "utf8"));
const good = read("01-valid-first-list.json");
const options = { root: good.root, state: good.state, now: good.now };
const params = fuzzConfig({ defaultSeed: 3449, defaultRuns: 200 });

test("the base vector verifies", () => {
  assert.equal(verify(good.list, options).ok, true);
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
const goodLeaves = leaves(good.list);

test("changing any value in a signed list is refused", () => {
  fc.assert(
    fc.property(
      fc.nat({ max: goodLeaves.length - 1 }),
      fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
      (index, replacement) => {
        const [at, before] = goodLeaves[index];
        fc.pre(replacement !== before);
        const list = structuredClone(good.list);
        let target = list;
        for (const key of at.slice(0, -1)) target = target[key];
        target[at[at.length - 1]] = replacement;
        assert.equal(verify(list, options).ok, false);
      },
    ),
    params,
  );
});

test("changing one character of a signed list never changes what is accepted", () => {
  const text = JSON.stringify(good.list);
  const original = canonicalize(good.list);
  fc.assert(
    fc.property(
      fc.nat({ max: text.length - 1 }),
      fc.string({ minLength: 1, maxLength: 1 }),
      (index, char) => {
        let list;
        try {
          list = JSON.parse(
            text.slice(0, index) + char + text.slice(index + 1),
          );
        } catch {
          return;
        }
        const result = verify(list, options);
        if (result.ok) assert.equal(canonicalize(list), original);
      },
    ),
    params,
  );
});

test("any JSON value is answered without throwing, and never accepted", () => {
  fc.assert(
    fc.property(fc.jsonValue(), (value) => {
      const result = verify(value, options);
      assert.equal(result.ok, false);
    }),
    params,
  );
});

test("a version lower than the one held is always refused", () => {
  const accepted = verify(good.list, options);
  fc.assert(
    fc.property(
      fc.constantFrom("timestamp", "root", "certify", "revoke"),
      fc.integer({ min: 2, max: Number.MAX_SAFE_INTEGER }),
      (role, held) => {
        const state = structuredClone(accepted.state);
        if (role === "timestamp") state.version = held;
        else state[role].version = held;
        const result = verify(good.list, { ...options, state });
        assert.equal(result.ok, false);
        assert.equal(result.error, "rollback");
        assert.equal(result.role, role);
      },
    ),
    params,
  );
});

// Lists signed here, with keys that exist only while the tests run.
function freshKey() {
  const { privateKey } = crypto.generateKeyPairSync("ed25519");
  const key = crypto.createPublicKey(privateKey).export({ format: "jwk" }).x;
  return { key, id: keyId(key), privateKey };
}
const rootKey = freshKey();
const nextKey = freshKey();
const onlineKey = freshKey();
const otherKey = freshKey();
const testRoot = {
  keys: { [rootKey.id]: rootKey.key },
  threshold: 1,
  next: { keys: { [nextKey.id]: nextKey.key }, threshold: 1 },
};
const NOW = "2027-01-10T00:00:00Z";
function signedList({ version = 1, entries = [], revocations = [] } = {}) {
  const role = { keys: [onlineKey.id], threshold: 1 };
  const list = {
    trustList: 2,
    publisher: { name: "Fuzz Publisher", machineName: "fuzz.example.org" },
    version,
    issued: "2027-01-04T00:00:00Z",
    expires: "2027-01-18T00:00:00Z",
    root: {
      version: 1,
      expires: "2028-01-01T00:00:00Z",
      keys: { [onlineKey.id]: onlineKey.key },
      roles: { certify: role, revoke: role, timestamp: role },
      signatures: [],
    },
    certify: { version: 1, entries, signatures: [] },
    revoke: { version, entries: revocations, signatures: [] },
    signatures: [],
  };
  sign(list, "root", rootKey.privateKey);
  for (const part of ["revoke", "certify", "timestamp"]) {
    sign(list, part, onlineKey.privateKey);
  }
  return list;
}
const hex64 = fc
  .uint8Array({ minLength: 32, maxLength: 32 })
  .map((bytes) => Buffer.from(bytes).toString("hex"));
const recall = fc.record({
  type: fc.constantFrom(...HASH_TYPES),
  sha256: hex64,
  reason: fc.constantFrom("policy", "malicious"),
});
const recalls = fc.uniqueArray(recall, {
  maxLength: 6,
  selector: (entry) => `${entry.type}:${entry.sha256}`,
});

test("a hash recalled as malicious is blocked, whoever signed or certified it", () => {
  fc.assert(
    fc.property(recalls, fc.boolean(), (revocations, certified) => {
      // certify every recalled hash too: a malicious recall still wins
      const entries = [
        {
          type: "kit-supplier",
          machineName: "kits.example.org",
          definition: "https://kits.example.org/.well-known/kit-supplier.json",
          keys: [otherKey.key],
        },
      ];
      if (certified) {
        for (const { type, sha256 } of revocations) {
          entries.push(
            type === "kit"
              ? { type, supplier: "kits.example.org", id: "k", sha256 }
              : { type, machineName: "w.example.org", sha256 },
          );
        }
      }
      const result = verify(signedList({ entries, revocations }), {
        root: testRoot,
        now: NOW,
      });
      assert.equal(result.ok, true, JSON.stringify(result));
      for (const { type, sha256, reason } of revocations) {
        const ask =
          type === "kit"
            ? {
                kind: "kit",
                supplier: "kits.example.org",
                sha256,
                key: otherKey.key,
              }
            : { kind: "waypoint", sha256 };
        const answer = lookup(result, ask);
        if (reason === "malicious") assert.equal(answer, "blocked");
        else assert.notEqual(answer, "blocked");
      }
    }),
    params,
  );
});

test("a later list that drops or softens a malicious recall is refused", () => {
  fc.assert(
    fc.property(
      recalls,
      fc.array(fc.constantFrom("keep", "drop", "policy", "malicious"), {
        minLength: 6,
        maxLength: 6,
      }),
      (revocations, changes) => {
        const first = verify(signedList({ revocations }), {
          root: testRoot,
          now: NOW,
        });
        assert.equal(first.ok, true);
        const later = [];
        revocations.forEach((entry, index) => {
          const change = changes[index];
          if (change === "keep") later.push(entry);
          else if (change !== "drop") later.push({ ...entry, reason: change });
        });
        const result = verify(signedList({ version: 2, revocations: later }), {
          root: testRoot,
          state: first.state,
          now: NOW,
        });
        const kept = revocations
          .filter((entry) => entry.reason === "malicious")
          .every((entry) =>
            later.some(
              (item) =>
                item.type === entry.type &&
                item.sha256 === entry.sha256 &&
                item.reason === "malicious",
            ),
          );
        if (kept) assert.equal(result.ok, true, JSON.stringify(result));
        else assert.equal(result.error, "revocation-dropped");
      },
    ),
    params,
  );
});

// one list per supplier type, each pinning one supplier key
const supplierLists = new Map(
  SUPPLIER_TYPES.map((type) => {
    const entry = { type, machineName: "s.example.org", keys: [otherKey.key] };
    if (["kit-supplier", "waypoint-supplier", "lab-supplier"].includes(type)) {
      entry.definition = `https://s.example.org/.well-known/${type}.json`;
    }
    const list = signedList({ entries: [entry] });
    return [type, verify(list, { root: testRoot, now: NOW })];
  }),
);

test("a pinned supplier key is certified for its own kind only, labs included", () => {
  fc.assert(
    fc.property(
      fc.constantFrom(...SUPPLIER_TYPES),
      fc.constantFrom(...SUPPLIER_TYPES),
      fc.boolean(),
      (listed, asked, pinned) => {
        const result = supplierLists.get(listed);
        assert.equal(result.ok, true);
        const answer = lookup(result, {
          kind: "supplier",
          type: asked,
          machineName: "s.example.org",
          key: pinned ? otherKey.key : onlineKey.key,
        });
        if (asked !== listed) assert.equal(answer, "not-listed");
        else assert.equal(answer, pinned ? "certified" : "key-mismatch");
      },
    ),
    params,
  );
});

test("a key has exactly one spelling, in trust lists and supplier files", () => {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_".split(
      "",
    );
  fc.assert(
    fc.property(
      fc.uint8Array({ minLength: 32, maxLength: 32 }),
      fc.array(fc.constantFrom(...alphabet), { minLength: 43, maxLength: 43 }),
      fc.string(),
      (bytes, chars, other) => {
        assert.equal(isKey(Buffer.from(bytes).toString("base64url")), true);
        const text = chars.join("");
        const oneSpelling =
          Buffer.from(text, "base64url").toString("base64url") === text;
        assert.equal(isKey(text), oneSpelling);
        if (other.length !== 43) assert.equal(isKey(other), false);
      },
    ),
    params,
  );
});
