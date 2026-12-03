// RFC 8785 (JSON Canonicalization Scheme) for the JSON this repo uses, and
// the two values built on it: a definition's certification hash and the
// bytes a trust list's signature covers.
import crypto from "node:crypto";

export function canonicalize(value) {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw new TypeError("JSON numbers must be finite");
    }
    // ECMAScript number and string serialization is what RFC 8785 requires.
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalize).join(",") + "]";
  }
  // RFC 8785 sorts member names by their UTF-16 code units, which is what
  // the default string comparison does.
  const keys = Object.keys(value).sort();
  return (
    "{" +
    keys
      .map((key) => JSON.stringify(key) + ":" + canonicalize(value[key]))
      .join(",") +
    "}"
  );
}

// A definition's certification hash: SHA-256 (hex) of its canonical JSON,
// with a top-level "$schema" member left out so an editor hint never
// changes what was certified.
export function definitionHash(definition) {
  const { $schema, ...rest } = definition;
  return crypto
    .createHash("sha256")
    .update(canonicalize(rest), "utf8")
    .digest("hex");
}

// What a trust list's signature covers: its canonical JSON without the
// "signature" member (and without "$schema").
export function trustListPayload(list) {
  const { signature, $schema, ...rest } = list;
  return Buffer.from(canonicalize(rest), "utf8");
}

export function verifyTrustList(list) {
  const key = crypto.createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: list.publisher.key },
    format: "jwk",
  });
  return crypto.verify(
    null,
    trustListPayload(list),
    key,
    Buffer.from(list.signature, "base64url"),
  );
}
