import type { Context } from '../../context'
import { HTTPException } from '../../http-exception'
import { isLuceoResponse } from '../../response'
import type { AnyResponse as ResponseObject, LuceoResponse } from '../../response'
import type {
  Env,
  FormValue,
  Handler,
  Input,
  IntersectNonAnyTypes,
  TypedResponse,
  ValidationTargets,
} from '../../types'
import type { HtmlEscaped } from '../../utils/html'
import type { JSONParsed } from '../../utils/types'
import {
  bodyTarget,
  getValidationTarget,
  validateTarget,
  validationError,
} from '../../validator/target'
import type { StandardSchema, SchemaFailure } from '../../validator/target'
import type { InferInput } from '../../validator/utils'
import { composeHandlers } from './compose-handlers'
import type { AnyMiddleware, MiddlewareEnvs } from './compose-handlers'

export type { StandardSchema, ValidationIssue, ValidationFailure } from '../../validator/target'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyStandardSchema = StandardSchema<any, any>

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyResponse = Response | TypedResponse<any, any, any>

/**
 * A Standard Schema or a validation function for `Value`.
 * `T` is the schema itself, or the output of the function. It is `never` when not specified.
 */
type Validation<Value, T> =
  | (T & AnyStandardSchema)
  // A callable schema (e.g. ArkType) is typed by this branch
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | ((value: Value, c: Context<any, any, any>) => T | Promise<T>)

type ResponseValidation<In, Out> =
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | (Out & StandardSchema<In, any>)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | ((value: In, c: Context<any, any, any>) => Out | Promise<Out>)

/**
 * A Response the handler can return. A JSON Response by `c.json()` is not accepted,
 * because it bypasses the response validation. Return the value instead.
 */
type NonJSONResponse =
  | Response
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | LuceoResponse<any, any, 'text'>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | LuceoResponse<any, any, 'redirect'>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | LuceoResponse<any, any, 'body'>

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type InputOf<T> = T extends StandardSchema<infer I, any> ? I : Exclude<T, AnyResponse>
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OutputOf<T> = T extends StandardSchema<any, infer O> ? O : Exclude<T, AnyResponse>

type RequestTarget = keyof ValidationTargets

type Target = RequestTarget | 'body'

type Targets = { [K in Target]: unknown }

type ValidatedTarget<T extends Targets> = {
  [K in Target]: [T[K]] extends [never] ? never : K
}[Target]

type ValidatedInput<T extends Targets> = {
  in: {
    [K in ValidatedTarget<T> as K extends 'body' ? 'json' : K]: K extends 'json' | 'body'
      ? InputOf<T[K]>
      : InferInput<InputOf<T[K]>, K & RequestTarget, FormValue>
  }
  out: { [K in Exclude<ValidatedTarget<T>, 'body'>]: OutputOf<T[K]> }
}

type OtherHandlerInput<T extends Targets> = {
  [K in Exclude<ValidatedTarget<T>, 'body' | 'json' | 'form'>]: OutputOf<T[K]>
}

type BodyHandlerInput<T extends Targets> =
  | ([T['json']] extends [never] ? never : { json: OutputOf<T['json']> })
  | ([T['form']] extends [never] ? never : { form: OutputOf<T['form']> })
  | ([T['body']] extends [never] ? never : { body: OutputOf<T['body']> })

/** The validated values, passed to the handler as the second argument. */
type HandlerInput<T extends Targets> = OtherHandlerInput<T> &
  ([T['json'] | T['form'] | T['body']] extends [never] ? {} : BodyHandlerInput<T>)

type JSONResponseOf<T> = Response & TypedResponse<JSONParsed<T>, 200, 'json'>

/** The Response that `toResponse()` converts a returned value to */
type ConvertedResponse<R> = [unknown] extends [R]
  ? Response
  : R extends LuceoResponse<infer Body, infer Status, infer Format>
    ? Response & TypedResponse<Body, Status, Format>
    : R extends AnyResponse
      ? R
      : R extends null | undefined | void
        ? Response & TypedResponse<null, 204, 'body'>
        : R extends string | HtmlEscaped
          ? Response
          : JSONResponseOf<R>

type ValidatedHandlerOptions<
  Param,
  Query,
  Header,
  Cookie,
  Form,
  Json,
  Body,
  ResponseIn,
  ResponseOut,
> = {
  param?: Validation<ValidationTargets['param'], Param>
  query?: Validation<ValidationTargets['query'], Query>
  header?: Validation<ValidationTargets['header'], Header>
  cookie?: Validation<ValidationTargets['cookie'], Cookie>
  form?: Validation<ValidationTargets['form'], Form>
  json?: Validation<ValidationTargets['json'], Json>
  body?: Validation<ValidationTargets['json'] | ValidationTargets['form'], Body>
  response?: ResponseValidation<ResponseIn, ResponseOut>
}

