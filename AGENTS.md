# Rules for working in waypoint-schema

- **The schemas are the contract.** Any change to a schema comes with matching changes to SPEC.md, the examples and, where it adds a rule, a fixture in `tests/invalid/` that the rule rejects.
- **Version 1 only grows.** Within `waypoint: 1`, add optional fields or enum values only. Anything that would make an existing valid definition invalid is a new major version and needs sign-off on https://github.com/haxtheweb/issues/issues/3422.
- **Keep the words straight.** People see Kit, Workbench, beam and Launch. "Waypoint" and "broadcast" are developer words; don't write them into interface text examples.
- **No prices, ever.** Cost is a level (`free`, `free-with-upgrades`, `paid`) with a link to the provider's plans page.
- **Example facts must be checkable.** Provider names, links and limits in `examples/definitions/` come from the provider's own pages; use `null` when it isn't known.
- **Never commit a private key.** Re-sign `examples/trust-lists/example-org.json` with a new throwaway key whenever the example definitions it lists change (`npm test` fails on a stale hash).
- **Trust list version 2 is shared.** `schemas/trust-list-2.schema.json`, `scripts/verify-trust-list.mjs`, `scripts/make-trust-vectors.mjs`, `scripts/sign-trust-list.mjs`, `scripts/trust-shared.mjs`, `tests/trust-vectors/`, `tests/_helpers/fuzz-config.mjs`, `examples/trust-lists/example-org.v2.json` and `tests/invalid/trust-list-2.*` are the same files in kit-schema and waypoint-schema, listed with their SHA-256 in `tests/trust-shared.sha256` (the same manifest in both). Change them in both, in step, with the same manifest: `npm run trust-shared` writes it, and `npm test` fails when a file doesn't match. `npm run trust-vectors` makes the vectors and the v2 example again with new throwaway keys (run it when a definition the v2 example pins changes).
- **Security text states invariants,** the rules the code keeps, not a history of findings.
- **Issues go to** https://github.com/haxtheweb/issues (prefix titles with `[waypoint]`).
- Before a PR: `npm test` and `npm run lint` must pass.
