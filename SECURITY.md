# Reporting a security issue

Cell 0.4.0-beta.4 is an experimental prerelease. Use local, trusted programs and peers. The project has no published security support window for older revisions.

## Report privately

Use **Report a vulnerability** in the [repository security area](https://github.com/LeonardoDelPriore/Cell/security) if the option is available. If it is unavailable, ask the maintainers for a private contact channel without including any vulnerability details in the request.

Include the revision, operating system, Node.js version, affected component and a minimal reproduction in a private environment. Redact credentials, personal information, machine addresses and any private data in Dream snapshots or traces. Keep sensitive details out of public issues, pull requests and screenshots.

## Local development

- Keep Studio and the Machine on loopback for the introductory examples.
- Use only peers you trust. A Machine identifier and version describe a peer. They do not authenticate it.
- Treat a live trace as program data. Review it before sharing.
- Structured FIFO entries use an ephemeral execution key. Endpoints, SIGNAL, Dream, traces and source files can contain readable values. Protect access to the processes and to Studio.
- For network bridges use TLS 1.3 with mutual certificate verification. Configure a dedicated trust root and separate endpoint identities via `CELL_BRIDGE_CA`, `CELL_BRIDGE_CERT` and `CELL_BRIDGE_KEY`. Any accepted peer can submit Cell code. Restrict network access accordingly. Plain TCP is limited to loopback.
- Stop test programs with **Termina**. Disconnecting Studio leaves programs running.
- Review the [runtime configuration](docs!syntax.md) before changing network settings. The prototype does not provide a complete isolation boundary for untrusted programs.
