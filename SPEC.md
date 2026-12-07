# Waypoint spec, version 1

A **Waypoint** is a place a HAX site can go: somewhere that signs people in, stores a copy, publishes the site live, or some mix of those. GitHub, Google Drive, Surge, a HAXcms install, a campus static host and "this computer" are all Waypoints. This spec is the contract between a HAX Workbench (the site dashboard in make.hax.cloud, HAXcms desktop, HAXiam or any HAXcms install) and the places it sends sites, so anyone can run their own Waypoint and any HAX can connect to it.

The words **must**, **must not**, **should** and **may** are used as in RFC 2119.

## The story and the words

HAX tells the story as a build that scales from a model rocket kit to a space agency:

| Word          | Who sees it           | Meaning                                                                                            |
| ------------- | --------------------- | -------------------------------------------------------------------------------------------------- |
| **Kit**       | People                | A starting point with all the parts and instructions.                                              |
| **Workbench** | People                | Where a site is assembled. Portable: the browser, desktop or a server.                             |
| **Beam**      | People and developers | Send an exact copy somewhere, to store it or keep working on it there. Goes both ways.             |
| **Launch**    | People                | Go live. The button for every destination that publishes reads **Launch**.                         |
| **Waypoint**  | Developers            | A destination that follows this spec. Interfaces don't need to say "Waypoint"; "Publish to" works. |
| **Broadcast** | Developers            | The capability name for publishing live. People see it as Launch.                                  |

## Two kinds of Waypoint

- **Native.** The Waypoint speaks the HTTP API in this spec, so any Workbench can use it with no code of its own for that provider. A campus static host or a hosted HAXcms is native. A provider with its own API (Surge, GitHub, Google Drive) becomes native through a **bridge**: a small relay that answers this spec's API and calls the provider's. Its definition names the provider as `owner` and declares who runs the relay in `bridge`, so people see that their site passes through it. HAX runs bridges on the Make deployment; anyone can run their own.
- **Adapter.** A HAX client carries its own code for the place, and a definition with `"kind": "adapter"` and an `adapter` name describes it. Adapters are for places with no web address to call, such as this computer, and for providers not yet bridged. An adapter lists no `connect`, `endpoints` or `bridge`, and can only be added to HAX itself.

## The definition

Every Waypoint has one definition, validated by [`schemas/waypoint.schema.json`](schemas/waypoint.schema.json). Examples are in [`examples/definitions/`](examples/definitions/).

