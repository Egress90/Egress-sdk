# Contributing

## Setup

You need Node.js 20 or later.

```sh
npm ci
npm run typecheck && npm run lint && npm test && npm run build
```

## Before opening a pull request

Run what CI runs (`.github/workflows/ci.yml`):

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

## Guidelines

- One focused change per pull request, with [Conventional Commit](https://www.conventionalcommits.org) messages.
- Say `Closes #<issue>` in the pull request.
- Behaviour changes need a test. Tests use local mock anchor and Horizon servers (`test/anchor.ts`); do not call
  public networks from the default test run. Opt-in network tests go behind `EGRESS_TESTNET`.
- Verify Stellar API names against the `@stellar/stellar-sdk` source and developers.stellar.org.
- Never commit keys, tokens or `.env` files. Testnet and local networks only.
- Update `README.md`, `docs/` and `CHANGELOG.md` when behaviour changes.

Open work is listed in [docs/wave-issues.md](docs/wave-issues.md).
