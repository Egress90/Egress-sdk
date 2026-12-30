# Security

## Reporting

Report vulnerabilities privately through GitHub's "Report a vulnerability" button on this repository's
Security tab. Do not open a public issue.

## Scope

- The SDK signs transactions with the `Signer` you provide and sends payments to the destination and memo the
  receiving anchor returns. Validate the anchor before use; the SDK checks that SEP-10 challenges are signed by the
  anchor's `SIGNING_KEY` and refuses to send tokens over plain HTTP to non-loopback hosts.
- Secrets come from your own configuration. The SDK never logs them; `redact()` removes JWT-shaped and secret-key-shaped
  values from text you log.
- Destinations are validated with the strkey parser. Muxed contract (`W...`) destinations are refused.
- Testnet and local networks only until the project has been reviewed. The SDK is not audited.
