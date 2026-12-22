# @luceo/deno

Deno adapter for [Luceo](https://github.com/Cappucci-no/luceo-ts).

```sh
deno add jsr:@luceo/deno
```

The package is also published to npm, so `deno add npm:@luceo/deno` works too.

## Migrating from `luceo/deno`

The exports are the same. Change the import path:

```diff
- import { serveStatic } from 'luceo/deno'
+ import { serveStatic } from '@luceo/deno'
```

`luceo/deno` is deprecated and will be removed in Luceo v5.

## License

MIT
