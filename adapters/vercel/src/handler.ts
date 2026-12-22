/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Luceo } from 'luceo'

export const handle =
  (app: Luceo<any, any, any>) =>
  (req: Request): Response | Promise<Response> => {
    return app.fetch(req)
  }
