# Luceo

[![GitHub Workflow Status](https://img.shields.io/github/actions/workflow/status/Cappucci-no/luceo-ts/ci.yml?branch=main)](https://github.com/Cappucci-no/luceo-ts/actions)
[![GitHub](https://img.shields.io/github/license/Cappucci-no/luceo-ts)](https://github.com/Cappucci-no/luceo-ts/blob/main/LICENSE)
[![npm](https://img.shields.io/npm/v/luceo)](https://www.npmjs.com/package/luceo)
[![npm](https://img.shields.io/npm/dm/luceo)](https://www.npmjs.com/package/luceo)
[![JSR](https://jsr.io/badges/@luceo/luceo)](https://jsr.io/@luceo/luceo)
[![Bundle Size](https://img.shields.io/bundlephobia/min/luceo)](https://bundlephobia.com/result?p=luceo)
[![Bundle Size](https://img.shields.io/bundlephobia/minzip/luceo)](https://bundlephobia.com/result?p=luceo)
[![GitHub commit activity](https://img.shields.io/github/commit-activity/m/Cappucci-no/luceo-ts)](https://github.com/Cappucci-no/luceo-ts/pulse)
[![GitHub last commit](https://img.shields.io/github/last-commit/Cappucci-no/luceo-ts)](https://github.com/Cappucci-no/luceo-ts/commits/main)
[![codecov](https://codecov.io/github/Cappucci-no/luceo-ts/graph/badge.svg)](https://codecov.io/github/Cappucci-no/luceo-ts)
Luceo is a TypeScript-first fork of Hono, built on Web Standards. It works on any JavaScript runtime: Cloudflare Workers, Fastly Compute, Deno, Bun, Vercel, AWS Lambda, Lambda@Edge, and Node.js.

Fast, but not only fast.

```ts
import { Luceo } from 'luceo'
const app = new Luceo()

app.get('/', (c) => c.text('Luceo!'))

export default app
```

## Features

- **Ultrafast** 🚀 - The router `RegExpRouter` is really fast. Not using linear loops. Fast.
- **Lightweight** 🪶 - The `luceo/tiny` preset is under 12kB. Luceo has zero dependencies and uses only the Web Standard API.
- **Multi-runtime** 🌍 - Works on Cloudflare Workers, Fastly Compute, Deno, Bun, AWS Lambda, Lambda@Edge, or Node.js. The same code runs on all platforms.
- **Batteries Included** 🔋 - Luceo has built-in middleware, custom middleware, and third-party middleware. Batteries included.
- **Delightful DX** 😃 - Super clean APIs. First-class TypeScript support. Now, we've got "Types".

## Documentation

The documentation is available on [github.com/Cappucci-no/luceo-ts](https://github.com/Cappucci-no/luceo-ts).

## Migration

The migration guide is available on [docs/MIGRATION.md](docs/MIGRATION.md).

## Communication

Use [GitHub Discussions](https://github.com/Cappucci-no/luceo-ts/discussions) for questions and support.

## Contributing

Contributions Welcome! You can contribute in the following ways.

- Create an Issue - Propose a new feature. Report a bug.
- Build middleware and libraries - Grow the Luceo ecosystem.
- Share - Share your thoughts on the Blog, X, and others.
- Sponsor - Support the maintainers through GitHub Sponsors: [@yusukebe](https://github.com/sponsors/yusukebe) and [@usualoma](https://github.com/sponsors/usualoma).
- Make your application - Please try to use Luceo.

For more details, see [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

## Contributors

Thanks to [all contributors](https://github.com/Cappucci-no/luceo-ts/graphs/contributors)!

## Authors

Yusuke Wada <https://github.com/yusukebe>

_RegExpRouter_, _SmartRouter_, _LinearRouter_, and _PatternRouter_ are created by Taku Amano <https://github.com/usualoma>

## License

Distributed under the MIT License. See [LICENSE](LICENSE) for more information.
