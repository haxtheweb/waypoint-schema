#!/usr/bin/env node
// Runs the conformance suite against a live Waypoint and prints each case.
//
//   npm run conformance -- --url https://sites.example.edu
//     [--definition <url>]        a bridge's definition, if not at /.well-known/waypoint.json
//     [--waypoint <id>]           test this Waypoint from the host's supplier file
//     [--token <token>]           may launch --site (or WAYPOINT_TOKEN)
//     [--site <name>]             the site the broadcast cases launch
//     [--connect-token <token>]   a connected account's access token (or WAYPOINT_CONNECT_TOKEN)
//     [--origin <origin>]         sent as Origin, for hosts that answer only listed websites
//     [--allow-http-localhost]    test a Waypoint on this computer over plain http
//     [--timeout <seconds>]       how long to follow a job (default 120)
//
// Exits 1 if any case fails. Skipped cases say what they need.
import { runConformance } from "./conformance.mjs";

const args = process.argv.slice(2);
const options = {};
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  const value = () => {
    const next = args[++i];
    if (next === undefined) {
      console.error(`${arg} needs a value`);
      process.exit(2);
    }
    return next;
  };
  if (arg === "--url") options.url = value();
  else if (arg === "--definition") options.definitionUrl = value();
  else if (arg === "--waypoint") options.waypoint = value();
  else if (arg === "--token") options.token = value();
  else if (arg === "--site") options.site = value();
  else if (arg === "--connect-token") options.connectToken = value();
  else if (arg === "--origin") options.origin = value();
  else if (arg === "--allow-http-localhost") options.allowHttpLocalhost = true;
  else if (arg === "--timeout") options.timeoutMs = Number(value()) * 1000;
  else {
    console.error(`Unknown option ${arg}`);
    process.exit(2);
  }
}
options.token ??= process.env.WAYPOINT_TOKEN;
options.connectToken ??= process.env.WAYPOINT_CONNECT_TOKEN;
if (!options.url && !options.definitionUrl) {
  console.error("Usage: npm run conformance -- --url https://<waypoint>");
  process.exit(2);
}

const { results } = await runConformance(options);
const label = { pass: "ok  ", fail: "FAIL", skip: "skip" };
const width = Math.max(...results.map((r) => r.id.length));
console.log(`Waypoint conformance: ${options.definitionUrl || options.url}\n`);
for (const result of results) {
  console.log(
    `${label[result.status]}  ${result.id.padEnd(width)}  ${result.title}`,
  );
  for (const line of result.detail)
    console.log(`${" ".repeat(width + 8)}${line}`);
}
const count = (status) => results.filter((r) => r.status === status).length;
console.log(
  `\n${results.length} cases: ${count("pass")} passed, ${count("fail")} failed, ${count("skip")} skipped`,
);
process.exitCode = count("fail") ? 1 : 0;
