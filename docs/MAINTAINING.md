# Maintaining

Notes for maintainers of this repository.

## Adapters

Runtime adapters live in `adapters/*` and are published as separate packages (`@luceo/bun`, ...). Each directory is a pnpm workspace package. The root package is `luceo` itself.

## Releases

Luceo has an independent version line. The root `package.json`, `jsr.json`, and adapter manifests in the repository start the `0.1.0` line. A root release uses a `v<version>` tag and is published by `.github/workflows/release.yml` only from `Cappucci-no/luceo`.

Before the first automated publish, configure the npm Trusted Publisher for `luceo` and each adapter on npmjs.com with repository `Cappucci-no/luceo` and workflow `release.yml`. For JSR, create the `@luceo/luceo` package if it does not exist and link the same repository. These external publisher settings are not stored in Git.

To prepare a root release, update the version in `package.json` and `jsr.json`, add the release notes to `CHANGELOG.md`, run the checks, and commit with Gitmoji. Create and push an annotated tag:

```sh
git tag -a v0.1.0 -m "v0.1.0"
git push origin v0.1.0
```

Review the staged npm version and approve it on npm before relying on the release. Adapter releases use the separate process below.

### Preview packages

The `cr` workflow is opt-in. After installing the [pkg.pr.new GitHub App](https://github.com/apps/pkg-pr-new) on this repository, create an Actions repository variable named `PKG_PR_NEW_ENABLED` with value `true`. Until then, the preview job is skipped.

### Layout

```
adapters/bun/
  src/            # imports luceo via `luceo`, `luceo/ws`, ... (workspace link)
  src/*.test.ts   # runs with `bun test`
  package.json    # peerDependencies: luceo >=x.y.z
  vite.config.ts  # `vp pack` config (ESM only)
```

### Commands

From the repository root:

```sh
pnpm run build:adapters   # build every adapter
pnpm run test:adapters    # tsc + bun test for every adapter
pnpm --filter @luceo/bun run test
```

CI runs `ci-adapters.yml` for changes under `adapters/**` (and `src/**`, since adapters depend on `luceo`). The main `ci.yml` skips changes that only touch `adapters/**`.

### Versioning

- Adapter versions are independent from `luceo`. Do not bump them when `luceo` is released.
- Compatibility is expressed by `peerDependencies.luceo` in each adapter. Raise the lower bound when an adapter starts using something newer.
- Git tags are `@luceo/<name>@<version>`. Only `luceo` uses `v<version>`.

### Releasing

```sh
pnpm run release:adapter bun patch   # or minor, major, or an exact x.y.z
```

This bumps `adapters/bun/package.json`, creates a Gitmoji release commit (`🔖 chore(adapters): release ...`), creates an annotated tag `@luceo/bun@<version>` and pushes. The `release.yml` workflow then packs the adapter and runs `npm stage publish`. Approve the staged version on npm (2FA) to make it public.

At the end the script prints a release-note draft built from the commits that touched `adapters/bun` since the previous adapter tag, plus a prefilled GitHub "new release" link. Creating a GitHub Release is optional.

### JSR

`@luceo/deno` and `@luceo/netlify` are also published to JSR. Each has a `deno.json` that is the JSR package config: its `imports`
map `luceo` to `jsr:@luceo/luceo`. Its `version` is kept in sync with releases. The `release.yml` workflow writes the version from the tag into `deno.json` and runs `deno publish` when the tagged adapter has a `deno.json`.
Before the first release, create the package on jsr.io under the `@luceo` scope and link the `Cappucci-no/luceo`
repository so the workflow can publish with OIDC. `deno publish --dry-run --set-version 0.0.1` in the adapter directory checks the package locally (`--set-version` is fine for a dry run; the real publish needs the version in `deno.json`).

Tests under `adapters/deno/test` run on Deno (`pnpm --filter @luceo/deno run test:deno`) with `test/deno.json`,
which maps `luceo` to the working tree instead.

### Adding a new adapter

1. Copy `adapters/bun` as `adapters/<name>` and adjust `package.json` (`name`, `description`) and the sources.
2. The workspace picks it up automatically (`pnpm-workspace.yaml` has `adapters/*`).
3. **First publish is manual.** See below.
4. From the second release on, use `pnpm run release:adapter <name> <bump>`.

#### First publish of a new adapter

npm only allows a Trusted Publisher on a package that already exists, so the first version is published from a maintainer's machine:

1. Set the version in `adapters/<name>/package.json` and merge it.
2. Build it: `pnpm --filter @luceo/<name> run build` (`pnpm publish` does not build).
3. In `adapters/<name>`, run `pnpm publish --access public` with your npm 2FA.
4. On npmjs.com, open the package settings and add a Trusted Publisher: repository `Cappucci-no/luceo`, workflow `release.yml`.
