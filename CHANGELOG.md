# Changelog

All notable changes to Luceo are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and Luceo uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-22

### Added

- Initial standalone Luceo release, built on Hono 5.0.5 at commit `602ee7762c7fe2e1152a64ab963fdd38f190c0a7`.
- Deferred `Reply` responses for JSON, text, HTML, binary bodies, redirects, XML, downloads, and empty responses.
- Fluent postfix response customization with `.header()`, `.append()`, `.status()`, and `.toResponse()`.
- Type-level response status and format tracking, including in the RPC client.
- Luceo branding for the root package, runtime adapters, documentation, and release tooling.
- Independent contribution, security, maintenance, and upstream-tracking policies.

### Changed

- Renamed the framework and public classes to Luceo while retaining Hono's full Git history as the upstream foundation.
- Established independent versioning at `0.1.0` for Luceo and `@luceo/*` adapter packages.
- Added dual copyright attribution for Luceo contributors and the original Hono contributors under the MIT License.
