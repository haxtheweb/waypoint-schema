// The Waypoint conformance suite: checks a live native Waypoint against this
// spec over HTTP. The cases and what they expect are in cases.json; this file
// holds the check for each one. run.mjs is the command line.
//
// Cases that need something the caller didn't give (a token, a site name, a
// connected account) are skipped and say why. They never pass by default.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const { expect, cases } = JSON.parse(
  fs.readFileSync(path.join(here, "cases.json"), "utf8"),
);
export { cases };

// One validator per schema in schemas/, by short name ("waypoint", "job", …).
function validators() {
  const ajv = new Ajv2020({
    allErrors: true,
    strict: true,
    strictTypes: false,
    strictRequired: false,
  });
  addFormats(ajv);
  const ids = {};
  for (const name of fs.readdirSync(path.join(root, "schemas")).sort()) {
    if (!name.endsWith(".schema.json")) continue;
    const schema = JSON.parse(
      fs.readFileSync(path.join(root, "schemas", name), "utf8"),
    );
    ajv.addSchema(schema, name);
    ids[name.replace(/\.schema\.json$/, "")] = schema.$id;
  }
  return (name, value) => {
    const validate = ajv.getSchema(ids[name]);
    return validate(value)
      ? []
      : validate.errors.map((e) => `${e.instancePath || "/"} ${e.message}`);
  };
}

// ---- a tiny site archive: a gzip-compressed tar of fixtures/site ----

function tarHeader(name, size) {
  const block = Buffer.alloc(512);
  block.write(name, 0, 100, "utf8");
  block.write("0000644\0", 100);
  block.write("0000000\0", 108);
  block.write("0000000\0", 116);
  block.write(size.toString(8).padStart(11, "0") + "\0", 124);
  block.write("00000000000\0", 136);
  block.write("        ", 148);
  block.write("0", 156);
  block.write("ustar\0", 257);
  block.write("00", 263);
  let sum = 0;
  for (const byte of block) sum += byte;
  block.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return block;
}

function filesUnder(dir, prefix = "") {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) =>
      entry.isDirectory()
        ? filesUnder(path.join(dir, entry.name), `${prefix}${entry.name}/`)
        : [{ name: prefix + entry.name, file: path.join(dir, entry.name) }],
    );
}

// The fixture site as a site archive (site.json at its root).
// `more` adds files: { "path/in/site": "text" }.
export function siteArchive(
  dir = path.join(here, "fixtures", "site"),
  more = {},
) {
  const parts = [];
  const files = filesUnder(dir)
    .map(({ name, file }) => ({ name, data: fs.readFileSync(file) }))
    .concat(
      Object.entries(more).map(([name, text]) => ({
        name,
        data: Buffer.from(text, "utf8"),
      })),
    );
  for (const { name, data } of files) {
    parts.push(tarHeader(name, data.length), data);
    const pad = (512 - (data.length % 512)) % 512;
    if (pad) parts.push(Buffer.alloc(pad));
  }
  parts.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(parts));
}

// ---- helpers ----

const isLocal = (hostname) =>
  hostname === "localhost" ||
  hostname === "127.0.0.1" ||
  hostname.endsWith(".localhost");

function schemeProblem(url, allowHttpLocalhost) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return `${url} is not a URL`;
  }
  if (parsed.protocol === "https:") return null;
  if (parsed.protocol === "http:" && isLocal(parsed.hostname)) {
    return allowHttpLocalhost
      ? null
      : `${url} is plain http; pass --allow-http-localhost to test a local Waypoint`;
  }
  return `${url} is not https`;
}

// Every URL the definition lists in connect, status and endpoints.
function listedUrls(definition) {
  const out = [];
  for (const block of ["connect", "status", "endpoints"]) {
    for (const [key, value] of Object.entries(definition[block] || {})) {
      if (typeof value === "string")
        out.push({ where: `${block}.${key}`, url: value });
    }
  }
  return out;
}

// The checks a definition's text can answer by itself, used for the Waypoint
// under test and for each Waypoint in a supplier file.
const isAvailable = (definition, name) =>
  Boolean(definition?.capabilities?.[name]?.available);

