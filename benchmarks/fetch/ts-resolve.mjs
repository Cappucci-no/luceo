// Resolve extensionless TypeScript imports (e.g. `./request` -> `./request.ts`)
// so that Node's built-in type stripping can run luceo's src directly.
// Import this once at the top of a bench file, then load luceo via dynamic import().
// No-op on Bun, which resolves extensionless imports natively.
import * as mod from 'node:module'

if (typeof mod.registerHooks === 'function') {
  mod.registerHooks({
    resolve(specifier, context, nextResolve) {
      try {
        return nextResolve(specifier, context)
      } catch (err) {
        if (specifier.startsWith('.') || specifier.startsWith('file:')) {
          for (const suffix of ['.ts', '/index.ts']) {
            try {
              return nextResolve(specifier + suffix, context)
            } catch {
              // try the next suffix
            }
          }
        }
        throw err
      }
    },
  })
}
