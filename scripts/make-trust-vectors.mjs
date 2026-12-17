// Writes the shared trust list v2 test vectors (tests/trust-vectors/) and the
// signed example (examples/trust-lists/example-org.v2.json). kit-schema and
// waypoint-schema carry the same output: run `npm run trust-vectors` in one
// repo, which also rewrites tests/trust-shared.sha256, then copy every file
// the manifest lists, and the manifest, to the other.
//
// Every key is made fresh in memory on each run and its private half is
// thrown away. These keys are for tests only: nothing should ever trust
// them. No private key is written anywhere.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { keyId, lookup, sign, verify } from "./verify-trust-list.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "tests/trust-vectors");

const keys = {};
function makeKey(name) {
  const { privateKey } = crypto.generateKeyPairSync("ed25519");
  const key = crypto.createPublicKey(privateKey).export({ format: "jwk" }).x;
  keys[name] = { key, keyId: keyId(key), privateKey };
  return keys[name];
}
for (const name of [
  "root",
  "rootNext",
  "root2",
  "root3",
  "newRoot",
  "newRootNext",
  "online",
  "certify",
  "revoke",
  "timestamp",
  "attacker",
  "kitSupplier",
  "waypointSupplier",
  "themeSupplier",
  "labSupplier",
  "stolenSupplier",
  "exampleRoot",
  "exampleRootNext",
  "exampleOnline",
]) {
  makeKey(name);
}
const map = (...names) =>
  Object.fromEntries(names.map((name) => [keys[name].keyId, keys[name].key]));
const rootOf = (names, threshold, nextNames, nextThreshold = 1) => ({
  keys: map(...names),
  threshold,
  next: { keys: map(...nextNames), threshold: nextThreshold },
});
const clone = (value) => structuredClone(value);

const ROOT = rootOf(["root"], 1, ["rootNext"]);
const ROOT_2_OF_3 = rootOf(["root", "root2", "root3"], 2, ["rootNext"]);
const NEW_ROOT = rootOf(["newRoot"], 1, ["newRootNext"]);

// sha256 of a pack's bytes, for the Kit entries
const packHash = (text) =>
  crypto.createHash("sha256").update(text, "utf8").digest("hex");
const APPROVED_KIT = packHash("test-only pack: intro-course 1.0.0");
const CHANGED_KIT = packHash("test-only pack: intro-course 1.1.0");
const RECALLED_KIT = packHash("test-only pack: old-lab 0.9.0");
const MALICIOUS_KIT = packHash("test-only pack: free-themes 6.6.6");
// a made-up Waypoint definition hash, certified and then found malicious
const MALICIOUS_WAYPOINT = packHash("test-only definition: bad.example.com");

// Hashes of the example definitions both repos already pin in their
// version 1 example lists; npm test fails if they go stale.
const KIT_SUPPLIER_SHA =
  "9195e56fbfa7483d26158b8467eec5a084eaefd9efc89d52344047aea2ffd137";
const CAMPUS_WAYPOINT_SHA =
  "a9ee43d5a0901fef67a645fee159809b4c6ec731783a22b002b65c1fd199695a";
const LITE_WAYPOINT_SHA =
  "1bc08aec2c34ddef31b5997d4953db4134c4552123d76dbf804be7a43ece57a5";

