import { Luceo } from 'luceo'
import 'luceo/jwk'

export const app = new Luceo().get('/', (c) => {
  const jwtPayload: unknown = c.get('jwtPayload')
  return c.json({ jwtPayload: !!jwtPayload })
})
