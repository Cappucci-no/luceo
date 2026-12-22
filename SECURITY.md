# Security Policy

## Supported versions

Security fixes are provided for the latest release in the `0.1.x` line. Once a newer minor line is established, it becomes the supported line for security updates.

| Version | Supported |
| ------- | --------- |
| 0.1.x   | ✅        |
| < 0.1.0 | ❌        |

## Reporting a vulnerability

Report suspected vulnerabilities privately through [GitHub Security Advisories](https://github.com/Cappucci-no/luceo/security/advisories/new). Do not open a public GitHub issue, discussion, or pull request before a fix is available.

Please include:

- The affected Luceo version and commit, if known.
- The runtime and platform details.
- A concise reproduction or proof of concept.
- The security impact and any known mitigation.

Reports are handled on a best-effort basis. Maintainers will acknowledge the report, investigate its impact, and coordinate disclosure with the reporter. Credit will be provided unless the reporter prefers otherwise.

Some code is inherited from [Hono](https://github.com/honojs/hono). When a vulnerability also affects Hono, maintainers may coordinate disclosure and remediation with the Hono security team. This repository's advisory channel is the appropriate first point of contact for issues in Luceo's current source.
