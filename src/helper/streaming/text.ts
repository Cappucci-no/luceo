import type { Context } from '../../context'
import { TEXT_PLAIN } from '../../context'
import type { StreamingApi } from '../../utils/stream'
import { stream } from './'

export const streamText = (
  c: Context,
  cb: (stream: StreamingApi) => Promise<void>,
  onError?: (e: Error, stream: StreamingApi) => void | Promise<void>
): Response => {
  c.res.headers.set('Content-Type', TEXT_PLAIN)
  c.res.headers.set('X-Content-Type-Options', 'nosniff')
  c.res.headers.set('Transfer-Encoding', 'chunked')
  return stream(c, cb, onError)
}
