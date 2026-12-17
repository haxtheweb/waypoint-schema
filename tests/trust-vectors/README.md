# Trust list version 2 test vectors

The same folder is in https://github.com/haxtheweb/kit-schema and https://github.com/haxtheweb/waypoint-schema. Every implementation of the trust list check (the Node and PHP backends, Make) must give the answers these files expect. See SPEC.md, Trust.

Each file in `vectors/` holds:

- `list`: the trust list;
- `root`: the root the install holds (`keys`, `threshold`, `next`);
- `state`: what the install kept from the last list it accepted, or `null`;
- `now`: the time to check at;
- `expect`: `ok`, and for a refused list `error` (and `role` for `bad-signature`, `rollback` and `version-reused`). For an accepted list, also `tookOver`, the `root` to keep, the `state` to keep, and `queries`: what each thing shows as (`blocked`, `revoked`, `key-mismatch`, `hax-approved`, `certified`, `not-listed`).

**Test only.** Every key here was made by `scripts/make-trust-vectors.mjs` for these tests and its private half was thrown away. `keys.json` lists the public keys and is marked `testOnly`. Never trust these keys anywhere else.

`npm run trust-vectors` makes them again with new keys; copy the folder, `examples/trust-lists/example-org.v2.json` and `tests/invalid/trust-list-2.*` to the other repo afterwards. `vectors.test.js` runs them through `scripts/verify-trust-list.mjs`, and `trust-list-fuzz.test.js` holds property tests (`npm run test:fuzz` hunts with a random seed).
