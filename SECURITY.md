# Security Policy

## Reporting a vulnerability

Please do **not** open a public issue for a security vulnerability.

Report vulnerabilities privately by emailing **ricardo@yonkolevel.com**, or by
using GitHub's private vulnerability reporting if enabled for this repository.

Please include:

- A clear description of the issue and its impact
- Steps to reproduce, or a proof of concept if available
- The affected version(s)
- Any suggested remediation

We will acknowledge receipt and aim to provide an initial assessment promptly.
Please allow a reasonable window for a fix before disclosing details publicly.

## Supported versions

| Version | Supported |
|---|---|
| Latest release (`main`) | ✅ |

Security fixes are published as patch releases. Older versions are not
separately maintained.

## Scope

- The desktop application (Go/Wails backend, React frontend) and the CLI
  (`cmd/midiscout-cli`).
- Out of scope: the public GitHub repository contents, docs, and examples
  (which are informational), unless they enable an exploit.

There is no bug bounty program at this time.
