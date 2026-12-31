# Contributing

Thank you for helping. This page is the contributor workflow; the technical setup is in [Developer setup](../developer/setup.md),
the test layout in [Testing](../developer/testing.md) and the CI jobs in [CI](../developer/ci.md).

## Ways to contribute

- Pick a scoped task from [Wave issues](../wave-issues.md). Each one has context, the files involved, acceptance criteria and
  the test command, and is sized for one contributor in about a week.
- Report a bug with the commands you ran, the output and your Node.js version (testnet only; remove secrets first).
- Improve the documentation: every page here should be checkable against the code, so corrections that cite the source are
  welcome.
- Review pull requests.

Security issues go to the private channel in [Security policy](security.md), not to public issues.

## Workflow

1. Find or open an issue, and say you are working on it so work is not duplicated.
2. Fork or branch. Keep the change to one concern.
3. Set up the repositories as described in [Developer setup](../developer/setup.md). Egress-mcp changes need the SDK built next
   to it.
4. Write a failing test, then the code ([Adding a feature](../developer/adding-features.md)).
5. Run what CI runs:

   ```sh
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```

6. Update the README, the `docs/` pages and `CHANGELOG.md` for any behaviour change. For the MCP server also update
   `policy.example.yaml` when policy fields change.
7. Open a pull request with the template: `Closes #<issue>`, what changed, how it was tested and the checklist.
8. Respond to review comments; CI must be green before merge.

## Rules

- One focused change per pull request, with [Conventional Commit](https://www.conventionalcommits.org) messages (for example
  `feat(quote): validate firm quotes`, `fix(pay): ...`, `docs: ...`, `test: ...`).
- Behaviour changes need a test. Tests use the local mock anchor and Horizon stand-ins; the default test run must not call public
  networks. Opt-in network tests go behind `EGRESS_TESTNET` and must be read-only.
- Verify Stellar API names against the `@stellar/stellar-sdk` source and developers.stellar.org before using them.
- Policy checks must stay in the MCP server and run before signing. A change that lets a tool argument loosen a limit, skip
  approval or choose a destination will not be accepted.
- Never invent customer data. Receiver values come from the caller.
- Never commit keys, tokens, `.env`, `policy.yaml` or `.egress/`. Testnet and local networks only.
- Do not copy code from other projects without checking the licence and crediting it. The project is Apache-2.0.
- Keep public text factual: state limitations plainly, make no claims you have not verified, and add no names, contacts or
  figures that are not in the repository.

## Pull request checklist

The template asks for:

- `Closes #` with the issue number (Wave points are tracked through it).
- What changed and how it was tested.
- Checked boxes for `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` and the changelog entry.

## Participating through the Stellar Wave

The issues in [Wave issues](../wave-issues.md) are written for the Stellar Wave Program on Drips: maintainers scope them,
contributors work on them through the Wave process, and pull requests reference the issue they close. Follow the
[Drips Wave terms and rules](https://docs.drips.network/wave/terms-and-rules/) when you work on Wave-labelled issues.
Complexity levels used in these repositories are Trivial (100 points), Medium (150) and High (200).

## Maintainers

[Egress90](https://github.com/Egress90) on GitHub. Release steps are in the [Release checklist](../developer/release-checklist.md).
