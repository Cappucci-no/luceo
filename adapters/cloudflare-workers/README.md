# @luceo/cloudflare-workers

Cloudflare Workers adapter for [Luceo](https://github.com/Cappucci-no/luceo-ts).

```sh
npm i @luceo/cloudflare-workers
```

## Migrating from `luceo/cloudflare-workers`

The exports are the same. Change the import path:

```diff
- import { serveStatic } from 'luceo/cloudflare-workers'
+ import { serveStatic } from '@luceo/cloudflare-workers'
```

`luceo/cloudflare-workers` is deprecated and will be removed in Luceo v5.

## License

MIT
