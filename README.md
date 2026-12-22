# Luceo

[![CI](https://github.com/Cappucci-no/luceo/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Cappucci-no/luceo/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/Cappucci-no/luceo)](https://github.com/Cappucci-no/luceo/blob/main/LICENSE)
[![npm](https://img.shields.io/npm/v/luceo)](https://www.npmjs.com/package/luceo)
[![JSR](https://jsr.io/badges/@luceo/luceo)](https://jsr.io/@luceo/luceo)

Luceo is an elegant, type-safe web framework built on Web Standards. It runs on any JavaScript runtime that supports the Web Fetch API: Cloudflare Workers, Deno, Bun, Vercel, AWS Lambda, Lambda@Edge, and Node.js.

Fast, expressive, and typed from route to response.

```ts
import { Luceo } from 'luceo'

const app = new Luceo()

app.get('/', (c) =>
  c.json({ message: 'Hello from Luceo!' }).status(200).header('Cache-Control', 'no-store')
)

export default app
```

## Features

- **Ultrafast** 🚀 — `RegExpRouter` uses a fast, non-linear routing strategy.
- **Lightweight** 🪶 — The `luceo/tiny` preset is under 12 kB, with zero runtime dependencies.
- **Multi-runtime** 🌍 — Write once and run on Cloudflare Workers, Deno, Bun, Vercel, AWS Lambda, Lambda@Edge, and Node.js.
- **Batteries included** 🔋 — A rich middleware ecosystem, custom middleware, and first-class TypeScript support.
- **Expressive replies** 💬 — Build JSON, text, HTML, binary, redirect, XML, and downloadable responses with a fluent, type-safe API.
- **Your choices preserved** 🧰 — Use the full framework or pick the lightweight preset that fits your project.

## Documentation

Project guides live in the [repository documentation](./docs). Read the [source](./src) for the complete public API.

The [`Reply`](./src/reply.ts) API supports chaining `.header()` and `.status()` on replies, and exposes `.toResponse()` when you need a native Fetch `Response`.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) for local development, testing, and Gitmoji commit conventions.

- Use [GitHub Issues](https://github.com/Cappucci-no/luceo/issues) to report bugs and propose features.
- Report security issues privately as described in [SECURITY.md](./SECURITY.md).
- Review [UPSTREAM.md](./UPSTREAM.md) to learn how Luceo tracks its upstream foundation.

## Credits

Luceo is built upon [Hono](https://github.com/honojs/hono), an excellent web framework built on Web Standards.

Special thanks to Yusuke Wada and all Hono contributors for their foundational work.

## License

Luceo is distributed under the MIT License. See [LICENSE](./LICENSE) for details.