const ENTRIES = [
  {
    type: "kit-supplier",
    machineName: "kits.example.edu",
    definition: "https://kits.example.edu/.well-known/kit-supplier.json",
    keys: [keys.kitSupplier.key],
    origins: ["https://lab.example.edu"],
  },
  {
    type: "kit",
    supplier: "kits.example.edu",
    id: "intro-course",
    name: "Intro course",
    sha256: APPROVED_KIT,
  },
  {
    type: "kit",
    supplier: "kits.example.edu",
    id: "old-lab",
    sha256: RECALLED_KIT,
  },
  {
    type: "waypoint-supplier",
    machineName: "sites.example.edu",
    definition: "https://sites.example.edu/.well-known/waypoint-supplier.json",
    keys: [keys.waypointSupplier.key],
  },
  {
    type: "theme-supplier",
    machineName: "themes.example.edu",
    keys: [keys.themeSupplier.key],
  },
  {
    type: "kit-supplier",
    machineName: "stolen.example.edu",
    definition: "https://stolen.example.edu/.well-known/kit-supplier.json",
    keys: [keys.stolenSupplier.key],
  },
  {
    type: "waypoint",
    machineName: "sites.example.edu",
    definition: "https://sites.example.edu/.well-known/waypoint.json",
    sha256: CAMPUS_WAYPOINT_SHA,
  },
  {
    type: "lab-supplier",
    machineName: "labs.example.edu",
    definition: "https://labs.example.edu/.well-known/lab-supplier.json",
    keys: [keys.labSupplier.key],
  },
  {
    type: "waypoint",
    machineName: "bad.example.com",
    definition: "https://bad.example.com/.well-known/waypoint.json",
    sha256: MALICIOUS_WAYPOINT,
  },
];

const ISSUED = "2027-01-04T00:00:00Z";
const EXPIRES = "2027-01-18T00:00:00Z";
const ROOT_EXPIRES = "2028-01-01T00:00:00Z";
const NOW = "2027-01-10T00:00:00Z";

const ONE_KEY = {
  keys: map("online"),
  roles: {
    certify: { keys: [keys.online.keyId], threshold: 1 },
    revoke: { keys: [keys.online.keyId], threshold: 1 },
    timestamp: { keys: [keys.online.keyId], threshold: 1 },
  },
};
const SPLIT = {
  keys: map("certify", "revoke", "timestamp"),
  roles: {
    certify: { keys: [keys.certify.keyId], threshold: 1 },
    revoke: { keys: [keys.revoke.keyId], threshold: 1 },
    timestamp: { keys: [keys.timestamp.keyId], threshold: 1 },
  },
};

// An unsigned list; sign it with signAll.
function makeList({
  version = 1,
  rootVersion = 1,
  certifyVersion = 1,
  revokeVersion = 1,
  expires = EXPIRES,
  rootExpires = ROOT_EXPIRES,
  delegation = ONE_KEY,
  entries = ENTRIES,
  revocations = [],
  publisher = { name: "Test Publisher", machineName: "test.example.org" },
} = {}) {
  return {
    trustList: 2,
    publisher,
    version,
    issued: ISSUED,
    expires,
    root: {
      version: rootVersion,
      expires: rootExpires,
      ...clone(delegation),
      signatures: [],
    },
    certify: {
      version: certifyVersion,
      entries: clone(entries),
      signatures: [],
    },
    revoke: {
      version: revokeVersion,
      entries: clone(revocations),
      signatures: [],
    },
    signatures: [],
  };
}

// Signs each part in order: takeover, root, revoke, certify, then the
// timestamp over the whole list, so the timestamp covers the others.
function signAll(list, { rootKeys = ["root"], takeoverKeys = [], roles } = {}) {
  const split = roles || {
    revoke: ["online"],
    certify: ["online"],
    timestamp: ["online"],
  };
  for (const name of takeoverKeys)
    sign(list, "takeover", keys[name].privateKey);
  for (const name of rootKeys) sign(list, "root", keys[name].privateKey);
  for (const role of ["revoke", "certify", "timestamp"]) {
    for (const name of split[role]) sign(list, role, keys[name].privateKey);
  }
  return list;
}
const SPLIT_ROLES = {
  revoke: ["revoke"],
  certify: ["certify"],
  timestamp: ["timestamp"],
};

