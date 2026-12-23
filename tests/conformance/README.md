# Conformance suite

Checks a live native Waypoint against [SPEC.md](../../SPEC.md) over HTTP. Any Waypoint host can run it: HAXcms's `waypoint-host` plugin in Node and in PHP are meant to pass the same cases, and so is the `hax` CLI once the client half of this suite exists.

```bash
npm install
npm run conformance -- --url https://sites.example.edu \
  --site my-site --token "$WAYPOINT_TOKEN"
```

| Option                   | What it is for                                                                                                                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--url`                  | The host's origin. The supplier file is read from `/.well-known/waypoint-supplier.json`, and the definition from `/.well-known/waypoint.json` (or, if the host serves none, the supplier file's first Waypoint). |
| `--waypoint`             | Test this Waypoint, by its `id` in the supplier file, instead of the one at `/.well-known/waypoint.json`.                                                                                                        |
| `--definition`           | A bridge's definition address, when it isn't the well-known one.                                                                                                                                                 |
| `--token`, `--site`      | A token that may launch that site, for the broadcast cases. Also read from `WAYPOINT_TOKEN`.                                                                                                                     |
| `--connect-token`        | A connected account's access token, for the capabilities check. Also `WAYPOINT_CONNECT_TOKEN`.                                                                                                                   |
| `--origin`               | Sent as `Origin`, for hosts that only answer the websites their operator listed.                                                                                                                                 |
| `--allow-http-localhost` | Test a Waypoint on this computer over plain http (`localhost`, `127.0.0.1` or `*.localhost` only).                                                                                                               |
| `--timeout`              | Seconds to follow a job before failing (default 120).                                                                                                                                                            |

The broadcast cases launch a one-page site from [`fixtures/site/`](fixtures/site/), so point `--site` at a site you can relaunch. A case that needs something you didn't give is skipped and says what it needs; it never counts as a pass. The command exits non-zero when any case fails.

The cases and what they expect are in [`cases.json`](cases.json); [`conformance.mjs`](conformance.mjs) holds the check for each. `npm test` tests the runner itself against a fake Waypoint on this computer, never a real host.

## Cases

| Case                          | Checks                                                                                                                |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `supplier.served`             | Served at `/.well-known/waypoint-supplier.json` as `application/json` with `Access-Control-Allow-Origin: *`           |
| `supplier.valid`              | Valid against `schemas/waypoint-supplier.schema.json`                                                                 |
| `supplier.names`              | Each Waypoint's `id` is unique                                                                                        |
| `supplier.one-origin`         | Every URL any Waypoint lists is on the supplier file's origin                                                         |
| `supplier.one-sign-in`        | Every Waypoint that signs in with `oauth2-pkce` lists the same `authorize` and `token`                                |
| `supplier.each-waypoint`      | Each Waypoint uses https and declares capabilities that match its endpoints                                           |
| `definition.served`           | Served at `/.well-known/waypoint.json` as `application/json` with `Access-Control-Allow-Origin: *`                    |
| `definition.valid`            | Valid against `schemas/waypoint.schema.json`                                                                          |
| `definition.https`            | Every URL is https, plain http only on this computer                                                                  |
| `definition.same-origin`      | Every URL in `connect`, `status` and `endpoints` is on the definition's origin                                        |
| `health.answers`              | `status.health` answers 200 with a health body                                                                        |
| `capabilities.consistent`     | Capabilities match the endpoints and `connect` listed                                                                 |
| `capabilities.check`          | `GET connect.capabilities` answers a capabilities check                                                               |
| `errors.readable`             | An unknown job answers 4xx with `{ "error": "<reason>" }`                                                             |
| `broadcast.accepted`          | A site archive with an `Idempotency-Key` answers 202 and a `broadcast` job                                            |
| `broadcast.idempotent`        | The same key answers the same job                                                                                     |
| `broadcast.job-states`        | Each job answer is valid, and its state only moves forward to an end                                                  |
| `broadcast.launched`          | The job ends `done` with the site's `url` in its result                                                               |
| `cancel.answers`              | Cancel answers the job, or a readable 4xx for a job that has ended                                                    |
| `plugins.header-allowed`      | A preflight for a launch allows `HAX-Plugins` (needs `--origin`)                                                      |
| `plugins.only-what-was-asked` | Asking for a plugin the host doesn't have still launches and is reported, and the archive's own list turns nothing on |

The two plugin cases run only on a host that lists `liveRuntime.plugins`. The second relaunches the site once more; it asks for a plugin that doesn't exist, so on a host that follows the spec it changes no plugin.
