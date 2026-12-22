# @luceo/netlify

Netlify adapter for [Luceo](https://github.com/Cappucci-no/luceo-ts).

```sh
npm i @luceo/netlify
```

Netlify Edge Functions run on Deno, so the package is also on JSR:

```ts
import { handle } from 'jsr:@luceo/netlify'
```

## Migrating from `luceo/netlify`

The exports are the same. Change the import path:

```diff
- import { handle } from 'luceo/netlify'
+ import { handle } from '@luceo/netlify'
```

`luceo/netlify` is deprecated and will be removed in Luceo v5.

## License

MIT