// queries every valid vector answers
const Q = {
  kitSupplier: {
    ask: {
      kind: "supplier",
      type: "kit-supplier",
      machineName: "kits.example.edu",
      key: keys.kitSupplier.key,
    },
  },
  kitSupplierWrongKey: {
    ask: {
      kind: "supplier",
      type: "kit-supplier",
      machineName: "kits.example.edu",
      key: keys.attacker.key,
    },
  },
  kitSupplierAsThemes: {
    ask: {
      kind: "supplier",
      type: "theme-supplier",
      machineName: "kits.example.edu",
      key: keys.kitSupplier.key,
    },
  },
  approvedKit: {
    ask: {
      kind: "kit",
      supplier: "kits.example.edu",
      sha256: APPROVED_KIT,
      key: keys.kitSupplier.key,
    },
  },
  changedKit: {
    ask: {
      kind: "kit",
      supplier: "kits.example.edu",
      sha256: CHANGED_KIT,
      key: keys.kitSupplier.key,
    },
  },
  approvedKitWrongKey: {
    ask: {
      kind: "kit",
      supplier: "kits.example.edu",
      sha256: APPROVED_KIT,
      key: keys.attacker.key,
    },
  },
  recalledKit: {
    ask: {
      kind: "kit",
      supplier: "kits.example.edu",
      sha256: RECALLED_KIT,
      key: keys.kitSupplier.key,
    },
  },
  hostedKit: {
    ask: {
      kind: "hosted-kit",
      origin: "https://kits.example.edu",
      key: keys.kitSupplier.key,
    },
  },
  hostedKitPinnedOrigin: {
    ask: {
      kind: "hosted-kit",
      origin: "https://lab.example.edu",
      key: keys.kitSupplier.key,
    },
  },
  hostedKitOtherOrigin: {
    ask: {
      kind: "hosted-kit",
      origin: "https://elsewhere.example.com",
      key: keys.kitSupplier.key,
    },
  },
  waypointSupplier: {
    ask: {
      kind: "supplier",
      type: "waypoint-supplier",
      machineName: "sites.example.edu",
      key: keys.waypointSupplier.key,
    },
  },
  themeSupplier: {
    ask: {
      kind: "supplier",
      type: "theme-supplier",
      machineName: "themes.example.edu",
      key: keys.themeSupplier.key,
    },
  },
  waypoint: { ask: { kind: "waypoint", sha256: CAMPUS_WAYPOINT_SHA } },
  otherWaypoint: { ask: { kind: "waypoint", sha256: LITE_WAYPOINT_SHA } },
  stolenSupplier: {
    ask: {
      kind: "supplier",
      type: "kit-supplier",
      machineName: "stolen.example.edu",
      key: keys.stolenSupplier.key,
    },
  },
  stolenKit: {
    ask: {
      kind: "kit",
      supplier: "stolen.example.edu",
      sha256: CHANGED_KIT,
      key: keys.stolenSupplier.key,
    },
  },
  stolenHostedKit: {
    ask: {
      kind: "hosted-kit",
      origin: "https://stolen.example.edu",
      key: keys.stolenSupplier.key,
    },
  },
  unknownSupplier: {
    ask: {
      kind: "supplier",
      type: "kit-supplier",
      machineName: "unknown.example.com",
      key: keys.attacker.key,
    },
  },
  labSupplier: {
    ask: {
      kind: "supplier",
      type: "lab-supplier",
      machineName: "labs.example.edu",
      key: keys.labSupplier.key,
    },
  },
  labSupplierWrongKey: {
    ask: {
      kind: "supplier",
      type: "lab-supplier",
      machineName: "labs.example.edu",
      key: keys.attacker.key,
    },
  },
  labSupplierAsKits: {
    ask: {
      kind: "supplier",
      type: "kit-supplier",
      machineName: "labs.example.edu",
      key: keys.labSupplier.key,
    },
  },
  maliciousKit: {
    ask: {
      kind: "kit",
      supplier: "kits.example.edu",
      sha256: MALICIOUS_KIT,
      key: keys.kitSupplier.key,
    },
  },
  maliciousKitUnknownSupplier: {
    ask: {
      kind: "kit",
      supplier: "unknown.example.com",
      sha256: MALICIOUS_KIT,
      key: keys.attacker.key,
    },
  },
  maliciousWaypoint: { ask: { kind: "waypoint", sha256: MALICIOUS_WAYPOINT } },
};
const answers = (pairs) =>
  Object.entries(pairs).map(([name, answer]) => ({ ...Q[name], answer }));
