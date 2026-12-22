/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Luceo } from 'luceo'

export const handle = (
  app: Luceo<any, any>
): ((req: Request, context: any) => Response | Promise<Response>) => {
  return (req: Request, context: any) => {
    return app.fetch(req, { context })
  }
}
