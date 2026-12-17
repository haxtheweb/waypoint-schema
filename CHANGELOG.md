# Changelog

All notable changes to this project will be documented in this file. See [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) for commit guidelines.

## Unreleased

### Features

- **`waypoint-validate` bin:** checks a Waypoint definition or supplier file against the schemas, and a supplier file against the rules a schema can't express (unique ids, one origin, one sign-in). It reuses `scripts/validate.mjs`, reads files as data and fetches nothing. `ajv` and `ajv-formats` are now dependencies, so the bin runs from an installed package.

## 26.12.0 (2026-12-04)