function httpsProblems(definition, definitionUrl, allowHttpLocalhost) {
  return [definitionUrl, ...listedUrls(definition).map((u) => u.url)]
    .filter(Boolean)
    .map((u) => schemeProblem(u, allowHttpLocalhost))
    .filter(Boolean);
}

function originProblems(definition, home) {
  return listedUrls(definition)
    .filter(({ url: u }) => {
      try {
        return new URL(u).origin !== home;
      } catch {
        return true;
      }
    })
    .map(({ where, url: u }) => `${where} (${u}) is not on ${home}`);
}

function capabilityProblems(d) {
  const e = d.endpoints || {};
  const problems = [];
  if (isAvailable(d, "beam")) {
    for (const key of ["beams", "beam"])
      if (!e[key])
        problems.push(`beam is available but endpoints.${key} is missing`);
  } else {
    for (const key of ["beams", "beam"])
      if (e[key])
        problems.push(`endpoints.${key} is listed but beam is not available`);
  }
  if (isAvailable(d, "broadcast") && !e.broadcast)
    problems.push("broadcast is available but endpoints.broadcast is missing");
  if (!isAvailable(d, "broadcast") && e.broadcast)
    problems.push(
      "endpoints.broadcast is listed but broadcast is not available",
    );
  const methods = d.capabilities?.authenticate?.methods || [];
  if (d.connect && !methods.includes("oauth2-pkce"))
    problems.push(
      "connect is listed but authenticate.methods has no oauth2-pkce",
    );
  if (!d.connect && methods.includes("oauth2-pkce"))
    problems.push(
      "authenticate.methods has oauth2-pkce but there is no connect block",
    );
  return problems;
}

// What one header check found wrong with a well-known file's answer.
function servedProblems(got) {
  const problems = [];
  if (got.status !== 200) problems.push(`answered ${got.status}, not 200`);
  const type = String(got.headers.get("content-type") || "")
    .split(";")[0]
    .trim();
  if (type !== expect.contentType)
    problems.push(`Content-Type is "${type}", not ${expect.contentType}`);
  if (got.headers.get("access-control-allow-origin") !== expect.allowOrigin)
    problems.push(
      `Access-Control-Allow-Origin is "${got.headers.get("access-control-allow-origin")}", not ${expect.allowOrigin}`,
    );
  return problems;
}

const fill = (template, values) =>
  template.replace(/\{(name|id|beam)\}/g, (_, key) =>
    encodeURIComponent(values[key] ?? ""),
  );

async function answer(response) {
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  return { status: response.status, headers: response.headers, text, body };
}

const readableError = (body) =>
  body &&
  typeof body === "object" &&
  typeof body.error === "string" &&
  body.error.trim().length > 0;

// ---- the run ----

