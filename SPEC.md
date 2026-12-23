# Waypoint spec, version 1

A **Waypoint** is a place a HAX site can go: somewhere that signs people in, stores a copy, publishes the site live, or some mix of those. GitHub, Google Drive, Surge, a HAXcms install, a campus static host and "this computer" are all Waypoints. A **Waypoint supplier** is whoever offers them. One supplier can offer several Waypoints: a campus host might offer public, course-only and archive Waypoints, and GitHub through a bridge might offer a backup repository and GitHub Pages. This spec is the contract between a HAX Workbench (the site dashboard in make.hax.cloud, HAXcms desktop, HAXiam or any HAXcms install) and the places it sends sites, so anyone can run their own Waypoint and any HAX can connect to it.

The words **must**, **must not**, **should** and **may** are used as in RFC 2119.

## The story and the words

HAX tells the story as a build that scales from a model rocket kit to a space agency:

| Word                  | Who sees it           | Meaning                                                                                               |
| --------------------- | --------------------- | ----------------------------------------------------------------------------------------------------- |
| **Kit**               | People                | A starting point with all the parts and instructions.                                                 |
| **Workbench**         | People                | Where a site is assembled. Portable: the browser, desktop or a server.                                |
| **Beam**              | People and developers | Send an exact copy somewhere, to store it or keep working on it there. Goes both ways.                |
| **Launch**            | People                | Go live. The button for every destination that publishes reads **Launch**.                            |
| **Waypoint**          | Developers            | A destination that follows this spec. Interfaces don't need to say "Waypoint"; "Publish to" works.    |
| **Broadcast**         | Developers            | The capability name for publishing live. People see it as Launch.                                     |
| **Waypoint supplier** | Developers            | Who offers one or more Waypoints. People see its name as the heading its Waypoints are grouped under. |

## Two kinds of Waypoint

- **Native.** The Waypoint speaks the HTTP API in this spec, so any Workbench can use it with no code of its own for that provider. A campus static host or a hosted HAXcms is native. A provider with its own API (Surge, GitHub, Google Drive) becomes native through a **bridge**: a small relay that answers this spec's API and calls the provider's. A bridge is a Waypoint supplier for providers it doesn't own. Its definition names the provider as `owner` and declares who runs the relay in `bridge`, so people see that their site passes through it. HAX runs bridges on the Make deployment; anyone can run their own.
- **Adapter.** A HAX client carries its own code for the place, and a definition with `"kind": "adapter"` and an `adapter` name describes it. Adapters are for places with no web address to call, such as this computer, and for providers not yet bridged. An adapter lists no `connect`, `endpoints` or `bridge`, and can only be added to HAX itself.

## Waypoint suppliers

