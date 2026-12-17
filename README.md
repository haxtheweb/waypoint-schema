# waypoint-schema

[![Project Status: Active – The project has reached a stable, usable state and is being actively developed.](https://www.repostatus.org/badges/latest/active.svg)](https://www.repostatus.org/#active)
[![CI](https://github.com/haxtheweb/waypoint-schema/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/haxtheweb/waypoint-schema/actions/workflows/ci.yml?query=branch%3Amain)
[![Published on npm](https://img.shields.io/npm/v/@haxtheweb/waypoint-schema?style=flat)](https://www.npmjs.com/package/@haxtheweb/waypoint-schema)
[![License](https://img.shields.io/github/license/haxtheweb/waypoint-schema)](https://github.com/haxtheweb/waypoint-schema/blob/main/LICENSE)

The Waypoint spec, its JSON schemas and example definitions. A Waypoint is any place a HAX site can go: somewhere that signs people in, stores a copy, or publishes the site live. GitHub, Google Drive, Surge, a HAXcms install, a campus host and "this computer" are all Waypoints, and a Waypoint supplier is whoever offers one or more of them. With this spec anyone can run their own, and any HAX can connect to it.

- **[SPEC.md](SPEC.md)**: the spec, version 1.
- **[schemas/](schemas/)**: JSON Schema (2020-12) for the supplier file served at `/.well-known/waypoint-supplier.json`, each Waypoint definition in it, every API response, and trust lists (versions 1 and 2).
- **[examples/](examples/)**: definitions (a launch-only campus host, a hosted HAXcms, Surge through HAX's bridge, GitHub, Google Drive, this computer), API responses and signed trust lists (versions 1 and 2, signed with throwaway keys).
- **[tests/invalid/](tests/invalid/)**: definitions and responses the schemas must reject.
- **[tests/trust-vectors/](tests/trust-vectors/)**: trust list version 2 test vectors, the same in kit-schema and waypoint-schema, for the Node and PHP backends and Make to check against. [`tests/trust-shared.sha256`](tests/trust-shared.sha256) lists every shared file with its SHA-256, and `npm test` fails when a copy drifts.
- **[tests/conformance/](tests/conformance/)**: a suite that checks a live Waypoint over HTTP (`npm run conformance -- --url https://<host>`).

## The short version

A Waypoint declares what it can do, and HAX shows that as a row of capability icons when someone picks where to send a site:

| Waypoint             | Sign in | Store a copy (beam) | Publish (launch) |
| -------------------- | ------- | ------------------- | ---------------- |
| GitHub               | Yes     | Yes, with history   | Yes, on Pages    |
| Google Drive         | Yes     | Yes, with versions  | No               |
| Surge (bridged)      | Yes     | No                  | Yes              |
| This computer        | No      | Yes                 | No               |
| A hosted HAXcms      | Yes     | Yes, with history   | Yes, live code   |
| A campus static host | Yes     | No                  | Yes              |

It also declares how a site gets its address, who can take it down, its limits (checked live per account after sign-in), where it stores data, whether it tracks visitors, its cost level and a health check. Trust lists, signed by hax.cloud or by an organization, say which Waypoints are certified.

People don't need to see the word "Waypoint": they pick a destination under "Publish to" and press **Launch**.

## Check a definition

```bash
npm install
npm test
```

`npm test` validates every example and checks every trust-list signature, and makes sure everything in `tests/invalid/` is rejected.

To check your own definition or supplier file, run the `waypoint-validate` bin:

```bash
npx -p @haxtheweb/waypoint-schema waypoint-validate .well-known/waypoint-supplier.json
npx -p @haxtheweb/waypoint-schema waypoint-validate --json .well-known/waypoint.json
```

It picks the schema from the file's version field (`waypointSupplier` or `waypoint`), and for a supplier file also checks the rules a schema can't express: unique ids, every URL on one origin, one sign-in for all its Waypoints. These are the same checks `npm test` runs on the examples (`scripts/validate.mjs`). It reads files as data and fetches nothing. It prints `PASS` or `FAIL` for each file, or with `--json` the same shape as the other HAX validators (`[{ file, kind, errors: [{ path, message }], warnings }]`), and exits 1 when a file fails. To check a live Waypoint over HTTP, use the conformance suite in [`tests/conformance/`](tests/conformance/) (`npm run conformance -- --url https://<host>`).

## Sign a trust list

```bash
openssl genpkey -algorithm ed25519 -out key.pem
node scripts/sign-trust-list.mjs my-list.json key.pem sites.example.edu=path/to/definition.json
```

For a version 1 list this sets the publisher key, refreshes each named entry's hash and signs the list. For a version 2 list it signs the roles the key holds: `--role root` for the offline root, and by default `certify`, `revoke` and `timestamp` for the online key. Keep `key.pem` out of the repository. The example lists in `examples/trust-lists/` were signed with throwaway keys.

## Install and releases

```bash
npm install @haxtheweb/waypoint-schema
```

The package carries the schemas in `schemas/`, the examples in `examples/`, SPEC.md, the `waypoint-validate` bin, and `scripts/canonical.mjs` for checking a definition's hash against a trust list. It is versioned with the rest of the HAX ecosystem and published by the ubiquity release (`scripts/ubiquity-push.sh` in [haxtheweb/webcomponents](https://github.com/haxtheweb/webcomponents)), which runs `commit-and-tag-version --release-as <ecosystem version>`, pushes the tag and runs `npm publish`. To cut a release of just this package, run `npm run release`.

## Related

- Design and decisions: https://github.com/haxtheweb/issues/issues/3422
- Waypoint services in the browser (Box, Google Drive, GitLab, AT Protocol): https://github.com/haxtheweb/issues/issues/3359
- Plugin spec (Kits are plugins of `kind: pack`): https://github.com/haxtheweb/haxcms-plugins

## License

Apache-2.0. See [LICENSE](LICENSE).