const BASE_ANSWERS = {
  kitSupplier: "certified",
  kitSupplierWrongKey: "key-mismatch",
  kitSupplierAsThemes: "not-listed",
  approvedKit: "hax-approved",
  changedKit: "certified",
  approvedKitWrongKey: "key-mismatch",
  recalledKit: "hax-approved",
  hostedKit: "certified",
  hostedKitPinnedOrigin: "certified",
  hostedKitOtherOrigin: "not-listed",
  waypointSupplier: "certified",
  themeSupplier: "certified",
  waypoint: "certified",
  otherWaypoint: "not-listed",
  stolenSupplier: "certified",
  stolenKit: "certified",
  stolenHostedKit: "certified",
  unknownSupplier: "not-listed",
  labSupplier: "certified",
  labSupplierWrongKey: "key-mismatch",
  labSupplierAsKits: "not-listed",
  maliciousKit: "certified",
  maliciousKitUnknownSupplier: "not-listed",
  maliciousWaypoint: "certified",
};

const vectors = [];
function add(
  name,
  description,
  { list, root = ROOT, state = null, now = NOW, expect },
) {
  const result = verify(list, { root, state, now });
  const want = { ...expect };
  if (
    result.ok !== want.ok ||
    result.error !== want.error ||
    result.role !== want.role
  ) {
    throw new Error(
      `${name}: expected ${JSON.stringify(want)}, got ${JSON.stringify({ ok: result.ok, error: result.error, role: result.role })}`,
    );
  }
  if (result.ok) {
    want.tookOver = result.tookOver;
    want.root = result.root;
    want.state = result.state;
    for (const query of want.queries || []) {
      const got = lookup(result, query.ask);
      if (got !== query.answer) {
        throw new Error(
          `${name}: ${JSON.stringify(query.ask)} answered ${got}, expected ${query.answer}`,
        );
      }
    }
  }
  vectors.push({
    name,
    vector: { description, now, root, state, list, expect: want },
  });
  return result;
}

// valid lists

const first = signAll(makeList());
const firstResult = add(
  "valid-first-list",
  "A first list, one online key holding all three roles (v1). No state yet.",
  {
    list: first,
    expect: { ok: true, queries: answers(BASE_ANSWERS) },
  },
);

const second = signAll(
  makeList({
    version: 2,
    certifyVersion: 2,
    entries: [
      ...ENTRIES,
      {
        type: "waypoint",
        machineName: "lite.example.org",
        definition: "https://lite.example.org/.well-known/waypoint.json",
        sha256: LITE_WAYPOINT_SHA,
      },
    ],
  }),
);
const secondResult = add(
  "valid-newer-list",
  "A newer list after the first: version and certify version go up, root and revoke stay the same.",
  {
    list: second,
    state: firstResult.state,
    expect: {
      ok: true,
      queries: answers({ waypoint: "certified", otherWaypoint: "certified" }),
    },
  },
);

add(
  "valid-same-list-again",
  "The same list fetched again: equal versions with equal contents are fine.",
  {
    list: clone(first),
    state: firstResult.state,
    expect: { ok: true, queries: answers({ kitSupplier: "certified" }) },
  },
);

add(
  "valid-role-split-root-threshold",
  "Separate certify, revoke and timestamp keys, and a root that needs 2 of 3 keys (v2 of the key model).",
  {
    list: signAll(makeList({ delegation: SPLIT }), {
      rootKeys: ["root", "root3"],
      roles: SPLIT_ROLES,
    }),
    root: ROOT_2_OF_3,
    expect: { ok: true, queries: answers({ approvedKit: "hax-approved" }) },
  },
);