A supplier lists its Waypoints in one **supplier file**, validated by [`schemas/waypoint-supplier.schema.json`](schemas/waypoint-supplier.schema.json). It names the supplier (`identity`, shaped like a Waypoint's, plus an optional `source` link to its code and optional `keys`) and lists each Waypoint as an `id` and its full `definition`. An example is [`examples/suppliers/sample-campus.json`](examples/suppliers/sample-campus.json): one campus supplying public, open course material, course-only, news and archive Waypoints.

Suppliers come two ways:

- **Built-in suppliers** ship with HAX itself, as a pack an install turns on: this computer, Google Drive, Box, GitHub, Surge and other adapters and HAX-run bridges. Their supplier files come with HAX and are not fetched. Shipping with HAX is what makes them trusted, and an install turning one on approves it. An update to the pack that adds capability is approved again like any other change (see [Trust](#trust)).
- **Hosted suppliers** are found by address: an institution's own host such as a campus Waypoint, or anyone running their own. The rules below for where the file is served apply to them.

- **Where it's served.** A hosted supplier **must** serve its file at `/.well-known/waypoint-supplier.json`, as `application/json` with `Access-Control-Allow-Origin: *`, even when it supplies one Waypoint. A Workbench reads that first. Within version 1, a host may also keep serving a single definition at `/.well-known/waypoint.json`, and a Workbench that finds no supplier file reads that and treats it as a supplier of one.
- **Names.** Each `id` is unique within its supplier. A Workbench and a site refer to a Waypoint as `<supplier machineName>#<id>`, for example `sites.example.edu#course`.
- **One origin.** Every URL any of its Waypoints lists in `connect`, `status` or `endpoints` **must** be on the origin the supplier file is served from.
- **One sign-in.** Every Waypoint in one supplier file that signs in with `oauth2-pkce` **must** list the same `connect.authorize` and `connect.token`. A Workbench signs a person in to a supplier once and uses that for all of its Waypoints.
- **Keys.** `identity.keys` optionally lists the supplier's public Ed25519 keys, spelled as in [trust list version 2](#trust-list-version-2) (raw 32 bytes, base64url, one spelling only), so a list publisher can find them. These keys are **never trusted on their own**: only a key pinned on a trust list the install trusts counts. A Workbench never treats a supplier as certified because of a key in its own file. Listing a new key here is how a supplier announces a rotation; it takes effect only once a list pins it. [`examples/suppliers/sample-with-keys.json`](examples/suppliers/sample-with-keys.json) lists two.
- **Install control.** An install **may** turn off any supplier, built-in or hosted, and any single Waypoint within one. A multi-tenant install such as HAXiam lets its admin decide which Waypoints its people see, for example only the institution's own supplier plus this computer. A person can't turn back on what their install turned off.

## The definition

Every Waypoint has one definition, validated by [`schemas/waypoint.schema.json`](schemas/waypoint.schema.json). Examples are in [`examples/definitions/`](examples/definitions/).

| Field             | Required                  | What it holds                                                                                                                                                                                                                                                              |
| ----------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `waypoint`        | Yes                       | The spec's major version, `1`.                                                                                                                                                                                                                                             |
| `kind`, `adapter` | `adapter` for adapters    | `native` (default) or `adapter`, and the adapter's name.                                                                                                                                                                                                                   |
| `identity`        | Yes                       | `name` (shown to people), `machineName` (stable id, usually the domain), `owner` (who runs it), and optionally `description`, `icon`, `author` (who wrote the definition), `url`, `terms`, `privacy`, `plans`, and `keywords` (extra search words, never shown as badges). |
| `destination`     | No                        | Where it puts a site, in a few words shown after an arrow (`→ oer.hax.psu.edu`, `→ Penn State GitLab`). Up to 120 characters. See [Where it goes and who can see it](#where-it-goes-and-who-can-see-it).                                                                   |
| `access`          | No                        | Who can see a site there: `open`, `oer`, `course`, `private`, `stage` or `store`. A label that must agree with `capabilities`. See [Where it goes and who can see it](#where-it-goes-and-who-can-see-it).                                                                  |
| `bridge`          | Bridged Waypoints         | `operator` (who runs the relay between HAX and the provider), and optionally its `url` and `privacy` policy.                                                                                                                                                               |
| `build`           | No                        | How the host builds sites: `isolated` (true or false). See [Build isolation](#build-isolation).                                                                                                                                                                            |
| `capabilities`    | Yes                       | What it can do. See [Capabilities](#capabilities).                                                                                                                                                                                                                         |
| `limits`          | No                        | What anyone gets without signing in: `tier`, `siteBytes`, `fileBytes`, `pages`, `sites`. `null` means no limit or not stated.                                                                                                                                              |
| `dataLocation`    | Yes                       | Where data is stored: ISO 3166-1 country codes, `EU`, `device` or `unknown`.                                                                                                                                                                                               |
| `visitorTracking` | Yes                       | `tracks` (true or false) and, when true, `kinds` (`analytics`, `cookies`, `access-logs`). Optionally `cookieless`: see [Cookieless](#data-location-visitor-tracking-cost-and-status).                                                                                      |
| `cost`            | Yes                       | `free`, `free-with-upgrades` or `paid`. Never a price.                                                                                                                                                                                                                     |
| `status`          | Native                    | `health` (URL, required) and `page` (status page URL or null).                                                                                                                                                                                                             |
| `connect`         | Native with OAuth sign-in | `authorize`, `token`, `capabilities` (required), `account`, `sites`.                                                                                                                                                                                                       |
| `endpoints`       | Native                    | `site`, `jobs` (required); `beams`, `beam`, `broadcast`, `preview`, `cancel` as capabilities need them. Templates may use `{name}`, `{id}` and `{beam}`.                                                                                                                   |

A native Waypoint's definition **must** be served over https, in its supplier file (see [Waypoint suppliers](#waypoint-suppliers)). Definitions are served (plain http only on `localhost`, `127.0.0.1` or `*.localhost`), as `application/json`, with `Access-Control-Allow-Origin: *`. The `.json` on the well-known address is deliberate: static hosts such as GitHub Pages pick the content type from the extension and can't set headers, so a definition with no extension would be served as a download. Every URL in `connect`, `status` and `endpoints` **must** be on the same origin as the definition, so a definition can't send a person's site or sign-in somewhere else.

## Capabilities

Each capability is an object with `available` and, where it applies, its parameters. Interfaces show the available ones as a small row of icons when people pick or connect a Waypoint.

| Capability         | Parameters                                            | Meaning                                                                                                                                                                        |
| ------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `authenticate`     | `methods`: `oauth2-pkce`, `token`, `provider`         | Sign in with this provider. `oauth2-pkce` is the native connect flow below; `token` is a token from the provider; `provider` is the provider's own sign-in through an adapter. |
| `beam`             | `versioned`, `continuous`                             | Store a copy that can be pulled back to a Workbench. `versioned` means earlier copies are kept too. `continuous` means it takes a copy on every save.                          |
| `broadcast`        | `continuous`                                          | Publish the site live. `continuous` means it takes a relaunch on every save.                                                                                                   |
| `preview`          |                                                       | Optional and uncommon: a private copy running on this host before launch, for hosts whose environment differs from the Workbench.                                              |
| `privateBroadcast` | `methods`: `password`, `identity-provider`, `network` | Publish to a restricted audience, and how the host restricts it.                                                                                                               |
| `visitorSignIn`    | `methods`: `password`, `identity-provider`            | A public site where visitors may sign in without having to, for example so their progress is kept.                                                                             |
| `syndicate`        | `targets`: `name`, `owner`, `url`, `takeDown`         | Every launch here is also copied by the host to each target listed.                                                                                                            |
| `liveRuntime`      | `runtimes`: `nodejs`, `php`; `plugins`                | Runs live code and plugins, not only static files. `plugins` lists the ones a launched site can turn on.                                                                       |
| `addresses`        | `modes`: see below                                    | How a launched site gets its address.                                                                                                                                          |
| `takeDown`         | `level`: `self-serve`, `by-request`, `permanent`      | Who can take a launched site down.                                                                                                                                             |

Rules:

- **Beam means pull-back.** A Waypoint that declares `beam` **must** be able to hand any stored copy back to a Workbench. Retrieving is not a separate capability. A host that keeps what it built from only for its own rollback, and can't return it, declares `beam: { "available": false }`; with `broadcast` available it is a valid launch-only Waypoint.
- **Importing from a public URL is an import, not a Waypoint capability.**
- **Launching needs an address and a take-down level.** When `broadcast` is available, `addresses` and `takeDown` are required. When it isn't, `addresses`, `takeDown`, and an available `preview`, `privateBroadcast`, `visitorSignIn`, `syndicate` or `liveRuntime` **must not** be declared.
- **Preview has its own endpoint.** When `preview` is available, `endpoints.preview` is required; when it isn't, it **must not** be listed.
- **Live runtime names its runtimes.** A Workbench **must not** send a site whose plugins need a runtime the Waypoint doesn't list. A Waypoint with `liveRuntime` is in the higher security tier: it runs code that came with the site.
- **Live runtime says which plugins it offers.** `plugins` lists the ids of the plugins the host has and lets a launched site turn on. It is optional: left out, the host doesn't say, and a Workbench **must not** promise a plugin there; an empty list means none. The capabilities check **may** list a different set for the account. See [Plugins on a launch](#plugins-on-a-launch).
- **Continuous means it can be wired.** A Workbench **may** send to a Waypoint automatically on every save (see [Wiring](#wiring)) only when its `beam` or `broadcast` declares `continuous`. Anything else is sent only when a person asks.
- **Syndication is declared, not hidden.** A host with `syndicate` copies a launch only to the targets it lists, and a Workbench shows every target before launch. The take-down level shown is the weakest among the Waypoint's own and its targets', so a target that keeps copies for good shows the launch as `permanent`. The canonical address is set by the Workbench in the site before it is sent; the host **must** carry it unchanged onto every copy and **must not** replace it with one of its own. A syndicating launch's job result lists every address reached in `urls`.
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

## Showing Waypoints

A Workbench shows Waypoints grouped by supplier, with each Waypoint's capability icons. Its tags for filtering and search come from what the definition declares, never from text the supplier writes, so a tag can't claim more than the Waypoint does:

| Tag         | Shown when                            |
| ----------- | ------------------------------------- |
| Backup      | `beam` is available                   |
| Launch      | `broadcast` is available              |
| Private     | `privateBroadcast` is available       |
| Sign-in     | `visitorSignIn` is available          |
| Cookieless  | `visitorTracking.cookieless` is true  |
| Syndicates  | `syndicate` is available              |
| Automatic   | `beam` or `broadcast` is `continuous` |
| Live code   | `liveRuntime` is available            |
| This device | `dataLocation` is `device`            |

`identity.keywords` only widens search. A supplier can't mark itself preferred, official or recommended. A Workbench marks preferred Waypoints from its own install settings, for example an institution's HAXiam admin choosing its own supplier, or from the trust lists it trusts. Waypoints the install turned off aren't shown at all.

### Where it goes and who can see it

Two optional fields tell people, in a line, what a Waypoint is for: `destination` (shown after an arrow) and `access` (shown as "who can see it"). In a supplier file they sit in each Waypoint's `definition`, like every other field.

| `access`  | Who can see a site there                                      | Must agree with                                          |
| --------- | ------------------------------------------------------------- | -------------------------------------------------------- |
| `open`    | Anyone.                                                       | `broadcast` available; `privateBroadcast` not available  |
| `oer`     | Anyone, as open educational material meant to be reused.      | `broadcast` available; `privateBroadcast` not available  |
| `course`  | People in a course or institution, after they sign in.        | `privateBroadcast` available                             |
| `private` | Only the people the owner picks.                              | `privateBroadcast` available                             |
| `stage`   | Only the owner and their team, before launch.                 | `preview` or `privateBroadcast` available                |
| `store`   | Nobody. Copies are stored and can be pulled back, never live. | `beam` available; `broadcast` not available (store-only) |

`visitorSignIn` fits `open` and `oer`: the site stays public and visitors may sign in. The schema rejects an `access` its capabilities contradict.

Rules:

- **Labels, not guarantees.** `destination` and `access` are labels people see. What a site's audience really is comes from the supplier's own code and setup, not from the label.
- **Honest suppliers.** A supplier **must not** give a Waypoint an `access` it doesn't enforce, and **should** leave `access` out rather than guess. A certified supplier is what makes its labels trustworthy (see [Trust](#trust)).
- **Shown, not acted on.** A Workbench **may** show both as text. It **must not** use either to decide where to send a site or what to call; that comes from `capabilities` and `endpoints`. `destination` is never a link a Workbench follows.
- **When it's missing.** A Workbench leaves "who can see it" blank. It **may** show `store` when `broadcast` isn't available, because that follows from the capabilities, and **must not** guess any other value.

## Limits, tiers and the capabilities check

A Waypoint is one entry even when its provider has several tiers. The definition's `limits` and `capabilities` are the baseline anyone gets without signing in. After sign-in, a Workbench calls `GET connect.capabilities`, which answers with the account's tier, its limits and any capabilities that differ ([`schemas/capabilities-check.schema.json`](schemas/capabilities-check.schema.json)). Fields in the answer replace the baseline for that account; fields left out keep it. When an account upgrades, the next check reports it, with no change in HAX.

A Workbench **should** check a site against the account's limits before sending it, and warn rather than send a site that's over. Interfaces show a tier's name and what it can do, never its price.

## Trust

hax.cloud is not the only authority. A **trust list** is a signed list of what its publisher certifies: Waypoint suppliers and suppliers of every other kind, single Waypoints, and Kits HAX approved by their hash, with revocations. Each HAX install chooses which lists it trusts, and the receiver always decides: nothing is trusted because the sender says so.

| Where the Waypoint is listed               | Shown as                                                      |
| ------------------------------------------ | ------------------------------------------------------------- |
| On the hax.cloud list                      | Certified by hax.cloud                                        |
| On an organization's list                  | Certified for that organization's people                      |
| Certification taken back for policy        | A warning a super admin can override; each override is logged |
| Its supplier's key revoked for compromise  | Blocked, with no override                                     |
| Its definition's hash revoked as malicious | Blocked, with no override                                     |
| On no list the install trusts              | A warning before connecting, with no extra limits             |

- **A certified Waypoint supplier** is certified at its origin, for every Waypoint its supplier file lists (`<supplier machineName>#<id>`), with its pinned key. Its supplier file is fetched from the entry's `definition` address, on that one origin.
- **A certified single Waypoint** is pinned by the `sha256` of its definition: SHA-256, in hex, of the definition's RFC 8785 canonical JSON with any top-level `$schema` member left out. A definition that changes is no longer certified until the list is reissued.
- **Changes are approved again.** A Workbench keeps, for each supplier a person (or their install's admin) connected, the hash of the supplier file they approved. When the file changes, anything that adds to what a supplier can do waits until it is approved again, the way an app asks again when it wants more access. That covers a new Waypoint, a capability that becomes available or gains a method, runtime, address mode or target, a weaker take-down level, `cookieless` turning off and tracking turning on. The Workbench shows what changed. Waypoints that didn't change keep working meanwhile. Removals and narrowing apply without asking. Certifying a supplier's key doesn't skip this.
- The hax.cloud list is approval-only. Anyone can still run their own Waypoint, or their own edition of hax.cloud with its own list, and connect to it.

### Trust list version 2

Version 2 is one format and one list for every kind of supplier. The Kit spec and the Waypoint spec carry it the same way: the same schema ([`schemas/trust-list-2.schema.json`](schemas/trust-list-2.schema.json)), the same reference check and the same test vectors. suppliers.hax.cloud publishes hax.cloud's list; HAX Commons (commons.hax.cloud) is one supplier on it. An organization can publish its own.

A list is one JSON file in signed parts. Each part is signed by a different role, so a leaked online key can be replaced without a HAXcms release.

| Part       | Signed by                            | Holds                                                                                                      |
| ---------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `root`     | the install's root keys              | `version`, `expires`, and the online `keys` with the `roles` each holds (`certify`, `revoke`, `timestamp`) |
| `certify`  | the `certify` role                   | `version` and `entries`: certified suppliers, single Waypoints and HAX approved Kit hashes                 |
| `revoke`   | the `revoke` role                    | `version` and `entries`: revocations                                                                       |
| the list   | the `timestamp` role                 | the list's `version`, `issued` and `expires`, over every part                                              |
| `takeover` | the root's next keys, and only those | optional: a new root for the install, when the current one has to be retired                               |

Each role has a `threshold`: how many different keys must sign. One online key may hold all three roles; the role names are in the format from the start, so splitting them later changes no format.

**Entries in `certify`:**

- **A supplier**, one entry per kind it serves: `type` is `kit-supplier`, `plugin-supplier`, `theme-supplier`, `waypoint-supplier`, `lab-supplier` or `cdn-supplier`. It names the supplier's `machineName`, its pinned public `keys`, and the `definition` address of its supplier file (required for Kit, Waypoint and lab suppliers, which have one: `/.well-known/kit-supplier.json`, `/.well-known/waypoint-supplier.json` or `/.well-known/lab-supplier.json`). A lab supplier is defined by the lab spec (https://github.com/haxtheweb/lab-schema). `sha256` optionally pins one exact version of that file. A Kit supplier may list other `origins` where its hosted Kits run.
- **A single Waypoint** (`type: "waypoint"`): its `machineName`, `definition` and the `sha256` of its definition, as in version 1.
- **A HAX approved Kit** (`type: "kit"`): the `supplier` whose key signs it, the Kit's `id`, and the `sha256` of the pack file's bytes exactly as downloaded.

**Entries in `revoke`:** a `key`, with `reason` `compromise` or `policy`; a supplier's certification for one kind (`type` as above, `machineName`), always `policy`; or a `kit` or `waypoint` hash, with `reason` `policy` or `malicious`. Each may carry a plain `note` for the admin.

**Signatures.** Each signature is `{ keyId, sig }`. `sig` is Ed25519, base64url, over the RFC 8785 canonical JSON of `{ "trustList": 2, "publisher": <publisher.machineName>, "role": <role>, "signed": <the part without its signatures> }`. For the timestamp the part is the whole list without `signatures` and `$schema`. Naming the role and the publisher keeps a signature from being moved to another part or another list. `keyId` is the SHA-256, in hex, of the raw 32-byte key. Keys and signatures are base64url with no padding and exactly one spelling: unused trailing bits are zero.

#### Rules a Workbench keeps

- **Trust comes from the install, never from the list.** The root keys are the install's own: HAXcms core ships hax.cloud's root key and its separately held next key, and an organization adds its own root. The list's publisher carries no key. The algorithm is always Ed25519, a key is used only from the role's own key set, and a `keyId` is worked out from the key, never taken on trust. Each different key counts once toward a threshold.
- **Check in this order, and refuse at the first failure:** the version (`unsupported-version`), the shape (`malformed`), a takeover (`bad-takeover`), the root's signatures (`bad-root-signature`) and expiry (`root-expired`), then the `revoke`, timestamp and `certify` signatures (`bad-signature`), the list's expiry (`expired`), versions (`rollback`, `version-reused`) and dropped hard blocks (`revocation-dropped`). The test vectors use these names.
- **Versions only go up.** A Workbench keeps, from the last list it accepted, each part's version and the hash of its contents. It refuses a lower version of the list or of any part, and the same version with different contents. So nobody can serve an older list that is missing a revocation, even with a fresh timestamp.
- **An expired list can't be checked.** Content still opens, and a custom theme is treated as untrusted. A Workbench keeps the last list it accepted, so a Kit checked against a list that hasn't expired keeps working until that list expires.
- **A takeover is signed only by the next keys.** The current root's keys never count on one, so a stolen root can't name its own successor. The takeover names a new root, with its own next keys; the install keeps it and checks the rest of the list with it. A takeover that names the root the install already holds needs nothing more.
- **Supplier keys are pinned.** A key in a supplier's own file (`identity.keys`) is never trusted on its own: it counts only if a list the install trusts pins it. A supplier whose key doesn't match is treated as untrusted. A supplier rotates by having its old key sign the new one and the list pin the new key.
- **Certifying a supplier means trusting its key.** Anything it signs, including a new Kit or version it publishes later, shows as "from a certified supplier". It is made available; the install or the person still turns on what they want, and nothing new turns on by itself. Updates to an installed Kit are accepted only from the key that signed it, or a key that key handed off to.
- **"HAX approved" is per hash, and a person decides it.** A pack shows "HAX approved" only when its exact `sha256` is a `kit` entry and it carries a good signature from that supplier's pinned key. The hash is checked before anything is unpacked or parsed. A person at HAX reviews the pack and approves it; automated checks run on everything as a backstop, and never approve on their own. A changed pack has a new hash, so it shows only as "from a certified supplier" until it is approved again.
- **Hosted Kits are trusted only through their supplier.** A hosted Kit is a running service with nothing fixed to hash. It shows at most "from a certified supplier", and only when it runs on its supplier's `definition` origin or one of its pinned `origins`, with the supplier's pinned key.
- **A key revoked for compromise is a hard block.** Anything it signed is refused on every install, with no override, including an install that trusts the same supplier through its own root. A compromise revocation is never taken back: a later list that leaves one out is refused. The supplier makes a new key and has it pinned again.
- **A hash revoked as malicious is a hard block too.** A `kit` or `waypoint` revocation with `reason` `malicious` blocks that exact pack or definition on every install, with no override, whoever signed or certified it, even when a list also approves it. It is never taken back: a later list that leaves it out, or makes it `policy`, is refused.
- **A policy revocation is a warning.** It takes back a certification or a "HAX approved" stamp. A super admin can override it, and each override is logged with who did it and when. A later list may take a policy revocation back.
- **Revocations reach across lists.** A revocation on any list the install trusts applies to everything the install trusts, whichever list certified it.
- **Built-in Kits** ship with HAXcms core and are certified because they ship. They need no entry.
- **Every published version of hax.cloud's list is kept in a public git repository,** so anyone can spot a version that shouldn't exist.

#### Test vectors

[`tests/trust-vectors/`](tests/trust-vectors/) holds valid and refused lists, each with the root, the kept state, the time and the expected answer, and for valid lists what each thing should show as. Both specs carry the same folder. The Node and PHP backends and Make must give the same answers. [`scripts/verify-trust-list.mjs`](scripts/verify-trust-list.mjs) is the reference check the vectors were made with; it is not a runtime library. [`scripts/sign-trust-list.mjs`](scripts/sign-trust-list.mjs) signs a list by role. `npm run trust-vectors` makes the vectors again with new throwaway keys. Their private halves are never written down, and nothing should ever trust them.

**Two copies, one manifest.** The files both specs share (this schema, the reference check, the signer, the vectors and the v2 example) are listed with their SHA-256 in [`tests/trust-shared.sha256`](tests/trust-shared.sha256), the same file in both repositories. `npm test` fails when a local copy doesn't match it. A change to a shared file lands in both repositories in step, with the same manifest (`npm run trust-shared` writes it).

### Trust list version 1

Version 1 ([`schemas/trust-list.schema.json`](schemas/trust-list.schema.json)) is unchanged and still read. It has one `publisher.key` and one `signature`. Its entries are Waypoint entries (`machineName`, `definition`, `sha256`) and supplier entries (`supplier`, `definition`, optionally `sha256`).

- `signature` is Ed25519 over the RFC 8785 canonical JSON of the list without its `signature` (and `$schema`) members, base64url encoded. `publisher.key` is the raw 32-byte public key, base64url encoded. A Workbench **must** verify the signature with the key it was configured with for that list, not only the key inside the list.
- A version 1 list past its `expires` time **must** be treated as untrusted.
- Version 1 has no list version, roles, pinned supplier keys, Kit hashes or revocations. So it can only certify; it can't stop an older copy of itself being served.
- Revocations on a version 2 list the install trusts still apply to what a version 1 list certifies.
- `trustList` picks the rules. A Workbench never reads a list under the other version's rules. hax.cloud publishes version 2 only, and version 1 gets no new fields.

### Supported Waypoints

A Workbench builds its "Publish to" list from the definitions named in the trust lists it trusts, plus any Waypoint a person connects by its address. Make (browser.hax.cloud) loads the hax.cloud list, so adding a Waypoint there, Surge through HAX's bridge included, makes it available in Make with no change to Make's code. Each definition is fetched from the entry's `definition` address and used only if its hash matches the entry. A Waypoint whose supplier is revoked or blocked is left out of "Publish to", or shown with its warning. A Waypoint whose definition hash is revoked as malicious is always left out.

`scripts/sign-trust-list.mjs` signs a list of either version; `scripts/canonical.mjs` has the canonicalization, hashing and version 1 verification, and `scripts/verify-trust-list.mjs` the version 2 reference check.

## Data location, visitor tracking, cost and status

- **Data location.** An institution can require a location (for example EU-only hosting). Waypoints that don't match are flagged or hidden for its people. `unknown` never matches a requirement.
- **Visitor tracking.** When `tracks` is true, HAX can add a consent notice to sites launched there.
- **Cookieless.** When `visitorTracking.cookieless` is true, sites launched there set and read no cookies: the host removes cookies from requests before they reach a site, and from anything a site sends back. The only cookies kept are the host's own sign-in cookie for `visitorSignIn` or `privateBroadcast`, set on the site's own host and nowhere broader. A cookieless Waypoint can't list `cookies` in `kinds`.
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

| Call                       | Request                                                                                      | Answer                                                                  |
| -------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `GET connect.capabilities` |                                                                                              | [capabilities check](schemas/capabilities-check.schema.json)            |
| `GET connect.account`      |                                                                                              | [account](schemas/account.schema.json): the account's sites             |
| `POST connect.sites`       | `{ "name": "<site>" }` to set a name aside                                                   | 202 and a [job](schemas/job.schema.json) of kind `reserve`              |
| `GET endpoints.site`       |                                                                                              | [site](schemas/site.schema.json): its status and address                |
| `DELETE endpoints.site`    | Only when `takeDown.level` is `self-serve`                                                   | 202 and a job of kind `take-down`                                       |
| `POST endpoints.beams`     | A site archive                                                                               | 202 and a job of kind `beam`; its result names the stored copy (`beam`) |
| `GET endpoints.beams`      |                                                                                              | [stored copies](schemas/beams.schema.json), newest first                |
| `GET endpoints.beam`       |                                                                                              | The stored copy as a site archive                                       |
| `POST endpoints.broadcast` | A site archive, or `{ "beam": "<id>" }` to launch a stored copy; `HAX-Plugins` where offered | 202 and a job of kind `broadcast`; its result has the site's `url`      |
| `POST endpoints.preview`   | An archive, or `{ "beam": "<id>" }` for a stored copy                                        | 202 and a job of kind `preview`; its result has `url` and `expires`     |
| `GET endpoints.jobs`       |                                                                                              | The job                                                                 |
| `POST endpoints.cancel`    |                                                                                              | The job, `cancelled` once it stops                                      |

- A **site archive** is a gzip-compressed tar (`Content-Type: application/gzip`) of a HAX site folder, with `site.json` at its root.
- `POST` calls that send a site **should** carry an `Idempotency-Key` header; a host **must** treat a repeated key for the same account as the same request.
- A **preview** address is private: the host **must not** list it or let it be indexed, and it stops working at `expires`. It either carries an unguessable part or needs the person's sign-in. A preview never changes what is live.
- A **syndicating launch** (`syndicate` available) **should** list every address reached in `result.urls`, the host's own first, marking with `canonical` the one that matches the canonical address the site was sent with. `result.url` stays the host's own.
- **Jobs** move through `queued`, `working`, then `done`, `failed` or `cancelled`. `step` is a plain-language line for what the host is doing now and `progress` lists the steps so far. A `failed` job has an `error` a person can read; a `done` job has a `result`.
- A job **may** also say how far it is, so a Workbench can show it alongside its own jobs:
  - `steps` names the steps this kind of job goes through on this host, in order. A `progress` line that matches one of them shows how far the job is ("step 2 of 5"). Other `progress` lines are allowed.
  - `done` and `total` count the current step's work when the host can count it, such as pages built. `total` is never less than `done`, and is `null` or left out when not known.
  - `created` is when the job was made and `finished` when it ended (`null` until then), both as RFC 3339 times.

  Job kinds stay the ones listed here. A Workbench that has its own jobs (downloads, PDFs) keeps those kinds to itself.

### Plugins on a launch

A site can use plugins that need a server, such as comments or a poll. Set up in a Workbench where nobody else can reach them, they start working when the site is launched to a host that runs them. The site archive names the plugins the site had on, in its public `_config/plugins/enabled.json` ([plugin spec](https://github.com/haxtheweb/haxcms-plugins), A site's own plugin list). That list is a record of where the site came from, not a request: turning one on takes the person's agreement for this launch.

- **The Workbench asks.** Before launching to a Waypoint that lists `liveRuntime.plugins` (the account's list from the capabilities check, when it gives one), a Workbench offers the plugins the site uses that are on the list, and says which aren't.
- **What the person agrees to goes in a header.** `POST endpoints.broadcast` **may** carry `HAX-Plugins`: the agreed ids, separated by commas, at most 50. It works the same for an archive and for a stored copy.

  ```http
  POST /api/v1/sites/my-course/broadcast
  Authorization: Bearer <token>
  Content-Type: application/gzip
  Idempotency-Key: 5f0c…
  HAX-Plugins: comments, quick-poll
  ```

- **Only to a host that takes it.** A Workbench **must not** send the header to a Waypoint that doesn't list `plugins`: a browser would refuse the whole launch. A host that lists them **must** allow `HAX-Plugins` in `Access-Control-Allow-Headers` when it answers a preflight for `endpoints.broadcast`.
- **The host decides.** It **must** check each id again against what it offers this account, and turn it on through its own normal way of turning on a plugin, with every rule that applies there. It **must not** install one it doesn't have, and **must not** turn one on because the archive's list names it. A host that runs each launched site as its own single-site HAXcms, which acts on that list by itself, **must** first cut the list down to the plugins that were asked for or are already on for the site there.
- **A launch only adds.** A plugin the header leaves out keeps the state it has on the host, so launching again never turns off what someone turned on there, and never turns back on what they turned off unless the header names it.
- **Not without a person.** An automatic send (`continuous`) **must not** carry the header.
- **The job says what came of it.** `result.plugins` puts every id asked for in `enabled` or `skipped`, with a `reason`: `not-offered` or `refused`. `waiting` names the enabled ones that need a setting on the host before they do anything, since settings and secrets never travel with a site. A plugin that can't be turned on **must not** fail the launch.

## Security invariants

What every native Waypoint keeps true:

- **Only listed websites are answered.** The API (everything but the definition and health check) answers only origins its operator allowed, or a request with no `Origin` that carries a terminal pass. The approval page refuses a `redirect_uri` on any origin but those and a loopback address (see [Connecting](#connecting)).
- **No secrets in the Workbench.** Sign-in is PKCE with no client secret. Access tokens are short-lived (minutes, not days), and only work from the origin they were issued to; a terminal pass only works without one. The Workbench holds them in memory only: never stored, never logged.
- **One origin.** Every URL a definition lists is on the origin its supplier file is served from.
- **Nothing goes where it wasn't declared.** A host copies a site only to the syndication targets its definition lists, and a Workbench uses a Waypoint only as its approved supplier file describes it.
- **Nothing is served as it arrived.** Every archive is checked against the HAX site schema (JSON Outline Schema) and sanitized before it is stored or built, custom themes included. Limits are enforced by the host, not only checked by the Workbench.
- **A plugin is turned on only when a person asked for it.** For a launch, that is `HAX-Plugins`; the list inside a site archive never turns one on.
- **Live code is a higher tier.** A host with `liveRuntime` runs code that came with a site and **must** isolate each site from the others and from the host.

## Versioning

`waypoint` is the spec's major version. Within a major version, changes only add optional fields or new enum values; a Workbench **must** ignore what it doesn't recognize in responses. A change that would invalidate existing definitions is a new major version.

`trustList` is the trust list's major version. Version 2 is a new major version, not an addition to version 1, because it changes how a list is signed and checked (see [Trust](#trust)). Within version 2 the same rule holds: only optional fields or new enum values are added, and a Workbench ignores what it doesn't recognize.

## Wiring

A Workbench can send to Waypoints when a person asks, and also automatically on every save. A site can be wired to several Waypoints at once: for example, kept in sync on this computer, backed up to a GitHub repository, launched to a course Waypoint, and launched to GitHub Pages only when its owner asks. Wiring lives in the Workbench and the site, not in this spec. A Workbench refers to each Waypoint as `<supplier machineName>#<id>`, wires automatic sending only to Waypoints whose `beam` or `broadcast` is `continuous`, and **may** take defaults from its install, such as an institution's admin wiring every site to its own archive. Where wiring is stored and how it is shown is tracked in https://github.com/haxtheweb/issues.

## Kits and Kit suppliers are a separate contract

The two contracts have the same shape:

| Starts a site                    | Where a site goes                     |
| -------------------------------- | ------------------------------------- |
| Kit                              | Waypoint                              |
| Kit supplier                     | Waypoint supplier                     |
| `/.well-known/kit-supplier.json` | `/.well-known/waypoint-supplier.json` |

Waypoints are where a site goes. A **Kit** is where a site starts, and a **Kit supplier** is a service that makes them, such as the GeoCities Generator (https://geocities-generator.net/). A Kit supplier is not a Waypoint supplier: it hands a finished site to a Workbench through the Open in HAX handoff (https://github.com/haxtheweb/issues/issues/3405), or ships a file Kit as a plugin of `kind: pack` (https://github.com/haxtheweb/haxcms-plugins). Secure channels for supplier Kits are tracked in https://github.com/haxtheweb/issues/issues/3449.

## Running your own Waypoint

Serve a supplier file that validates against [`schemas/waypoint-supplier.schema.json`](schemas/waypoint-supplier.schema.json) at `/.well-known/waypoint-supplier.json`, listing each Waypoint you offer, answer the calls their capabilities need, and keep the security invariants. [`examples/suppliers/sample-campus.json`](examples/suppliers/sample-campus.json) supplies several Waypoints from one campus. [`examples/definitions/sample-campus.json`](examples/definitions/sample-campus.json) is a launch-only static host and [`examples/definitions/hax-lite.json`](examples/definitions/hax-lite.json) a hosted HAXcms with a live runtime. To check a Waypoint, run the conformance suite in [`tests/conformance/`](tests/conformance/) against it (it reads the supplier file and checks every Waypoint in it, then tests one: the first, or the one `--waypoint <id>` names): `npm run conformance -- --url https://<your host>`. To be listed on hax.cloud (through suppliers.hax.cloud) or an organization's list, ask that list's publisher to certify it, with your supplier file's address and your public key. You can also list the key in `identity.keys`. Keep your private key to yourself.
