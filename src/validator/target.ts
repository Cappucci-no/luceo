import { HTTPException } from '../http-exception'
import type { LuceoRequest } from '../request'
import type { ValidationTargets } from '../types'
import { isFormType, mediaType } from '../utils/body'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyLuceoRequest = LuceoRequest<any, any>

export type StandardSchemaIssue = {
  readonly message: string
  readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined
}

type StandardSchemaResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: ReadonlyArray<StandardSchemaIssue> }

/**
 * The part of the Standard Schema interface used by Luceo.
 * @see {@link https://standardschema.dev/}
 */
export type StandardSchema<Input = unknown, Output = Input> = {
  readonly '~standard': {
    readonly validate: (
      value: unknown
    ) => StandardSchemaResult<Output> | Promise<StandardSchemaResult<Output>>
    readonly types?: { readonly input: Input; readonly output: Output } | undefined
  }
}

type Target = keyof ValidationTargets | 'body'
export type ValidationIssue = { message: string; path?: string }
export type ValidationFailure = { slot: Target | 'response'; issues: ValidationIssue[] }
export type SchemaFailure = { slot: Target; issues: readonly StandardSchemaIssue[] }

type ParsedBody = { target: 'json' | 'form'; value: unknown }
type SchemaResult = Awaited<ReturnType<StandardSchema['~standard']['validate']>>

// A request owns its parsed body and schema results. Direct validation and
// middleware validation therefore observe the same value without re-running
// JSON parsing or transformations.
const parsedBodies = new WeakMap<AnyLuceoRequest, Promise<ParsedBody>>()
const validationResults = new WeakMap<
  AnyLuceoRequest,
  WeakMap<StandardSchema, Map<string, Promise<SchemaResult>>>
>()

/** Preserve original issues for onError, but never expose schema-specific input data. */
export function validationError(issues: SchemaFailure[]): HTTPException {
  const failures: ValidationFailure[] = issues.map(({ slot, issues }) => ({
    slot,
    issues: issues.map(({ message, path }) =>
      path
        ? { message, path: path.map((p) => String(typeof p === 'object' ? p.key : p)).join('.') }
        : { message }
    ),
  }))
  return new HTTPException(400, {
    message: 'Validation failed',
    res: Response.json({ error: 'Validation failed', issues: failures }, { status: 400 }),
    cause: { issues },
  })
}

/** Resolve the wire format before invoking any validator, including optional schemas. */
export function bodyTarget(req: AnyLuceoRequest): 'form' | 'json' {
  const type = mediaType(req.header('Content-Type'))
  if (type.includes(',')) throw new HTTPException(400, { message: 'Invalid Content-Type' })
  const actual = isFormType(type)
    ? 'form'
    : /^application\/([\w.-]+\+)?json$/.test(type)
      ? 'json'
      : undefined
  if (!actual) {
    throw new HTTPException(415, { message: 'Unsupported Media Type' })
  }
  return actual
}

export async function getValidationTarget(req: AnyLuceoRequest, slot: Target) {
  if (slot === 'body' || slot === 'json' || slot === 'form') {
    let parsed = parsedBodies.get(req)
    if (!parsed) {
      parsed = (async () => {
        const target = bodyTarget(req)
        try {
          const value = target === 'json' ? await req.json() : await req.form({ all: true })
          return { target, value }
        } catch (cause) {
          const message =
            target === 'json' ? 'Malformed JSON in request body' : 'Malformed FormData request.'
          throw new HTTPException(400, { message, cause })
        }
      })()
      parsedBodies.set(req, parsed)
    }
    const { target, value } = await parsed
    if (slot !== 'body' && target !== slot) {
      throw new HTTPException(415, { message: 'Unsupported Media Type' })
    }
    return { target, value }
  }

  const target = slot
  switch (target) {
    case 'query': {
      const value = Object.fromEntries(
        Object.entries(req.queries()).map(([key, values]) => [
          key,
          values?.length === 1 ? values[0] : values,
        ])
      )
      return { target, value }
    }
    case 'param':
      return { target, value: req.param() }
    case 'header':
      return { target, value: req.header() }
    case 'cookie':
      return { target, value: req.cookie() }
  }
}

export async function validateTarget<Output>(
  req: AnyLuceoRequest,
  schema: StandardSchema<unknown, Output>,
  slot: Target
) {
  const parsed = await getValidationTarget(req, slot)
  const { target, value } = parsed
  let bySchema = validationResults.get(req)
  if (!bySchema) {
    bySchema = new WeakMap()
    validationResults.set(req, bySchema)
  }
  let byTarget = bySchema.get(schema)
  if (!byTarget) {
    byTarget = new Map()
    bySchema.set(schema, byTarget)
  }
  let result = byTarget.get(target)
  if (!result) {
    result = Promise.resolve().then(() => schema['~standard'].validate(value))
    byTarget.set(target, result)
  }
  return {
    target,
    result: (await result) as Awaited<
      ReturnType<StandardSchema<unknown, Output>['~standard']['validate']>
    >,
  }
}
