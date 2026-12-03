// Signs a trust list in place with an Ed25519 private key (PEM, PKCS #8),
// after setting the publisher key from it and refreshing each entry's hash
// from a local definition file when one is given.
//
//   node scripts/sign-trust-list.mjs <list.json> <private-key.pem> [machineName=definition.json ...]
//
// Make a key with: openssl genpkey -algorithm ed25519 -out key.pem
// Keep the private key out of the repository.
import crypto from "node:crypto";
import fs from "node:fs";
import { definitionHash, trustListPayload } from "./canonical.mjs";

const [listPath, keyPath, ...pairs] = process.argv.slice(2);
if (!listPath || !keyPath) {
  console.error(
    "Usage: node scripts/sign-trust-list.mjs <list.json> <private-key.pem> [machineName=definition.json ...]",
  );
  process.exit(2);
}
const list = JSON.parse(fs.readFileSync(listPath, "utf8"));
const privateKey = crypto.createPrivateKey(fs.readFileSync(keyPath));
list.publisher.key = crypto
  .createPublicKey(privateKey)
  .export({ format: "jwk" }).x;
for (const pair of pairs) {
  const at = pair.indexOf("=");
  const machineName = pair.slice(0, at);
  const definition = JSON.parse(fs.readFileSync(pair.slice(at + 1), "utf8"));
  const entry = list.entries.find((item) => item.machineName === machineName);
  if (!entry) {
    console.error(`No entry for ${machineName} in ${listPath}`);
    process.exit(1);
  }
  entry.sha256 = definitionHash(definition);
}
list.signature = crypto
  .sign(null, trustListPayload(list), privateKey)
  .toString("base64url");
fs.writeFileSync(listPath, JSON.stringify(list, null, 2) + "\n");
console.log(`Signed ${listPath} (${list.entries.length} entries)`);
