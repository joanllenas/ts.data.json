/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder } from '../core';
import { failFn } from '../internal/schemas';
import type { DecodingIssue } from '../utils/result';

// Two signatures, because the default `T = never` is not enough: in `tuple([fail('...')])`, TypeScript infers `T` as `unknown` from the parameter type.

/**
 * Decoder that always fails with the given error.
 *
 * Without a type argument it is a `Decoder<never>`, so it adds nothing to the type of a union.
 *
 * @category Utils
 * @param error The error message, or the list of issues to report
 * @returns A decoder that always fails with the specified error
 *
 * @example
 * ```ts
 * const failDecoder = JsonDecoder.fail('This decoder always fails');
 * failDecoder.decode('anything'); // Err({ issues: [{ message: 'This decoder always fails', path: [] }] })
 * ```
 *
 * @example
 * ```ts
 * // Pass issues to set the path of the failure.
 * const signUpDecoder = JsonDecoder.object({
 *   password: JsonDecoder.string(),
 *   repeated: JsonDecoder.string()
 * }).flatMap(form =>
 *   form.password === form.repeated
 *     ? JsonDecoder.constant(form)
 *     : JsonDecoder.fail([JsonDecoder.customIssue('Passwords do not match', ['repeated'])])
 * );
 * signUpDecoder.decode({ password: 'a', repeated: 'b' });
 * // Err({ issues: [{ message: 'Passwords do not match', path: ['repeated'] }] })
 * ```
 */
export function fail(
  error: string | ReadonlyArray<DecodingIssue>
): Decoder<never>;
/**
 * The same decoder, with an explicit output type. TypeScript uses this signature for a call with one type argument, such as `fail<User>(...)`.
 *
 * @category Utils
 */
export function fail<T>(
  error: string | ReadonlyArray<DecodingIssue>
): Decoder<T>;
export function fail<T>(
  error: string | ReadonlyArray<DecodingIssue>
): Decoder<T> {
  return new Decoder<T>(failFn(error));
}
