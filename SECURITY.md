# Security Policy

This repository is reference infrastructure, not a hardened production service.
See the Scope section of the [`README.md`](README.md) for known gaps (no
authentication, authorization, rate limiting, or secret rotation).

## Supported versions

Only the latest commit on `main` receives fixes.

## Reporting a vulnerability

Please do not open a public issue for security problems.

Report vulnerabilities privately by email to **contact.porosh@aol.com** with:

- A description of the issue and its impact
- Steps to reproduce or a proof of concept
- Affected files, routes, or dependencies
- Any suggested remediation

You should receive a response within 7 days. Please allow time for a fix to be
prepared and released before disclosing the issue publicly.

## Scope

In scope includes, for example:

- Exposing secrets (for example `DEEPSEEK_API_KEY`, `REDIS_URL`) to the browser
- Proxy or backend routes that leak data or allow unintended actions
- Dependency vulnerabilities in the included stack

Out of scope includes issues that are already documented as intentional
limitations in the Scope section (for example, the lack of authentication or
thread ownership checks in this reference implementation).
