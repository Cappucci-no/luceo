# @luceo/service-worker

Service Worker adapter for [Luceo](https://github.com/Cappucci-no/luceo-ts).

```sh
npm i @luceo/service-worker
```

## Migrating from `luceo/service-worker`

The exports are the same. Change the import path:

```diff
- import { handle } from 'luceo/service-worker'
+ import { handle } from '@luceo/service-worker'
```

`luceo/service-worker` is deprecated and will be removed in Luceo v5.

## License

MIT