const REVOCATIONS = [
  {
    type: "key",
    key: keys.stolenSupplier.key,
    reason: "compromise",
    note: "Test only: this supplier's key was stolen.",
  },
  {
    type: "theme-supplier",
    machineName: "themes.example.edu",
    reason: "policy",
    note: "Test only: certification withdrawn.",
  },
  { type: "kit", sha256: RECALLED_KIT, reason: "policy" },
  {
    type: "kit",
    sha256: MALICIOUS_KIT,
    reason: "malicious",
    note: "Test only: this pack is known to be malicious.",
  },
  { type: "waypoint", sha256: MALICIOUS_WAYPOINT, reason: "malicious" },
];
const HARD_BLOCKS = REVOCATIONS.filter(
  (entry) => entry.reason === "compromise" || entry.reason === "malicious",
);
const revoked = signAll(
  makeList({ version: 3, revokeVersion: 2, revocations: REVOCATIONS }),
);
const revokedResult = add(
  "valid-revocations",
  "A compromise revocation blocks the stolen key everywhere it signs, and a malicious recall blocks a Kit or Waypoint hash whoever signed or certified it. Policy revocations show as revoked, which a super admin can override.",
  {
    list: revoked,
    state: firstResult.state,
    expect: {
      ok: true,
      queries: answers({
        ...BASE_ANSWERS,
        stolenSupplier: "blocked",
        stolenKit: "blocked",
        stolenHostedKit: "blocked",
        themeSupplier: "revoked",
        recalledKit: "revoked",
        maliciousKit: "blocked",
        maliciousKitUnknownSupplier: "blocked",
        maliciousWaypoint: "blocked",
      }),
    },
  },
);

add(
  "valid-policy-revocations-lifted",
  "A later list drops its policy revocations and keeps the hard blocks. A policy revocation can be taken back; the stolen key and the malicious hashes stay blocked.",
  {
    list: signAll(
      makeList({ version: 4, revokeVersion: 3, revocations: HARD_BLOCKS }),
    ),
    state: revokedResult.state,
    expect: {
      ok: true,
      queries: answers({
        themeSupplier: "certified",
        recalledKit: "hax-approved",
        stolenSupplier: "blocked",
        maliciousKit: "blocked",
        maliciousWaypoint: "blocked",
      }),
    },
  },
);

const takeover = makeList({ version: 1 });
takeover.takeover = { root: clone(NEW_ROOT), signatures: [] };
signAll(takeover, { takeoverKeys: ["rootNext"], rootKeys: ["newRoot"] });
add(
  "valid-takeover",
  "The separately held next key retires the root the install holds and names a new one, which signs root.",
  {
    list: takeover,
    expect: { ok: true, queries: answers({ kitSupplier: "certified" }) },
  },
);
add(
  "valid-takeover-already-applied",
  "The same takeover seen by an install that already holds the new root: nothing more to do.",
  {
    list: clone(takeover),
    root: NEW_ROOT,
    expect: { ok: true, queries: answers({ kitSupplier: "certified" }) },
  },
);

// refused lists

add(
  "unsupported-version-1",
  "A version 1 list is not read by the version 2 check; version 1 rules apply to it.",
  {
    list: {
      trustList: 1,
      publisher: {
        name: "Test Publisher",
        machineName: "test.example.org",
        key: keys.online.key,
      },
      issued: ISSUED,
      expires: EXPIRES,
      entries: [],
      signature: "A".repeat(86),
    },
    expect: { ok: false, error: "unsupported-version" },
  },
);
add("unsupported-version-3", "An unknown major version.", {
  list: { ...clone(first), trustList: 3 },
  expect: { ok: false, error: "unsupported-version" },
});

{
  const list = clone(first);
  delete list.revoke;
  add(
    "malformed-no-revoke",
    "Every list has a revoke section, even an empty one.",
    {
      list,
      expect: { ok: false, error: "malformed" },
    },
  );
}
{
  const list = makeList({
    delegation: {
      keys: { [keys.attacker.keyId]: keys.online.key },
      roles: {
        certify: { keys: [keys.attacker.keyId], threshold: 1 },
        revoke: { keys: [keys.attacker.keyId], threshold: 1 },
        timestamp: { keys: [keys.attacker.keyId], threshold: 1 },
      },
    },
  });
  add(
    "malformed-key-id-not-the-key",
    "A key id must be the hash of its own key.",
    {
      list: signAll(list),
      expect: { ok: false, error: "malformed" },
    },
  );
}
{
  const delegation = clone(ONE_KEY);
  delegation.roles.certify.threshold = 2;
  add(
    "malformed-threshold-above-keys",
    "A threshold can't be more than the keys the role lists.",
    {
      list: signAll(makeList({ delegation })),
      expect: { ok: false, error: "malformed" },
    },
  );
}