const requestTargets: Target[] = ['param', 'query', 'header', 'cookie', 'form', 'json', 'body']

const isStandardSchema = (v: unknown): v is AnyStandardSchema =>
  (typeof v === 'object' || typeof v === 'function') && v !== null && '~standard' in v

type ResponseValue<R> = R extends ResponseObject ? Response : Extract<R, AnyResponse>

type RespondWith<E extends Env, P extends string, I extends Input, R, V> = {
  /**
   * Returns the same handler, but with `respond` converting what the handler returns to a Response.
   * A Response from the handler is passed too.
   */
  respondWith<Res extends Response | ResponseObject>(
    respond: (c: Context<E, P, I>, value: V | ResponseValue<Awaited<R>>) => Res | Promise<Res>
  ): Handler<E, P, I, Promise<Res>>
}

type ValidatedHandler<E extends Env, P extends string, T extends Targets, ResponseOut, R> = Handler<
  E,
  P,
  ValidatedInput<T>,
  Promise<
    [ResponseOut] extends [never]
      ? ConvertedResponse<Awaited<R>>
      : JSONResponseOf<OutputOf<ResponseOut>>
  >
> &
  RespondWith<
    E,
    P,
    ValidatedInput<T>,
    R,
    [ResponseOut] extends [never] ? Exclude<Awaited<R>, AnyResponse> : OutputOf<ResponseOut>
  >

export interface DefineHandler<E extends Env, P extends string> {
  /**
   * Defines a handler, with middleware before it. The returned value is converted to a Response.
   */
  <E2 extends Env = E, P2 extends string = P, M extends AnyMiddleware[] = [], R = unknown>(
    ...args: [
      ...middleware: M,
      handler: (c: Context<IntersectNonAnyTypes<[E2, ...MiddlewareEnvs<M>]>, P2>) => R,
    ]
  ): Handler<E2, P2, {}, Promise<ConvertedResponse<Awaited<R>>>> &
    RespondWith<E2, P2, {}, R, Exclude<Awaited<R>, AnyResponse>>
  /**
   * Defines a handler with request and response validation, with middleware before it.
   */
  <
    Param = never,
    Query = never,
    Header = never,
    Cookie = never,
    Form = never,
    Json = never,
    Body = never,
    // Not inferred without `response`, so the handler can return anything
    ResponseIn = unknown,
    ResponseOut = never,
    T extends Targets = {
      param: Param
      query: Query
      header: Header
      cookie: Cookie
      form: Form
      json: Json
      body: Body
    },
  >(
    options: ValidatedHandlerOptions<
      Param,
      Query,
      Header,
      Cookie,
      Form,
      Json,
      Body,
      ResponseIn,
      ResponseOut
    >
  ): <
    E2 extends Env = E,
    P2 extends string = P,
    M extends AnyMiddleware[] = [],
    R extends ResponseIn | NonJSONResponse | Promise<ResponseIn | NonJSONResponse> = ResponseIn,
  >(
    ...args: [
      ...middleware: M,
      handler: (
        c: Context<IntersectNonAnyTypes<[E2, ...MiddlewareEnvs<M>]>, P2, ValidatedInput<T>>,
        input: HandlerInput<T>
      ) => R,
    ]
  ) => ValidatedHandler<E2, P2, T, ResponseOut, R>
}

const toResponse = (c: Context, result: unknown): Response | Promise<Response> => {
  if (result instanceof Response) {
    return result
  }
  if (isLuceoResponse(result)) {
    return result.toResponse()
  }
  if (result === null || result === undefined) {
    return c.body(null).status(204).toResponse()
  }
  // JSX and `html` tagged templates are HtmlEscaped objects
  if (typeof result === 'string' || (result as HtmlEscaped).isEscaped) {
    const html = c.html(result as string) as
      | { toResponse(): Response }
      | Promise<{ toResponse(): Response }>
    return html instanceof Promise ? html.then((reply) => reply.toResponse()) : html.toResponse()
  }
  return c.json(result as never).toResponse()
}