export async function runConformance(options) {
  const {
    url,
    definitionUrl,
    token,
    connectToken,
    origin,
    site,
    waypoint,
    allowHttpLocalhost = false,
    timeoutMs = 120000,
    pollMs = 250,
    fetch: fetchImpl = globalThis.fetch,
  } = options;
  const check = validators();
  const results = [];
  const state = {};

  const request = async (target, init = {}) => {
    const headers = { accept: "application/json", ...(init.headers || {}) };
    if (origin) headers.origin = origin;
    return answer(
      await fetchImpl(target, { redirect: "manual", ...init, headers }),
    );
  };
  const auth = (pass) => (pass ? { authorization: `Bearer ${pass}` } : {});
  const available = (name) => isAvailable(state.definition, name);
  const offered = () =>
    available("liveRuntime")
      ? state.definition.capabilities.liveRuntime.plugins || []
      : [];
  const supplierWaypoints = () =>
    Array.isArray(state.supplier?.waypoints)
      ? state.supplier.waypoints.filter((w) => w && typeof w === "object")
      : [];

  // Why a case can't run, or null when it can. The supplier cases and
  // definition.served don't need a definition already read.
  function missing(needs = [], standalone = false) {
    if (!standalone && !state.definition)
      return "needs the definition, which could not be read";
    for (const need of needs) {
      if (need === "url" && !url)
        return "needs --url: the supplier file is read from the host's origin";
      if (need === "supplier" && !state.supplier)
        return "needs the supplier file, which could not be read";
      if (need === "connect" && !state.definition.connect)
        return "the definition has no connect block";
      if (need === "connectToken" && !connectToken)
        return "needs a connected account's access token (--connect-token)";
      if (need === "broadcast" && !available("broadcast"))
        return "broadcast is not available here";
      if (need === "token" && !token)
        return "needs a token that may launch the site (--token)";
      if (need === "site" && !site) return "needs a site name (--site)";
      if (need === "origin" && !origin)
        return "needs a website the host answers (--origin)";
      if (need === "plugins" && !offered().length)
        return "the definition lists no liveRuntime.plugins";
    }
    return null;
  }

  const checks = {
    async "supplier.served"() {
      const target = new URL(expect.supplierWellKnown, url).toString();
      state.supplierUrl = target;
      const got = await request(target);
      const problems = servedProblems(got);
      if (got.status === 200 && got.body && typeof got.body === "object")
        state.supplier = got.body;
      else if (got.status === 200) problems.push("the body is not JSON");
      return problems;
    },
    async "supplier.valid"() {
      return check("waypoint-supplier", state.supplier);
    },
    async "supplier.names"() {
      const seen = new Set();
      const problems = [];
      for (const w of supplierWaypoints()) {
        if (seen.has(w.id)) problems.push(`the id "${w.id}" is listed twice`);
        seen.add(w.id);
      }
      return problems;
    },
    async "supplier.one-origin"() {
      const home = new URL(state.supplierUrl).origin;
      return supplierWaypoints().flatMap((w) =>
        originProblems(w.definition || {}, home).map((p) => `${w.id}: ${p}`),
      );
    },
    async "supplier.one-sign-in"() {
      const signing = supplierWaypoints().filter((w) =>
        (w.definition?.capabilities?.authenticate?.methods || []).includes(
          "oauth2-pkce",
        ),
      );
      if (signing.length < 2) return [];
      const [first, ...rest] = signing;
      const problems = [];
      for (const w of rest)
        for (const key of ["authorize", "token"])
          if (w.definition.connect?.[key] !== first.definition.connect?.[key])
            problems.push(
              `${w.id}: connect.${key} (${w.definition.connect?.[key]}) is not ${first.id}'s (${first.definition.connect?.[key]})`,
            );
      return problems;
    },
    async "supplier.each-waypoint"() {
      const all = supplierWaypoints();
      if (!all.length) return ["the supplier file lists no Waypoints"];
      return all.flatMap((w) =>
        [
          ...httpsProblems(w.definition || {}, null, allowHttpLocalhost),
          ...capabilityProblems(w.definition || {}),
        ].map((p) => `${w.id}: ${p}`),
      );
    },
    async "definition.served"() {
      // One Waypoint from the supplier file, by its id.
      if (waypoint && !definitionUrl) {
        if (!state.supplier)
          return [
            `--waypoint ${waypoint} needs the supplier file, which could not be read`,
          ];
        const found = supplierWaypoints().find((w) => w.id === waypoint);
        if (!found)
          return [`the supplier file lists no Waypoint "${waypoint}"`];
        state.definition = found.definition;
        state.definitionUrl = state.supplierUrl;
        return [];
      }
      const target = definitionUrl || new URL(expect.wellKnown, url).toString();
      state.definitionUrl = target;
      const got = await request(target);
      // A host may serve only its supplier file (SPEC: "may also keep
      // serving" waypoint.json). Then its first Waypoint is the one tested.
      const first = supplierWaypoints()[0];
      if (!definitionUrl && got.status === 404 && first?.definition) {
        state.definition = first.definition;
        state.definitionUrl = state.supplierUrl;
        return [];
      }
      const problems = servedProblems(got);
      if (got.body && typeof got.body === "object") state.definition = got.body;
      else problems.push("the body is not JSON");
      return problems;
    },
    async "definition.valid"() {
      const problems = check("waypoint", state.definition);
      if (state.definition.kind === "adapter")
        problems.push("an adapter has no HTTP API to test");
      return problems;
    },
    async "definition.https"() {
      return httpsProblems(
        state.definition,
        state.definitionUrl,
        allowHttpLocalhost,
      );
    },
    async "definition.same-origin"() {
      return originProblems(
        state.definition,
        new URL(state.definitionUrl).origin,
      );
    },
    async "health.answers"() {
      const target = state.definition.status?.health;
      if (!target) return ["the definition has no status.health"];
      const got = await request(target);
      const problems = [];
      if (got.status !== 200) problems.push(`answered ${got.status}, not 200`);
      if (got.body === undefined) problems.push("the body is not JSON");
      else problems.push(...check("health", got.body));
      return problems;
    },
    async "capabilities.consistent"() {
      return capabilityProblems(state.definition);
    },
    async "capabilities.check"() {
      const got = await request(state.definition.connect.capabilities, {
        headers: auth(connectToken),
      });
      if (got.status !== 200) return [`answered ${got.status}, not 200`];
      return check("capabilities-check", got.body);
    },
    async "errors.readable"() {
      const jobs = state.definition.endpoints?.jobs;
      if (!jobs) return ["the definition has no endpoints.jobs"];
      const got = await request(fill(jobs, { id: expect.missingJobId }), {
        headers: auth(token),
      });
      const problems = [];
      if (got.status < 400 || got.status > 499)
        problems.push(`answered ${got.status}, not a 4xx`);
      if (!readableError(got.body))
        problems.push('the body is not { "error": "<reason>" }');
      return problems;
    },
    async "broadcast.accepted"() {
      state.archive = siteArchive();
      state.key = `conformance-${crypto.randomBytes(12).toString("hex")}`;
      const send = () =>
        request(fill(state.definition.endpoints.broadcast, { name: site }), {
          method: "POST",
          headers: {
            ...auth(token),
            "content-type": expect.archiveType,
            "idempotency-key": state.key,
          },
          body: state.archive,
        });
      state.send = send;
      const got = await send();
      const problems = [];
      if (got.status !== 202) problems.push(`answered ${got.status}, not 202`);
      const shape = check("job", got.body);
      problems.push(...shape);
      if (!shape.length) {
        if (got.body.job.kind !== "broadcast")
          problems.push(
            `the job's kind is ${got.body.job.kind}, not broadcast`,
          );
        state.job = got.body.job;
      }
      if (readableError(got.body)) problems.push(`error: ${got.body.error}`);
      return problems;
    },
    async "broadcast.idempotent"() {
      if (!state.job) return ["broadcast.accepted did not give a job"];
      const got = await state.send();
      if (got.status !== 200 && got.status !== 202)
        return [`answered ${got.status}, not 202 (or 200)`];
      const shape = check("job", got.body);
      if (shape.length) return shape;
      return got.body.job.id === state.job.id
        ? []
        : [`answered a new job (${got.body.job.id}), not ${state.job.id}`];
    },
    async "broadcast.job-states"() {
      if (!state.job) return ["broadcast.accepted did not give a job"];
      const target = fill(state.definition.endpoints.jobs, {
        id: state.job.id,
      });
      const seen = [state.job.state];
      const started = Date.now();
      let job = state.job;
      while (!expect.endStates.includes(job.state)) {
        if (Date.now() - started > timeoutMs)
          return [`still ${job.state} after ${timeoutMs / 1000} s`];
        await new Promise((resolve) => setTimeout(resolve, pollMs));
        const got = await request(target, { headers: auth(token) });
        if (got.status !== 200)
          return [`GET endpoints.jobs answered ${got.status}, not 200`];
        const shape = check("job", got.body);
        if (shape.length) return shape;
        if (got.body.job.id !== state.job.id)
          return [
            `GET endpoints.jobs answered job ${got.body.job.id}, not ${state.job.id}`,
          ];
        const previous = job.state;
        job = got.body.job;
        if (expect.jobOrder[job.state] < expect.jobOrder[previous])
          return [`state went back from ${previous} to ${job.state}`];
        if (job.state !== seen[seen.length - 1]) seen.push(job.state);
      }
      state.finished = job;
      state.seen = seen;
      return [];
    },
    async "broadcast.launched"() {
      const job = state.finished;
      if (!job) return ["the job did not end"];
      if (job.state !== "done")
        return [`ended ${job.state}${job.error ? `: ${job.error}` : ""}`];
      if (!job.result || typeof job.result.url !== "string")
        return ["the done job's result has no url"];
      try {
        new URL(job.result.url);
      } catch {
        return [`result.url (${job.result.url}) is not a URL`];
      }
      return [];
    },
    async "cancel.answers"() {
      const cancel = state.definition.endpoints?.cancel;
      if (!cancel) return ["the definition has no endpoints.cancel"];
      if (!state.job) return ["broadcast.accepted did not give a job"];
      const got = await request(fill(cancel, { id: state.job.id }), {
        method: "POST",
        headers: auth(token),
      });
      if (got.status === 200) {
        const shape = check("job", got.body);
        if (shape.length) return shape;
        return got.body.job.id === state.job.id
          ? []
          : [`answered job ${got.body.job.id}, not ${state.job.id}`];
      }
      const ended =
        state.finished && expect.endStates.includes(state.finished.state);
      if (
        ended &&
        got.status >= 400 &&
        got.status <= 499 &&
        readableError(got.body)
      )
        return [];
      return [
        `answered ${got.status}; expected 200 and the job, or a readable 4xx for a job that has ended`,
      ];
    },
    async "plugins.header-allowed"() {
      const got = await request(
        fill(state.definition.endpoints.broadcast, { name: site }),
        {
          method: "OPTIONS",
          headers: {
            "access-control-request-method": "POST",
            "access-control-request-headers": `authorization,content-type,idempotency-key,${expect.pluginsHeader}`,
          },
        },
      );
      const allowed = String(
        got.headers.get("access-control-allow-headers") || "",
      )
        .toLowerCase()
        .split(",")
        .map((name) => name.trim());
      const problems = [];
      if (got.status < 200 || got.status > 299)
        problems.push(`the preflight answered ${got.status}`);
      // "*" doesn't cover a request with credentials, so it has to be named
      if (!allowed.includes(expect.pluginsHeader))
        problems.push(
          `Access-Control-Allow-Headers is "${allowed.join(", ")}", without ${expect.pluginsHeader}`,
        );
      return problems;
    },
    async "plugins.only-what-was-asked"() {
      const sent = await request(
        fill(state.definition.endpoints.broadcast, { name: site }),
        {
          method: "POST",
          headers: {
            ...auth(token),
            "content-type": expect.archiveType,
            "idempotency-key": `conformance-${crypto.randomBytes(12).toString("hex")}`,
            [expect.pluginsHeader]: expect.missingPlugin,
          },
          // the site had every offered plugin on; the header asks for none
          body: siteArchive(undefined, {
            "_config/plugins/enabled.json": JSON.stringify({
              schemaVersion: 1,
              enabled: offered(),
            }),
          }),
        },
      );
      if (sent.status !== 202) return [`answered ${sent.status}, not 202`];
      let shape = check("job", sent.body);
      if (shape.length) return shape;
      let job = sent.body.job;
      const started = Date.now();
      while (!expect.endStates.includes(job.state)) {
        if (Date.now() - started > timeoutMs)
          return [`still ${job.state} after ${timeoutMs / 1000} s`];
        await new Promise((resolve) => setTimeout(resolve, pollMs));
        const got = await request(
          fill(state.definition.endpoints.jobs, { id: job.id }),
          { headers: auth(token) },
        );
        shape = check("job", got.body);
        if (shape.length) return shape;
        job = got.body.job;
      }
      if (job.state !== "done")
        return [`ended ${job.state}${job.error ? `: ${job.error}` : ""}`];
      const plugins = job.result.plugins;
      if (!plugins) return ["the done job's result has no plugins"];
      const problems = [];
      if (!plugins.skipped.some((entry) => entry.id === expect.missingPlugin))
        problems.push(`${expect.missingPlugin} is not in skipped`);
      if (plugins.enabled.length)
        problems.push(
          `turned on without asking: ${plugins.enabled.join(", ")}`,
        );
      return problems;
    },
  };

  for (const item of cases) {
    const standalone =
      item.id === "definition.served" || item.id.startsWith("supplier.");
    const why = missing(item.needs, standalone);
    if (why) {
      results.push({ ...item, status: "skip", detail: [why] });
      continue;
    }
    let problems;
    try {
      problems = await checks[item.id]();
    } catch (error) {
      problems = [`could not run: ${error.message}`];
    }
    results.push({
      ...item,
      status: problems.length ? "fail" : "pass",
      detail: problems,
    });
  }
  return { results, seen: state.seen || null };
}
