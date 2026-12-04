export class Context {
    constructor(req: Request) {}
  
    text(value: string, status = 200): Response {
      return new Response(value, {
        status,
        headers: {
          'Content-Type': 'text/plain; charset=UTF-8'
        }
      })
    }
  
    json(value: unknown, status = 200): Response {
      return Response.json(value, { status })
    }
  }
  
  export type Handler = (c: Context) => Response | Promise<Response>
  
  export class Luceo {
    #routes = new Map<string, Handler>()
  
    get(path: string, handler: Handler): this {
      this.#routes.set(path, handler)
      return this
    }
  
    fetch = async (req: Request): Promise<Response> => {
      const { pathname } = new URL(req.url)
  
      const handler = req.method === 'GET'
        ? this.#routes.get(pathname)
        : undefined
  
      if (!handler) {
        return new Response('Not Found', { status: 404 })
      }
  
      return handler(new Context(req))
    }
  }