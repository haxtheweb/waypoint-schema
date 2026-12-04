// Tests the conformance runner itself, against a small fake Waypoint on this
// computer: a good one that passes every case, and broken ones that must fail
// the right case. `npm test` runs this; it never touches a real host.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import zlib from "node:zlib";
import { runConformance, siteArchive, cases } from "./conformance.mjs";

const TOKEN = "test-token";
const PASS = "test-connect-token";

// A fake native Waypoint. `faults` turns one behaviour wrong at a time.
async function fakeHost(faults = {}) {
  const jobs = new Map();
  const keys = new Map();
  let next = 1;
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://fake");
    const send = (status, body, headers = {}) => {
      res.writeHead(status, { "content-type": "application/json", ...headers });
      res.end(JSON.stringify(body));
    };
    const authorized = req.headers.authorization === `Bearer ${TOKEN}`;
    if (url.pathname === "/.well-known/waypoint.json") {
      const d = definition(origin, faults);
      return send(200, d, {
        ...(faults.noCors ? {} : { "access-control-allow-origin": "*" }),
        ...(faults.textPlain ? { "content-type": "text/plain" } : {}),
      });
    }
    if (url.pathname === "/healthz")
      return faults.healthDown
        ? send(503, { ok: false })
        : send(200, { ok: true });
    if (url.pathname === "/api/v1/account/capabilities") {
      if (req.headers.authorization !== `Bearer ${PASS}`)
        return send(401, { error: "Sign in first" });
      return send(200, { tier: "Standard", limits: { siteBytes: 1000000 } });
    }
    const broadcast = url.pathname.match(
      /^\/api\/v1\/sites\/([a-z0-9-]+)\/broadcast$/,
    );
    if (broadcast && req.method === "POST") {
      if (!authorized) return send(401, { error: "Missing token" });
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const tar = zlib.gunzipSync(Buffer.concat(chunks));
      const first = tar.subarray(0, 100).toString("utf8").replace(/\0.*$/s, "");
      if (!tar.includes(Buffer.from("site.json")))
        return send(400, { error: `No site.json (first entry ${first})` });
      const key = req.headers["idempotency-key"];
      if (key && keys.has(key) && !faults.ignoreKey)
        return send(202, { job: view(jobs.get(keys.get(key))) });
      const id = `job-${next++}`;
      jobs.set(id, { id, site: broadcast[1], polls: 0 });
      if (key) keys.set(key, id);
      return send(202, { job: view(jobs.get(id)) });
    }
    const job = url.pathname.match(
      /^\/api\/v1\/jobs\/([A-Za-z0-9_-]+)(\/cancel)?$/,
    );
    if (job) {
      const entry = jobs.get(job[1]);
      if (!entry)
        return send(404, faults.plainError ? "nope" : { error: "No such job" });
      if (!authorized) return send(401, { error: "Missing token" });
      if (job[2]) return send(409, { error: "That job is already done" });
      entry.polls++;
      return send(200, { job: view(entry) });
    }
    send(404, { error: "Not found" });
  });
  // queued, then working, then done (or back to queued, for the broken host)
  function view(entry) {
    const base = {
      id: entry.id,
      kind: "broadcast",
      site: entry.site,
      progress: [],
    };
    if (entry.polls === 0) return { ...base, state: "queued", step: null };
    if (entry.polls === 1)
      return { ...base, state: "working", step: "Building" };
    if (faults.goesBack && entry.polls === 2)
      return { ...base, state: "queued", step: null };
    const result = faults.noUrl
      ? { site: entry.site }
      : {
          site: entry.site,
          url: `${origin.replace("127.0.0.1", "localhost")}/`,
        };
    return { ...base, state: "done", step: null, result, error: null };
  }
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function definition(origin, faults) {
  const at = (p) => `${origin}${p}`;
  const d = {
    waypoint: 1,
    identity: { name: "Fake", machineName: "fake.localhost", owner: "Tests" },
    capabilities: {
      authenticate: { available: true, methods: ["oauth2-pkce", "token"] },
      beam: { available: false },
      broadcast: { available: true },
      addresses: { modes: ["requested-name"] },
      takeDown: { level: "by-request" },
    },
    dataLocation: ["US"],
    visitorTracking: { tracks: false },
    cost: "free",
    // a status page elsewhere is never fetched, so this fault needs no network
    status: {
      health: at("/healthz"),
      page: faults.crossOrigin ? "https://elsewhere.example/status" : null,
    },
    connect: {
      authorize: at("/connect/authorize"),
      token: at("/connect/token"),
      capabilities: at("/api/v1/account/capabilities"),
    },
    endpoints: {
      site: at("/api/v1/sites/{name}"),
      broadcast: at("/api/v1/sites/{name}/broadcast"),
      jobs: at("/api/v1/jobs/{id}"),
      cancel: at("/api/v1/jobs/{id}/cancel"),
    },
  };
  if (faults.beamsWithoutBeam)
    d.endpoints.beams = at("/api/v1/sites/{name}/beams");
  if (faults.invalid) delete d.cost;
  return d;
}

async function run(faults, extra = {}) {
  const host = await fakeHost(faults);
  try {
    const { results } = await runConformance({
      url: host.origin,
      token: TOKEN,
      connectToken: PASS,
      site: "my-site",
      allowHttpLocalhost: true,
      pollMs: 1,
      timeoutMs: 5000,
      ...extra,
    });
    return Object.fromEntries(results.map((r) => [r.id, r]));
  } finally {
    await host.close();
  }
}

test("the site archive is a gzipped tar with site.json and the page", () => {
  const tar = zlib.gunzipSync(siteArchive());
  assert.equal(tar.length % 512, 0);
  assert.ok(tar.includes(Buffer.from("site.json")));
  assert.ok(tar.includes(Buffer.from("pages/home/index.html")));
  assert.equal(tar.subarray(257, 262).toString(), "ustar");
});

test("a good Waypoint passes every case", async () => {
  const results = await run({});
  for (const item of cases)
    assert.equal(
      results[item.id].status,
      "pass",
      `${item.id}: ${results[item.id].detail.join("; ")}`,
    );
});

test("without a token, site or connected account, those cases are skipped, never passed", async () => {
  const results = await run(
    {},
    { token: undefined, connectToken: undefined, site: undefined },
  );
  for (const id of [
    "capabilities.check",
    "broadcast.accepted",
    "broadcast.idempotent",
    "broadcast.job-states",
    "broadcast.launched",
    "cancel.answers",
  ]) {
    assert.equal(results[id].status, "skip", id);
    assert.ok(results[id].detail[0].startsWith("needs"), id);
  }
  assert.equal(results["definition.valid"].status, "pass");
});

test("plain http is refused unless --allow-http-localhost", async () => {
  const results = await run({}, { allowHttpLocalhost: false });
  assert.equal(results["definition.https"].status, "fail");
});

const broken = [
  ["noCors", "definition.served"],
  ["textPlain", "definition.served"],
  ["invalid", "definition.valid"],
  ["crossOrigin", "definition.same-origin"],
  ["healthDown", "health.answers"],
  ["beamsWithoutBeam", "capabilities.consistent"],
  ["plainError", "errors.readable"],
  ["ignoreKey", "broadcast.idempotent"],
  ["goesBack", "broadcast.job-states"],
  ["noUrl", "broadcast.launched"],
];
for (const [fault, id] of broken) {
  test(`a host with ${fault} fails ${id}`, async () => {
    const results = await run({ [fault]: true });
    assert.equal(
      results[id].status,
      "fail",
      `${id} should fail: ${JSON.stringify(results[id])}`,
    );
  });
}
