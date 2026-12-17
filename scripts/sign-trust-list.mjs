// Signs a trust list in place with an Ed25519 private key (PEM, PKCS #8).
//
// Version 1 (trustList: 1), unchanged: sets the publisher key from the
// private key, pins an entry's hash from a local definition file when one is
// given, and signs the list.
//
//   node scripts/sign-trust-list.mjs <list.json> <private-key.pem> [machineName=definition.json ...]
//
// Version 2 (trustList: 2): signs the named roles with this key. The default
// is the online key's roles, certify, revoke and timestamp; the offline root
// signs with --role root, and the next key with --role takeover. Roles are
// signed in the order takeover, root, revoke, certify, timestamp, and a key
// that holds the timestamp role always re-signs the timestamp last. Set the
// versions by hand first: the version of each part you changed, and the
// list's, must go up. A machineName=definition.json pair pins that certify
// entry's hash.
//
//   node scripts/sign-trust-list.mjs <list.json> <private-key.pem> [--role certify,revoke,timestamp] [machineName=definition.json ...]
//
// Make a key with: openssl genpkey -algorithm ed25519 -out key.pem
// Keep the private key out of the repository.
import crypto from "node:crypto";
import fs from "node:fs";
import { definitionHash, trustListPayload } from "./canonical.mjs";
import { keyId, sign } from "./verify-trust-list.mjs";

const ORDER = ["takeover", "root", "revoke", "certify", "timestamp"];

const args = process.argv.slice(2);
const at = args.indexOf("--role");
const roles = at >= 0 ? args.splice(at, 2)[1].split(",") : null;
const [listPath, keyPath, ...pairs] = args;
if (!listPath || !keyPath) {
  console.error(
    "Usage: node scripts/sign-trust-list.mjs <list.json> <private-key.pem> [--role <roles>] [machineName=definition.json ...]",
  );
  process.exit(2);
}
const list = JSON.parse(fs.readFileSync(listPath, "utf8"));
const privateKey = crypto.createPrivateKey(fs.readFileSync(keyPath));
const publicKey = crypto
  .createPublicKey(privateKey)
  .export({ format: "jwk" }).x;
const entries = list.trustList === 2 ? list.certify.entries : list.entries;
for (const pair of pairs) {
  const split = pair.indexOf("=");
  const machineName = pair.slice(0, split);
  const definition = JSON.parse(fs.readFileSync(pair.slice(split + 1), "utf8"));
  const entry = entries.find((item) => item.machineName === machineName);
  if (!entry) {
    console.error(`No entry for ${machineName} in ${listPath}`);
    process.exit(1);
  }
  entry.sha256 = definitionHash(definition);
}

if (list.trustList === 2) {
  const wanted = new Set(roles || ["certify", "revoke", "timestamp"]);
  const unknown = [...wanted].filter((role) => !ORDER.includes(role));
  if (unknown.length) {
    console.error(`Unknown role: ${unknown.join(", ")}`);
    process.exit(2);
  }
  if (wanted.has("takeover") && !list.takeover) {
    console.error(`${listPath} has no takeover to sign`);
    process.exit(1);
  }
  // signing any part changes what the timestamp covers
  const holdsTimestamp = (list.root?.roles?.timestamp?.keys || []).includes(
    keyId(publicKey),
  );
  if (holdsTimestamp) wanted.add("timestamp");
  const signed = ORDER.filter((role) => wanted.has(role));
  for (const role of signed) sign(list, role, privateKey);
  fs.writeFileSync(listPath, JSON.stringify(list, null, 2) + "\n");
  console.log(`Signed ${listPath} as ${signed.join(", ")}`);
  if (!wanted.has("timestamp")) {
    console.log("The timestamp key must now re-sign the list.");
  }
} else {
  list.publisher.key = publicKey;
  list.signature = crypto
    .sign(null, trustListPayload(list), privateKey)
    .toString("base64url");
  fs.writeFileSync(listPath, JSON.stringify(list, null, 2) + "\n");
  console.log(`Signed ${listPath} (${list.entries.length} entries)`);
}
