import { Luceo } from 'luceo'
import 'luceo/jwt'
import 'luceo/language'
import 'luceo/request-id'
import 'luceo/secure-headers'
import 'luceo/timing'

// These middleware add their variables to `ContextVariableMap` with `declare module`.
// The augmentation must reach `luceo` under `moduleResolution: NodeNext` too.
export const app = new Luceo().get('/', (c) => {
  const jwtPayload: unknown = c.get('jwtPayload')
  const language: string = c.get('language')
  const requestId: string = c.get('requestId')
  const nonce: string | undefined = c.get('secureHeadersNonce')
  const metric: object | undefined = c.get('metric')
  return c.json({ jwtPayload: !!jwtPayload, language, requestId, nonce, hasMetric: !!metric })
})
