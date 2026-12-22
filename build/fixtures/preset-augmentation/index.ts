import { Luceo as QuickLuceo } from 'luceo/quick'
import { Luceo } from 'luceo/tiny'
import 'luceo/jwk'
import 'luceo/jwt'
import 'luceo/language'
import 'luceo/request-id'
import 'luceo/secure-headers'
import 'luceo/timing'

export const app = new Luceo().get('/', (c) => {
  const jwtPayload: unknown = c.get('jwtPayload')
  const language: string = c.get('language')
  const requestId: string = c.var.requestId
  const nonce: string | undefined = c.get('secureHeadersNonce')
  const metric: object | undefined = c.get('metric')
  // @ts-expect-error unknown keys stay invalid
  c.get('unknownKey')
  return c.json({ jwtPayload: !!jwtPayload, language, requestId, nonce, hasMetric: !!metric })
})

export const quickApp = new QuickLuceo().get('/', (c) => c.text(c.get('requestId')))
