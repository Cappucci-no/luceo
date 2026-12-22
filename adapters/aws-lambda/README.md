# @luceo/aws-lambda

AWS Lambda adapter for [Luceo](https://github.com/Cappucci-no/luceo-ts).

```sh
npm i @luceo/aws-lambda
```

## Migrating from `luceo/aws-lambda`

The exports are the same. Change the import path:

```diff
- import { handle } from 'luceo/aws-lambda'
+ import { handle } from '@luceo/aws-lambda'
```

`luceo/aws-lambda` is deprecated and will be removed in Luceo v5.

## License

MIT