add(
  "bad-root-signature-wrong-key",
  "root signed by a key the install doesn't hold.",
  {
    list: signAll(makeList(), { rootKeys: ["attacker"] }),
    expect: { ok: false, error: "bad-root-signature" },
  },
);
add(
  "bad-root-signature-online-key",
  "An online key can't sign root, even one root delegates to.",
  {
    list: signAll(makeList(), { rootKeys: ["online"] }),
    expect: { ok: false, error: "bad-root-signature" },
  },
);
add("bad-root-signature-below-threshold", "A 2-of-3 root with one signature.", {
  list: signAll(makeList(), { rootKeys: ["root2"] }),
  root: ROOT_2_OF_3,
  expect: { ok: false, error: "bad-root-signature" },
});
{
  const list = signAll(makeList(), { rootKeys: ["root"] });
  list.root.signatures.push(clone(list.root.signatures[0]));
  sign(list, "timestamp", keys.online.privateKey);
  add(
    "bad-root-signature-same-key-twice",
    "Two signatures from one key count once.",
    {
      list,
      root: ROOT_2_OF_3,
      expect: { ok: false, error: "bad-root-signature" },
    },
  );
}
{
  const list = makeList();
  list.takeover = { root: clone(NEW_ROOT), signatures: [] };
  signAll(list, { takeoverKeys: ["root"], rootKeys: ["newRoot"] });
  add(
    "bad-takeover-current-root",
    "The current root can't name a new root; only its next key can.",
    {
      list,
      expect: { ok: false, error: "bad-takeover" },
    },
  );
}
add("root-expired", "root's delegation has expired.", {
  list: signAll(makeList({ rootExpires: "2027-01-05T00:00:00Z" })),
  expect: { ok: false, error: "root-expired" },
});
{
  const list = clone(first);
  list.certify.entries[0].keys = [keys.attacker.key];
  add(
    "bad-signature-changed-after-signing",
    "A pinned key changed after signing.",
    {
      list,
      expect: { ok: false, error: "bad-signature", role: "timestamp" },
    },
  );
}
{
  const list = signAll(makeList({ delegation: SPLIT }), {
    rootKeys: ["root"],
    roles: SPLIT_ROLES,
  });
  list.certify.entries[0].keys = [keys.attacker.key];
  sign(list, "timestamp", keys.timestamp.privateKey);
  add(
    "bad-signature-certify-timestamp-key-only",
    "Someone with only the timestamp key changes a pinned key and re-signs the list. certify no longer matches.",
    { list, expect: { ok: false, error: "bad-signature", role: "certify" } },
  );
}
add(
  "bad-signature-revoke-key-compromised",
  "The online key was revoked for compromise in an earlier list, so its signatures count for nothing.",
  {
    list: clone(first),
    state: { ...firstResult.state, compromised: [keys.online.key] },
    expect: { ok: false, error: "bad-signature", role: "revoke" },
  },
);
{
  // the last character of a signature carries 4 unused bits; a decoder that
  // ignores them would accept a second spelling of the same signature
  const list = clone(first);
  const sig = list.signatures[0].sig;
  const last =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const twin = last[last.indexOf(sig.at(-1)) ^ 1];
  list.signatures[0].sig = sig.slice(0, -1) + twin;
  add(
    "malformed-signature-not-canonical",
    "A signature spelled with nonzero unused bits. Keys and signatures have exactly one spelling.",
    { list, expect: { ok: false, error: "malformed" } },
  );
}
add("expired", "The list is past expires, so it can't be checked.", {
  list: clone(first),
  now: "2027-01-18T00:00:00Z",
  expect: { ok: false, error: "expired" },
});
add("rollback-list", "An older list served after a newer one.", {
  list: clone(first),
  state: secondResult.state,
  expect: { ok: false, error: "rollback", role: "timestamp" },
});
{
  const list = signAll(makeList({ version: 4, delegation: SPLIT }), {
    roles: SPLIT_ROLES,
  });
  const newer = signAll(
    makeList({
      version: 3,
      revokeVersion: 2,
      delegation: SPLIT,
      revocations: REVOCATIONS,
    }),
    { roles: SPLIT_ROLES },
  );
  const newerState = verify(newer, { root: ROOT, now: NOW }).state;
  add(
    "rollback-revoke",
    "A fresh timestamp over an old revoke section, which would hide a revocation.",
    {
      list,
      state: { ...newerState, compromised: [], malicious: [] },
      expect: { ok: false, error: "rollback", role: "revoke" },
    },
  );
}
add("version-reused-certify", "certify changed without its version going up.", {
  list: signAll(makeList({ version: 2, entries: ENTRIES.slice(0, 3) })),
  state: firstResult.state,
  expect: { ok: false, error: "version-reused", role: "certify" },
});
add(
  "revocation-dropped",
  "A later list leaves out a compromise revocation. A compromise revocation is never taken back.",
  {
    list: signAll(makeList({ version: 4, revokeVersion: 3 })),
    state: revokedResult.state,
    expect: { ok: false, error: "revocation-dropped" },
  },
);
add(
  "revocation-dropped-malicious",
  "A later list keeps the compromise revocation but leaves out a malicious recall. A malicious recall is never taken back either.",
  {
    list: signAll(
      makeList({
        version: 4,
        revokeVersion: 3,
        revocations: REVOCATIONS.filter(
          (entry) => entry.reason !== "malicious",
        ),
      }),
    ),
    state: revokedResult.state,
    expect: { ok: false, error: "revocation-dropped" },
  },
);
add(
  "revocation-dropped-malicious-made-policy",
  "A later list turns a malicious recall into a policy one, which could be overridden. That counts as taking it back.",
  {
    list: signAll(
      makeList({
        version: 4,
        revokeVersion: 3,
        revocations: REVOCATIONS.map((entry) =>
          entry.sha256 === MALICIOUS_KIT
            ? { ...entry, reason: "policy" }
            : entry,
        ),
      }),
    ),
    state: revokedResult.state,
    expect: { ok: false, error: "revocation-dropped" },
  },
);

