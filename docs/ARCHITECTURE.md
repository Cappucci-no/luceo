# Response lifecycle and module boundaries

Luceo has one request-local, mutable response object. Request parsing, cookie codecs, validation and middleware stay independent of where that response will eventually be sent.

## Request lifecycle

1. `Context` creates one `LuceoResponse` for the request. `c.res` is that current response, and `c.status()`, `c.header()`, `c.cookie()`, `c.text()`, `c.json()`, `c.html()`, `c.body()`, `c.redirect()`, `c.xml()`, `c.download()` and `c.noContent()` are convenience operations on it. There is no separate `Reply` value.
2. Every metadata or body operation changes that same object. Chained operations return a typed view of it; they do not fork runtime state. A chain such as `c.json(value).status(201).header('X-Trace', id)` remains one response even when the intermediate view is not saved.
3. `header(name)` removes a header, `header(name, value)` sets it, and `header(name, value, { append: true })` appends it. `cookie(name)` expires a cookie, `cookie(name, value, options)` sets it, and `cookie(name, undefined, options)` expires it using the same identifying options. Each cookie call appends a separate `Set-Cookie` value.
4. Middleware uses the standard `before; await next(); after` flow. `next()` returns `Promise<void>`; middleware may return nothing or return a response to short-circuit. After `await next()`, `c.res.statusCode` and `c.res.headers` inspect the downstream response. `c.header()`, `c.cookie()`, `c.res`'s own methods, body factories and status operations modify that same object in place. Returning another response replaces the current one rather than merging a second draft.
5. Route handlers return a `LuceoResponse` (or a native `Response`). Errors render into the same response slot before returning to enclosing middleware, so outer middleware can still decorate route failures. Errors raised by middleware itself reject the dispatch and skip its remaining `after` code. `compose()` composes per request; it does not build or freeze middleware at registration time.

## Materialization and ownership

`LuceoResponse.toResponse()` is the Web Standards boundary and returns a native `Response`. JSON and HTML bodies are encoded lazily. Plain text and raw bodies use the native `Response` defaults when they reach that boundary.

- Headers written through the facade are the headers middleware sees. Reading `response.headers` materializes pending defaults once so encoded formats and plain bodies expose their final `Content-Type` and header values. Changing a format can replace its previous default `Content-Type`; an explicitly set or deleted type takes precedence.
- The materialized native `Response` is cached with the source generation that produced it. Reading headers again, cloning or consuming its body does not create competing native readers. Replacing the body or format creates a fresh native response; a header-only change reuses the already materialized body stream.
- Native responses stay passthroughs and are not eagerly encoded or read. Wrapping one copies its status, status text, headers and body stream without locking the stream. Responses with informational or opaque statuses, or already locked bodies, keep their native instance and receive supported header updates in place.
- Per-request header merging lives only at native-response replacement and `c.newResponse()`. Existing context headers and cookies are retained, explicit values from the replacement win for ordinary headers, and `Set-Cookie` values append. The single mutable response itself needs no inherited-header provenance.
- Error handling resets partial generic-error responses while retaining prepared headers. An `HTTPException` carrying the current response keeps that response intact so its body survives the default error handler. `c.newResponse(body, init)` creates a native response without consuming a `LuceoResponse` stream.

## Helper classification

Helpers delegate shared behavior to the core modules rather than maintaining another runtime implementation.

| Area       | Shared implementation | Entry points and boundaries |
| ---------- | --------------------- | --------------------------- |
| Responses  | `LuceoResponse`, `Context` facade and `compose()` | `defineHandler`, bearer-auth response messages, SSG hooks and combined middleware use the same request response slot |
| Cookies    | `utils/cookie.ts`, `Request.cookie()` and `LuceoResponse.cookie()` | Pure unsigned/signed codecs and generators; `helper/cookie` reads signed cookies from a request and re-exports generators. Writing a signed cookie appends `await generateSignedCookie(...)` to headers |
| Validation | `validator/target.ts`, `Request.validate()`, `Request.validated` and `Request.valid()` | `validator()` middleware and `defineHandler` share parsed-body and schema-result caches |

Independent capabilities such as accepts negotiation, adapters, connection info, CSS, HTML templating, proxy, routing metadata, SSG, streaming, testing and WebSocket helpers are not response wrappers. They keep their own public APIs and meet Web Standards at their boundaries.

## Removed response adapters

The earlier immutable `Reply` and its header provenance are gone. The old response-writing adapters (`Reply.append()`, `Reply.deleteCookie()`, and `helper/cookie`'s `setCookie()`, `setSignedCookie()` and `deleteCookie()`) are removed. Middleware and handlers share the current response through `Context` and `c.res`. A middleware that must replace an encoded native stream commits a replacement to the same request-local slot. Signed cookies use the pure `generateSignedCookie()` function and native header append.
