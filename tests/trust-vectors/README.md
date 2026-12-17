# Trust list version 2 test vectors

The same folder is in https://github.com/haxtheweb/kit-schema and https://github.com/haxtheweb/waypoint-schema. Every implementation of the trust list check (the Node and PHP backends, Make) must give the answers these files expect. See SPEC.md, Trust.

Each file in `vectors/` holds:

- `list`: the trust list;
- `root`: the root the install holds (`keys`, `threshold`, `next`);
- `state`: what the install kept from the last list it accepted, or `null`. Besides each part's version and hash, it holds the keys revoked for compromise (`compromised`) and the hashes revoked as malicious (`malicious`, as `<type>:<sha256>`), which a later list can't drop;
- `now`: the time to check at;
- `expect`: `ok`, and for a refused list `error` (and `role` for `bad-signature`, `rollback` and `version-reused`). For an accepted list, also `tookOver`, the `root` to keep, the `state` to keep, and `queries`: what each thing shows as (`blocked`, `revoked`, `key-mismatch`, `hax-approved`, `certified`, `not-listed`).

**Test only.** Every key here was made by `scripts/make-trust-vectors.mjs` for these tests and its private half was thrown away. `keys.json` lists the public keys and is marked `testOnly`. Never trust these keys anywhere else.

`npm run trust-vectors` makes them again with new keys and rewrites `tests/trust-shared.sha256`, the manifest of every shared file with its SHA-256. Copy every file it lists, and the manifest, to the other repo afterwards; `shared-files.test.js` fails in a repo whose copy doesn't match it. `vectors.test.js` runs them through `scripts/verify-trust-list.mjs`, and `trust-list-fuzz.test.js` holds property tests (`npm run test:fuzz` hunts with a random seed).
