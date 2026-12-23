import type { Context } from '../context'
import { GET_MATCH_RESULT } from '../request/constants'
import { isLuceoResponse } from '../response'
import type { Env, MiddlewareHandler, TypedResponse, ValidationTargets, FormValue } from '../types'
import { bodyTarget, getValidationTarget } from './target'
import type { InferInput } from './utils'

type ValidationTargetKeysWithBody = 'form' | 'json'
type ValidationTargetByMethod<M> = M extends 'get' | 'head' // GET and HEAD request must not have a body content.
  ? Exclude<keyof ValidationTargets, ValidationTargetKeysWithBody>
  : keyof ValidationTargets

export type ValidationFunction<
  InputType,
  OutputType,
  E extends Env = {},
  P extends string = string,
> = (
  value: InputType,
  c: Context<E, P>
) => OutputType | TypedResponse | Promise<OutputType> | Promise<TypedResponse>

type ValidationResult<VF> = VF extends (...args: never[]) => infer R ? Awaited<R> : never
type ResponseOf<T> =
  T extends TypedResponse<infer Body, infer Status, infer Format>
    ? TypedResponse<Body, Status, Format>
    : Extract<T, Response>

export type ExtractValidationResponse<VF> = ResponseOf<ValidationResult<VF>>
export type ExtractValidatorOutput<VF> = Exclude<ValidationResult<VF>, Response | TypedResponse>

type ValidatorInput<U extends keyof ValidationTargets, InputType, Output> = {
  in: {
    [K in U]: K extends 'json'
      ? unknown extends InputType
        ? Output
        : InputType
      : InferInput<Output, K, FormValue>
  }
  out: { [K in U]: Output }
}

// Only a route explicitly registering both body formats can skip the inactive validator.
const bodyValidators = new WeakMap<Function, ValidationTargetKeysWithBody>()

export const validator = <
  InputType,
  P extends string,
  M extends string,
  U extends ValidationTargetByMethod<M>,
  P2 extends string = P,
  // Capture the actual validation function as a type
  VF extends (
    value: unknown extends InputType ? ValidationTargets[U] : InputType,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    c: Context<any, P2>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ) => any = (
    value: unknown extends InputType ? ValidationTargets[U] : InputType,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    c: Context<any, P2>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ) => any,
  V extends ValidatorInput<U, InputType, ExtractValidatorOutput<VF>> = ValidatorInput<
    U,
    InputType,
    ExtractValidatorOutput<VF>
  >,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  E extends Env = any,
>(
  target: U,
  validationFunc: VF
): MiddlewareHandler<E, P, V, ExtractValidationResponse<VF>> => {
  const middleware: MiddlewareHandler<E, P, V, ExtractValidationResponse<VF>> = async (c, next) => {
    if (target === 'json' || target === 'form') {
      const actual = bodyTarget(c.req)
      if (
        actual !== target &&
        c.req[GET_MATCH_RESULT][0].some(
          ([[, route]]) => bodyValidators.get(route.handler) === actual
        )
      )
        return next()
    }
    const { value } = await getValidationTarget(c.req, target)
    const result = await validationFunc(value as never, c as never)
    if (result instanceof Response || isLuceoResponse(result))
      return result as ExtractValidationResponse<VF>
    c.req.addValidatedData(target, result)
    await next()
  }
  if (target === 'json' || target === 'form') bodyValidators.set(middleware, target)
  return middleware
}