// write

fs.rmSync(path.join(out, "vectors"), { recursive: true, force: true });
fs.mkdirSync(path.join(out, "vectors"), { recursive: true });
for (const [index, { name, vector }] of vectors.entries()) {
  const file = `${String(index + 1).padStart(2, "0")}-${name}.json`;
  fs.writeFileSync(
    path.join(out, "vectors", file),
    JSON.stringify(vector, null, 2) + "\n",
  );
}

const exampleRoot = rootOf(["exampleRoot"], 1, ["exampleRootNext"]);
const publicKeys = Object.fromEntries(
  Object.entries(keys).map(([name, { key, keyId: id }]) => [
    name,
    { key, keyId: id },
  ]),
);
fs.writeFileSync(
  path.join(out, "keys.json"),
  JSON.stringify(
    {
      testOnly: true,
      note: "Throwaway test keys made by scripts/make-trust-vectors.mjs. Their private halves were discarded. Never trust them outside tests.",
      exampleRoot,
      keys: publicKeys,
    },
    null,
    2,
  ) + "\n",
);

// the signed example list
const example = makeList({
  publisher: {
    name: "Example Organization",
    machineName: "example.org",
    url: "https://example.org/",
  },
  delegation: {
    keys: map("exampleOnline"),
    roles: {
      certify: { keys: [keys.exampleOnline.keyId], threshold: 1 },
      revoke: { keys: [keys.exampleOnline.keyId], threshold: 1 },
      timestamp: { keys: [keys.exampleOnline.keyId], threshold: 1 },
    },
  },
  entries: [
    {
      type: "kit-supplier",
      machineName: "kits.example.edu",
      definition: "https://kits.example.edu/.well-known/kit-supplier.json",
      sha256: KIT_SUPPLIER_SHA,
      keys: [keys.kitSupplier.key],
    },
    {
      type: "kit",
      supplier: "kits.example.edu",
      id: "intro-course",
      name: "Intro course",
      sha256: APPROVED_KIT,
    },
    {
      type: "waypoint-supplier",
      machineName: "sites.example.edu",
      definition:
        "https://sites.example.edu/.well-known/waypoint-supplier.json",
      keys: [keys.waypointSupplier.key],
    },
    {
      type: "waypoint",
      machineName: "sites.example.edu",
      definition: "https://sites.example.edu/.well-known/waypoint.json",
      sha256: CAMPUS_WAYPOINT_SHA,
    },
    {
      type: "waypoint",
      machineName: "lite.example.org",
      definition: "https://lite.example.org/.well-known/waypoint.json",
      sha256: LITE_WAYPOINT_SHA,
    },
    {
      type: "lab-supplier",
      machineName: "labs.example.edu",
      definition: "https://labs.example.edu/.well-known/lab-supplier.json",
      keys: [keys.labSupplier.key],
    },
  ],
  revocations: [
    { type: "kit", sha256: RECALLED_KIT, reason: "policy", note: "Recalled." },
    {
      type: "kit",
      sha256: MALICIOUS_KIT,
      reason: "malicious",
      note: "Known to be malicious.",
    },
  ],
});
example.issued = "2026-12-17T00:00:00Z";
example.expires = "2027-12-17T00:00:00Z";
example.root.expires = "2027-12-17T00:00:00Z";
for (const role of ["root", "revoke", "certify", "timestamp"]) {
  const name = role === "root" ? "exampleRoot" : "exampleOnline";
  sign(example, role, keys[name].privateKey);
}
const exampleOut = {
  $schema: "../../schemas/trust-list-2.schema.json",
  ...example,
};
if (!verify(exampleOut, { root: exampleRoot, now: example.issued }).ok) {
  throw new Error("the example list does not verify");
}
fs.writeFileSync(
  path.join(root, "examples/trust-lists/example-org.v2.json"),
  JSON.stringify(exampleOut, null, 2) + "\n",
);
// lists the schema or the check must reject, made from the example
const invalid = {
  "publisher-with-key": (list) => {
    list.publisher.key = keys.exampleOnline.key;
  },
  "supplier-without-keys": (list) => {
    delete list.certify.entries[0].keys;
  },
  "origins-on-waypoint-supplier": (list) => {
    list.certify.entries[2].origins = ["https://sites.example.edu"];
  },
  "compromise-on-supplier": (list) => {
    list.revoke.entries.push({
      type: "kit-supplier",
      machineName: "kits.example.edu",
      reason: "compromise",
    });
  },
  "kit-without-hash": (list) => {
    delete list.certify.entries[1].sha256;
  },
  "no-expires": (list) => {
    delete list.expires;
  },
  "changed-after-signing": (list) => {
    list.certify.entries[0].keys = [keys.attacker.key];
  },
  "lab-supplier-without-definition": (list) => {
    delete list.certify.entries[5].definition;
  },
  "malicious-on-supplier": (list) => {
    list.revoke.entries.push({
      type: "kit-supplier",
      machineName: "kits.example.edu",
      reason: "malicious",
    });
  },
  "malicious-on-key": (list) => {
    list.revoke.entries.push({
      type: "key",
      key: keys.kitSupplier.key,
      reason: "malicious",
    });
  },
};
for (const [name, change] of Object.entries(invalid)) {
  const list = clone(exampleOut);
  list.$schema = "../../schemas/trust-list-2.schema.json";
  change(list);
  fs.writeFileSync(
    path.join(root, `tests/invalid/trust-list-2.${name}.json`),
    JSON.stringify(list, null, 2) + "\n",
  );
}
console.log(
  `Wrote ${vectors.length} vectors, keys.json, the example list and ${Object.keys(invalid).length} invalid lists`,
);