| Field             | Required                  | What it holds                                                                                                                                                                                                  |
| ----------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `waypoint`        | Yes                       | The spec's major version, `1`.                                                                                                                                                                                 |
| `kind`, `adapter` | `adapter` for adapters    | `native` (default) or `adapter`, and the adapter's name.                                                                                                                                                       |
| `identity`        | Yes                       | `name` (shown to people), `machineName` (stable id, usually the domain), `owner` (who runs it), and optionally `description`, `icon`, `author` (who wrote the definition), `url`, `terms`, `privacy`, `plans`. |
| `bridge`          | Bridged Waypoints         | `operator` (who runs the relay between HAX and the provider), and optionally its `url` and `privacy` policy.                                                                                                   |
| `build`           | No                        | How the host builds sites: `isolated` (true or false). See [Build isolation](#build-isolation).                                                                                                                |
| `capabilities`    | Yes                       | What it can do. See [Capabilities](#capabilities).                                                                                                                                                             |
| `limits`          | No                        | What anyone gets without signing in: `tier`, `siteBytes`, `fileBytes`, `pages`, `sites`. `null` means no limit or not stated.                                                                                  |
| `dataLocation`    | Yes                       | Where data is stored: ISO 3166-1 country codes, `EU`, `device` or `unknown`.                                                                                                                                   |
| `visitorTracking` | Yes                       | `tracks` (true or false) and, when true, `kinds` (`analytics`, `cookies`, `access-logs`).                                                                                                                      |
| `cost`            | Yes                       | `free`, `free-with-upgrades` or `paid`. Never a price.                                                                                                                                                         |
| `status`          | Native                    | `health` (URL, required) and `page` (status page URL or null).                                                                                                                                                 |
| `connect`         | Native with OAuth sign-in | `authorize`, `token`, `capabilities` (required), `account`, `sites`.                                                                                                                                           |
| `endpoints`       | Native                    | `site`, `jobs` (required); `beams`, `beam`, `broadcast`, `preview`, `cancel` as capabilities need them. Templates may use `{name}`, `{id}` and `{beam}`.                                                       |

A native Waypoint **must** serve its definition over https. A host that is one Waypoint serves it at `/.well-known/waypoint.json`; a bridge serving several serves each at its own address (for example `/api/waypoints/surge`). Definitions are served (plain http only on `localhost`, `127.0.0.1` or `*.localhost`), as `application/json`, with `Access-Control-Allow-Origin: *`. The `.json` on the well-known address is deliberate: static hosts such as GitHub Pages pick the content type from the extension and can't set headers, so a definition with no extension would be served as a download. Every URL in `connect`, `status` and `endpoints` **must** be on the same origin as the definition, so a definition can't send a person's site or sign-in somewhere else.

## Capabilities

Each capability is an object with `available` and, where it applies, its parameters. Interfaces show the available ones as a small row of icons when people pick or connect a Waypoint.

| Capability         | Parameters                                            | Meaning                                                                                                                                                                        |
| ------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `authenticate`     | `methods`: `oauth2-pkce`, `token`, `provider`         | Sign in with this provider. `oauth2-pkce` is the native connect flow below; `token` is a token from the provider; `provider` is the provider's own sign-in through an adapter. |
| `beam`             | `versioned`                                           | Store a copy that can be pulled back to a Workbench. `versioned` means earlier copies are kept too.                                                                            |
| `broadcast`        |                                                       | Publish the site live.                                                                                                                                                         |
| `preview`          |                                                       | Optional and uncommon: a private copy running on this host before launch, for hosts whose environment differs from the Workbench.                                              |
| `privateBroadcast` | `methods`: `password`, `identity-provider`, `network` | Publish to a restricted audience, and how the host restricts it.                                                                                                               |
| `liveRuntime`      | `runtimes`: `nodejs`, `php`                           | Runs live code and plugins, not only static files.                                                                                                                             |
| `addresses`        | `modes`: see below                                    | How a launched site gets its address.                                                                                                                                          |
| `takeDown`         | `level`: `self-serve`, `by-request`, `permanent`      | Who can take a launched site down.                                                                                                                                             |

Rules:

- **Beam means pull-back.** A Waypoint that declares `beam` **must** be able to hand any stored copy back to a Workbench. Retrieving is not a separate capability. A host that keeps what it built from only for its own rollback, and can't return it, declares `beam: { "available": false }`; with `broadcast` available it is a valid launch-only Waypoint.
- **Importing from a public URL is an import, not a Waypoint capability.**
- **Launching needs an address and a take-down level.** When `broadcast` is available, `addresses` and `takeDown` are required. When it isn't, `addresses`, `takeDown`, and an available `preview`, `privateBroadcast` or `liveRuntime` **must not** be declared.
- **Preview has its own endpoint.** When `preview` is available, `endpoints.preview` is required; when it isn't, it **must not** be listed.
- **Live runtime names its runtimes.** A Workbench **must not** send a site whose plugins need a runtime the Waypoint doesn't list. A Waypoint with `liveRuntime` is in the higher security tier: it runs code that came with the site.
- **Everyday staging is a shared Workbench,** a private space where a group works on a site before launching it. `preview` is only for hosts that can't be represented by a Workbench.

Address modes:

| Mode               | What it means                                    | Example             |
| ------------------ | ------------------------------------------------ | ------------------- |
| `generated`        | The host assigns the address                     | GitHub Pages        |
| `requested-name`   | You ask for a name; you get it only if it's free | Surge               |
| `namespaced-name`  | You pick the name, scoped under your account     | HAXiam              |
| `issued-subdomain` | The host creates a subdomain for you on request  | Managed hosts       |
| `own-domain`       | You connect a domain you bought                  | GitHub Pages, Surge |

Take-down levels, shown on the launch screen before launching:

| Level        | Meaning                                                             | Example                                    |
| ------------ | ------------------------------------------------------------------- | ------------------------------------------ |
| `self-serve` | The person removes it from HAX                                      | GitHub Pages, Surge, HAXiam                |
| `by-request` | Someone else controls it: an admin, a workflow or agents            | Internal production hosts run by pipelines |
| `permanent`  | Nobody can guarantee removal; copies stay wherever others keep them | Peer-to-peer hosts like IPFS               |

Copies outside any host's control, like caches and web archives, are a caveat at every level.

## Limits, tiers and the capabilities check

A Waypoint is one entry even when its provider has several tiers. The definition's `limits` and `capabilities` are the baseline anyone gets without signing in. After sign-in, a Workbench calls `GET connect.capabilities`, which answers with the account's tier, its limits and any capabilities that differ ([`schemas/capabilities-check.schema.json`](schemas/capabilities-check.schema.json)). Fields in the answer replace the baseline for that account; fields left out keep it. When an account upgrades, the next check reports it, with no change in HAX.

A Workbench **should** check a site against the account's limits before sending it, and warn rather than send a site that's over. Interfaces show a tier's name and what it can do, never its price.

## Trust

hax.cloud is not the only authority. A **trust list** ([`schemas/trust-list.schema.json`](schemas/trust-list.schema.json)) is a signed list of Waypoints its publisher certifies, and each HAX install chooses which lists it trusts.

| Where the Waypoint is listed  | Shown as                                          |
| ----------------------------- | ------------------------------------------------- |
| On the hax.cloud list         | Certified by hax.cloud                            |
| On an organization's list     | Certified for that organization's people          |
| On no list the install trusts | A warning before connecting, with no extra limits |

- Each entry names a Waypoint's `machineName`, where its definition is served, and the `sha256` of the definition: SHA-256, in hex, of the definition's RFC 8785 canonical JSON with any top-level `$schema` member left out. A definition that changes is no longer certified until the list is reissued.
- `signature` is Ed25519 over the RFC 8785 canonical JSON of the list without its `signature` (and `$schema`) members, base64url encoded. `publisher.key` is the raw 32-byte public key, base64url encoded. A Workbench **must** verify the signature with the key it was configured with for that list, not only the key inside the list.
- A list past its `expires` time **must** be treated as untrusted.
- The hax.cloud list is approval-only. Anyone can still run their own Waypoint, or their own edition of hax.cloud with its own list, and connect to it.

### Supported Waypoints

A Workbench builds its "Publish to" list from the definitions named in the trust lists it trusts, plus any Waypoint a person connects by its address. Make (browser.hax.cloud) loads the hax.cloud list, so adding a Waypoint there, Surge through HAX's bridge included, makes it available in Make with no change to Make's code. Each definition is fetched from the entry's `definition` address and used only if its hash matches the entry.

`scripts/sign-trust-list.mjs` signs a list; `scripts/canonical.mjs` has the canonicalization, hashing and verification.

## Data location, visitor tracking, cost and status

- **Data location.** An institution can require a location (for example EU-only hosting). Waypoints that don't match are flagged or hidden for its people. `unknown` never matches a requirement.
- **Visitor tracking.** When `tracks` is true, HAX can add a consent notice to sites launched there.
- **Cost.** Shown as a badge linking to `identity.plans`.
- **Platform release.** The health answer **may** carry `release`, the HAX platform release the host builds and serves sites with, in the same form as a job's `result.release` (for example `26.12.0`). A Workbench **should** warn before launching a site made on a newer release than the host's. It is in the health answer and not the definition on purpose: a trust list pins the definition's hash, and a host upgrades its release far more often than it changes what it is, so a release in the definition would end its certification at every upgrade. A host that uses different releases for different sites leaves it out.
- **Status.** A Workbench calls `status.health` before a launch and stops with a plain message when the answer isn't 200. The body follows [`schemas/health.schema.json`](schemas/health.schema.json).

## Build isolation

`build` says how a native host turns an archive into a site. It is the host's own claim, like `dataLocation`.

- **`isolated: true`** means every build runs in a throwaway environment, separate from the process that serves sites and from the host's other builds, with no network access except fetching the site's own declared source (for example, a git repository it was told to build). The environment is discarded after the build.
- **`isolated: false`** means builds run in the host's own process or a shared environment. A HAXcms that becomes a Waypoint by turning on a plugin is usually this.
- **Left out** says nothing either way. A Workbench shows nothing for it.

Isolation is about building. It does not change the security invariants, which every native Waypoint keeps either way, and it is not `liveRuntime`, which is about code that runs after launch.

Because a trust list certifies the hash of the whole definition, a list that certifies a host certifies its `build` claim too, and a host that changes it is no longer certified until the list is reissued. An institution can require isolated builds as policy for its people, the same way it can require a data location: hosts that don't declare `isolated: true` are flagged or hidden for them. Adapters build on the person's own device or at the provider, and list no `build`.

## The HTTP API (native Waypoints)

All requests and responses are JSON except site archives. Errors use a 4xx or 5xx status and a body of `{ "error": "<plain-language reason>" }` a person can read.

### Connecting

OAuth 2.0 authorization code with PKCE (`S256`), as a public client with no secret:

1. The Workbench opens `connect.authorize` in a window with `response_type=code`, `redirect_uri`, `state`, `code_challenge` and `code_challenge_method=S256`. The person signs in there and allows it, or declines (`error=access_denied`).
2. The Workbench sends `POST connect.token` with `grant_type=authorization_code`, `code`, `code_verifier` and `redirect_uri`, and gets back `access_token`, `token_type: "Bearer"` and `expires_in`.
3. Later calls carry `Authorization: Bearer <access_token>`.

**Workbenches with no web origin.** A terminal (the `hax` CLI) or a desktop app has no web page for the approval to come back to. It uses a loopback redirect ([RFC 8252, section 7.3](https://www.rfc-editor.org/rfc/rfc8252#section-7.3)): `http://127.0.0.1:<port>/<path>` or `http://[::1]:<port>/<path>`, on a port it opens for this one sign-in. The rules for it:

- A native Waypoint **should** accept a loopback `redirect_uri` on any port and path. It **must not** accept the name `localhost` in its place, nor any other plain-http address.
- A pass issued through a loopback redirect is a **terminal pass**. It works only on requests that carry no `Origin` header, so a web page can never use it. A pass issued to a web origin keeps working only from that origin.
- A host that doesn't offer terminal sign-in refuses a loopback `redirect_uri` with `error=invalid_request` and a plain-language `error_description`. People can still use a pass the host gives them another way.

### Calls

| Call                       | Request                                                         | Answer                                                                  |
| -------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `GET connect.capabilities` |                                                                 | [capabilities check](schemas/capabilities-check.schema.json)            |
| `GET connect.account`      |                                                                 | [account](schemas/account.schema.json): the account's sites             |
| `POST connect.sites`       | `{ "name": "<site>" }` to set a name aside                      | 202 and a [job](schemas/job.schema.json) of kind `reserve`              |
| `GET endpoints.site`       |                                                                 | [site](schemas/site.schema.json): its status and address                |
| `DELETE endpoints.site`    | Only when `takeDown.level` is `self-serve`                      | 202 and a job of kind `take-down`                                       |
| `POST endpoints.beams`     | A site archive                                                  | 202 and a job of kind `beam`; its result names the stored copy (`beam`) |
| `GET endpoints.beams`      |                                                                 | [stored copies](schemas/beams.schema.json), newest first                |
| `GET endpoints.beam`       |                                                                 | The stored copy as a site archive                                       |
| `POST endpoints.broadcast` | A site archive, or `{ "beam": "<id>" }` to launch a stored copy | 202 and a job of kind `broadcast`; its result has the site's `url`      |
| `POST endpoints.preview`   | An archive, or `{ "beam": "<id>" }` for a stored copy           | 202 and a job of kind `preview`; its result has `url` and `expires`     |
| `GET endpoints.jobs`       |                                                                 | The job                                                                 |
| `POST endpoints.cancel`    |                                                                 | The job, `cancelled` once it stops                                      |

- A **site archive** is a gzip-compressed tar (`Content-Type: application/gzip`) of a HAX site folder, with `site.json` at its root.
- `POST` calls that send a site **should** carry an `Idempotency-Key` header; a host **must** treat a repeated key for the same account as the same request.
- A **preview** address is private: the host **must not** list it or let it be indexed, and it stops working at `expires`. It either carries an unguessable part or needs the person's sign-in. A preview never changes what is live.
- **Jobs** move through `queued`, `working`, then `done`, `failed` or `cancelled`. `step` is a plain-language line for what the host is doing now and `progress` lists the steps so far. A `failed` job has an `error` a person can read; a `done` job has a `result`.
- A job **may** also say how far it is, so a Workbench can show it alongside its own jobs:
  - `steps` names the steps this kind of job goes through on this host, in order. A `progress` line that matches one of them shows how far the job is ("step 2 of 5"). Other `progress` lines are allowed.
  - `done` and `total` count the current step's work when the host can count it, such as pages built. `total` is never less than `done`, and is `null` or left out when not known.
  - `created` is when the job was made and `finished` when it ended (`null` until then), both as RFC 3339 times.

  Job kinds stay the ones listed here. A Workbench that has its own jobs (downloads, PDFs) keeps those kinds to itself.

## Security invariants

What every native Waypoint keeps true:

- **Only listed websites are answered.** The API (everything but the definition and health check) answers only origins its operator allowed, or a request with no `Origin` that carries a terminal pass. The approval page refuses a `redirect_uri` on any origin but those and a loopback address (see [Connecting](#connecting)).
- **No secrets in the Workbench.** Sign-in is PKCE with no client secret. Access tokens are short-lived (minutes, not days), and only work from the origin they were issued to; a terminal pass only works without one. The Workbench holds them in memory only: never stored, never logged.
- **One origin.** Every URL a definition lists is on the definition's own origin.
- **Nothing is served as it arrived.** Every archive is checked against the HAX site schema (JSON Outline Schema) and sanitized before it is stored or built, custom themes included. Limits are enforced by the host, not only checked by the Workbench.
- **Live code is a higher tier.** A host with `liveRuntime` runs code that came with a site and **must** isolate each site from the others and from the host.

## Versioning

`waypoint` is the spec's major version. Within a major version, changes only add optional fields or new enum values; a Workbench **must** ignore what it doesn't recognize in responses. A change that would invalidate existing definitions is a new major version.

## Kits and Kit suppliers are a separate contract

Waypoints are where a site goes. A **Kit** is where a site starts, and a **Kit supplier** is a service that makes them, such as the GeoCities Generator (https://geocities-generator.net/). A supplier is not a Waypoint: it hands a finished site to a Workbench through the Open in HAX handoff (https://github.com/haxtheweb/issues/issues/3405), or ships a file Kit as a plugin of `kind: pack` (https://github.com/haxtheweb/haxcms-plugins). Secure channels for supplier Kits are tracked in https://github.com/haxtheweb/issues/issues/3449.

## Running your own Waypoint

Serve a definition that validates against [`schemas/waypoint.schema.json`](schemas/waypoint.schema.json) at `/.well-known/waypoint.json`, answer the calls your capabilities need, and keep the security invariants. [`examples/definitions/sample-campus.json`](examples/definitions/sample-campus.json) is a launch-only static host and [`examples/definitions/hax-lite.json`](examples/definitions/hax-lite.json) a hosted HAXcms with a live runtime. To check it, run the conformance suite in [`tests/conformance/`](tests/conformance/) against it: `npm run conformance -- --url https://<your host>`. To be listed on hax.cloud or an organization's list, ask that list's publisher to certify it.