/**
 * `defineHandler()` defines a handler. A value returned from the handler is converted to a
 * Response: an object is returned as JSON, a string or JSX as HTML, and `null` or `undefined`
 * as `204 No Content`. A `Response` is returned as is. Use `c.json(value).status(201)` for a typed status.
 *
 * With options, each request target (`param`, `query`, `json`, `form`, `header`, `cookie`)
 * is validated before the handler runs. The validated values are passed to the handler as
 * the second argument, and are also available through `c.req.validated`.
 * `body` is the request body as JSON or as a form, read by `Content-Type`. It accepts a form
 * from another site, so use the CSRF middleware with it.
 * A value returned from the handler is validated with `response` and returned as JSON.
 *
 * Each validation accepts a Standard Schema or a validation function.
 * When a Standard Schema fails, an `HTTPException` is thrown with status 400 for the request
 * and 500 for the response, so `onError` can handle it. Its `res` is a JSON response of
 * `{ error, issues }`, and its `cause` is `{ issues }` with the raw Standard Schema issues.
 *
 * `handler.respondWith(fn)` returns the same handler, but `fn` converts the value to a Response.
 *
 * Middleware passed before the handler runs first, around the validation. Its Env flows into
 * the handler, so `c.var` is typed. Otherwise, use `createFactory<Env>().defineHandler`, or
 * pass the Env and the path as type arguments.
 *
 * @experimental
 * `defineHandler()` is an experimental feature.
 * The API might be changed.
 *
 * @example
 * ```ts
 * app.get('/ping', defineHandler(() => ({ pong: true })))
 * app.get('/me', defineHandler(auth, (c) => c.var.user))
 *
 * app.post(
 *   '/users/:id',
 *   defineHandler({
 *     param: ParamSchema,
 *     json: BodySchema,
 *     response: UserSchema,
 *   })(async (c, { param, json }) => {
 *     return { id: param.id, ...json }
 *   })
 * )
 *
 * const loader = defineHandler(() => ({ at: new Date() }))
 * app.get('/data', loader)
 * app.get('/page', loader.respondWith((c, value) => c.html(<Page at={value.at} />)))
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const defineHandler: DefineHandler<any, any> = ((
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ...args: any[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any => {
  if (typeof args[0] === 'function') {
    return withRespond(
      args,
      async (c, respond) => respond(c, await args[args.length - 1](c)),
      toResponse
    )
  }
  const options = args[0]
  const validators = requestTargets.filter((target) => options[target])
  const hasBodyValidation = validators.some(
    (target) => target === 'json' || target === 'form' || target === 'body'
  )

  const response = options.response

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (...args: any[]) => {
    const handler: (c: Context, input: unknown) => unknown = args[args.length - 1]
    const run = async (c: Context, respond: Respond): Promise<Response | ResponseObject> => {
      const input: Record<string, unknown> = {}
      const failures: SchemaFailure[] = []
      const actualBody = hasBodyValidation ? bodyTarget(c.req) : undefined
      for (const target of validators) {
        if (
          actualBody &&
          (target === 'json' || target === 'form') &&
          target !== actualBody &&
          (options[actualBody] !== undefined || options.body !== undefined)
        ) {
          continue
        }
        const validator = options[target]
        if (isStandardSchema(validator)) {
          const { target: read, result } = await validateTarget(c.req, validator, target)
          if (result.issues) {
            failures.push({ slot: target, issues: result.issues })
            continue
          }
          input[target] = result.value
          c.req.addValidatedData(read, result.value)
        } else {
          const { target: read, value } = await getValidationTarget(c.req, target)
          const result = await validator(value, c)
          if (result instanceof Response || isLuceoResponse(result)) return result
          input[target] = result
          c.req.addValidatedData(read, result)
        }
      }
      if (failures.length) throw validationError(failures)

      let result: unknown = handler(c, input)
      if (result instanceof Promise) {
        result = await result
      }
      if (result instanceof Response) {
        return respond(c, result)
      }
      if (isLuceoResponse(result)) {
        return respond(c, result.toResponse())
      }

      if (response) {
        if (isStandardSchema(response)) {
          const validated = await response['~standard'].validate(result)
          if (validated.issues) {
            throw new HTTPException(500, {
              res: c.json({ error: 'Response validation failed' }).status(500).toResponse(),
              cause: { issues: [{ slot: 'response', issues: validated.issues }] },
            })
          }
          result = validated.value
        } else {
          result = await response(result, c)
        }
      }
      return respond(c, result)
    }

    return withRespond(
      args,
      run,
      response
        ? (c, value) =>
            value instanceof Response
              ? value
              : isLuceoResponse(value)
                ? value.toResponse()
                : c.json(value as never).toResponse()
        : toResponse,
      { validations: options }
    )
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
}) as DefineHandler<any, any>

type Respond = (
  c: Context,
  value: unknown
) => Response | ResponseObject | Promise<Response | ResponseObject>

const withRespond = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  args: any[],
  run: (
    c: Context,
    respond: Respond
  ) => Response | AnyResponse | Promise<Response | ResponseObject>,
  defaultRespond: Respond,
  // Readable from `app.routes`, e.g. by an OpenAPI generator.
  // With middleware, the app registers the last part, so it has them too
  validations?: { validations: unknown }
) => {
  const build = (respond: Respond) =>
    Object.assign(
      composeHandlers(
        ...args.slice(0, -1),
        Object.assign(async (c: Context) => {
          const wrapped: Respond = async (context, value) => {
            const converted = await respond(context, value)
            return context.$commit(converted as ResponseObject | Response).toResponse()
          }
          return run(c, wrapped)
        }, validations)
      ),
      validations
    )
  return Object.assign(build(defaultRespond), { respondWith: build })
}
