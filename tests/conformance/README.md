# Conformance suite

Checks a live native Waypoint against [SPEC.md](../../SPEC.md) over HTTP. Any Waypoint host can run it: HAXcms's `waypoint-host` plugin in Node and in PHP are meant to pass the same cases, and so is the `hax` CLI once the client half of this suite exists.

```bash
npm install
npm run conformance -- --url https://sites.example.edu \
  --site my-site --token "$WAYPOINT_TOKEN"
```

| Option                   | What it is for                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| `--url`                  | The Waypoint's origin. The definition is read from `/.well-known/waypoint.json`.                   |
| `--definition`           | A bridge's definition address, when it isn't the well-known one.                                   |
| `--token`, `--site`      | A token that may launch that site, for the broadcast cases. Also read from `WAYPOINT_TOKEN`.       |
| `--connect-token`        | A connected account's access token, for the capabilities check. Also `WAYPOINT_CONNECT_TOKEN`.     |
| `--origin`               | Sent as `Origin`, for hosts that only answer the websites their operator listed.                   |
| `--allow-http-localhost` | Test a Waypoint on this computer over plain http (`localhost`, `127.0.0.1` or `*.localhost` only). |
| `--timeout`              | Seconds to follow a job before failing (default 120).                                              |

The broadcast cases launch a one-page site from [`fixtures/site/`](fixtures/site/), so point `--site` at a site you can relaunch. A case that needs something you didn't give is skipped and says what it needs; it never counts as a pass. The command exits non-zero when any case fails.

The cases and what they expect are in [`cases.json`](cases.json); [`conformance.mjs`](conformance.mjs) holds the check for each. `npm test` tests the runner itself against a fake Waypoint on this computer, never a real host.

## Cases

| Case                      | Checks                                                                                             |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| `definition.served`       | Served at `/.well-known/waypoint.json` as `application/json` with `Access-Control-Allow-Origin: *` |
| `definition.valid`        | Valid against `schemas/waypoint.schema.json`                                                       |
| `definition.https`        | Every URL is https, plain http only on this computer                                               |
| `definition.same-origin`  | Every URL in `connect`, `status` and `endpoints` is on the definition's origin                     |
| `health.answers`          | `status.health` answers 200 with a health body                                                     |
| `capabilities.consistent` | Capabilities match the endpoints and `connect` listed                                              |
| `capabilities.check`      | `GET connect.capabilities` answers a capabilities check                                            |
| `errors.readable`         | An unknown job answers 4xx with `{ "error": "<reason>" }`                                          |
| `broadcast.accepted`      | A site archive with an `Idempotency-Key` answers 202 and a `broadcast` job                         |
| `broadcast.idempotent`    | The same key answers the same job                                                                  |
| `broadcast.job-states`    | Each job answer is valid, and its state only moves forward to an end                               |
| `broadcast.launched`      | The job ends `done` with the site's `url` in its result                                            |
| `cancel.answers`          | Cancel answers the job, or a readable 4xx for a job that has ended                                 |
