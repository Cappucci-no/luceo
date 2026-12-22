# Contributing to Luceo

Contributions are welcome: bug reports, documentation fixes, tests, and focused improvements all help.

## Issues and pull requests

- Search [existing issues](https://github.com/Cappucci-no/luceo/issues) before opening a new one.
- Bug reports should include the Luceo version, runtime, a minimal reproduction, and observed versus expected behavior.
- For larger API or behavioral changes, open an issue to discuss the design before investing in a pull request.
- Keep pull requests focused. Add tests for behavior changes and update documentation when the public API changes.
- Report security vulnerabilities privately according to [SECURITY.md](./SECURITY.md), not in a public issue.

AI-assisted contributions are welcome. The author is responsible for reviewing every line, verifying the tests, and ensuring the contribution respects third-party licenses and attribution.

## Local development

Luceo uses [pnpm](https://pnpm.io/) for workspace management and [Bun](https://bun.sh/) for adapter builds and tests. Install the versions listed in `.tool-versions`, then run:

```sh
git clone https://github.com/Cappucci-no/luceo.git
cd luceo
pnpm install --frozen-lockfile
pnpm test
```

Useful checks:

```sh
pnpm run format       # check formatting
pnpm run lint         # check lint rules
pnpm run build        # build the root package and run publint
pnpm run test:adapters
```

Some upstream color and logger tests expect ANSI color to be enabled. If your shell exports `NO_COLOR=1` and those tests fail for that reason, run `env -u NO_COLOR pnpm test`.

## Commit style: Gitmoji

Luceo uses [Gitmoji](https://gitmoji.dev/) for every commit:

```text
<gitmoji> <type>(optional scope): <short imperative summary>
```

Examples:

```text
✨ feat(router): add typed route helpers
🐛 fix(reply): preserve headers when status changes
📝 docs: explain upstream synchronization
♻️ refactor: simplify middleware composition
🔧 chore: update release configuration
```

Choose the emoji that describes the intent of the commit. Keep commits focused so the history stays readable and release notes can be assembled from it. Release commits use `🔖 chore(adapters): release ...` or `🔖 chore(release): v...`.

## Upstream

Luceo is an independent project built on Hono. Keep the original copyright and license notices intact. Before syncing an upstream change, follow [UPSTREAM.md](./UPSTREAM.md); upstream commits can use their own conventions, while Luceo commit messages follow Gitmoji.

By contributing, you agree that your contributions are licensed under the repository's MIT License.
