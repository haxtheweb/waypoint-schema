# Changelog

All notable changes to this project will be documented in this file. See [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) for commit guidelines.

## Unreleased

### Features

- **Plugins on a launch** (haxtheweb/issues#3563): `liveRuntime.plugins` lists the plugins a host lets a launched site turn on, the `HAX-Plugins` header carries the ones the person agreed to, and a job's `result.plugins` says what came of each. All optional: a definition without `plugins` works as before and is never sent the header. New conformance cases `plugins.header-allowed` and `plugins.only-what-was-asked`.
- **`waypoint-validate` bin:** checks a Waypoint definition or supplier file against the schemas, and a supplier file against the rules a schema can't express (unique ids, one origin, one sign-in). It reuses `scripts/validate.mjs`, reads files as data and fetches nothing. `ajv` and `ajv-formats` are now dependencies, so the bin runs from an installed package.

## 26.12.0 (2026-12-04)
