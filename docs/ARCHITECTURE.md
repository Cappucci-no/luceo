# Response lifecycle and module boundaries

Luceo gives the response lifecycle one implementation and keeps request parsing, cookie codecs, validation and middleware capabilities separate from response construction.

## Request lifecycle

1. Route handlers and middleware are composed for each request. Luceo does not build or freeze a middleware chain at registration time.
2. `c.json()`, `c.text()`, `c.html()`, `c.body()`, `c.redirect()`, `c.xml()`, `c.download()` and `c.noContent()` return a deferred `Reply`.
3. A handler configures a reply with immutable `.status()`, `.header()` and `.cookie()` branches. `header(name)` and `cookie(name)` remove a header or expire a cookie; pass a value to set or append, or pass `undefined` to remove a cookie with its identifying options. `toResponse()` is the HTTP materialization boundary. Streaming bodies are owned by the native `Response` and are not eagerly read by `Reply`.
4. `Context.respond()` is the single finalization path. It handles synchronous and asynchronous responses, missing responses and errors from response materialization. `Context.handleError()` invokes the error handler once.
5. `compose()` delegates to those same lifecycle methods. Middleware can inspect or update a finalized response through `c.res.headers` after `await next()`.

## Header ownership

`Reply` keeps its own header state and records whether each header was inherited, explicitly set, appended or deleted. `Context` owns the request-local headers written by middleware. At the boundary:

- explicit reply headers and deletions win over context defaults;
- middleware changes made after `await next()` are applied to the final response;
- `Set-Cookie` values append without removing route or middleware cookies;
- an explicit `Content-Type` wins; otherwise JSON and HTML use their reply format defaults instead of stale context defaults.

## Helper classification

Helpers delegate shared behavior to the core modules rather than maintaining another runtime implementation.

| Area       | Shared implementation                                                                  | Entry points and boundaries                                                                                                                     |
| ---------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Responses  | `Reply`, `Context.respond()`, `Context.handleError()`                                  | `defineHandler`, bearer-auth response messages, SSG hooks, HTTP exceptions and combined middleware materialize replies at their boundaries      |
| Cookies    | `utils/cookie.ts`, `Request.cookie()` and `Reply.cookie()`                            | Pure parse/serialize helpers handle unsigned and signed cookies; `helper/cookie` only reads signed cookies from a request. Middleware appends cookies through `c.res.headers` |
| Validation | `validator/target.ts`, `Request.validate()`, `Request.validated` and `Request.valid()` | `validator()` middleware and `defineHandler` use the same parsed body and cached schema results                                                 |

Independent capabilities such as accepts negotiation, adapters, connection info, CSS, HTML templating, proxy, routing metadata, SSG, streaming, testing and WebSocket helpers are not response wrappers. They keep their own public APIs and use native `Response` or `Reply` at the boundary.

## Removed response adapters

The former imperative response adapters (`Context.header()`, and `helper/cookie` `setCookie()`, `setSignedCookie()` and `deleteCookie()`) have been removed. Handlers use immutable `Reply` chains; middleware uses the standard `Headers` API on `c.res.headers`. Signed cookies use `generateSignedCookie()` and append its result to the response headers.
