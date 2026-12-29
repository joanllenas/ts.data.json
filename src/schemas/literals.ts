/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder } from '../core';
import { literalsFn } from '../internal/schemas';

/**
 * Decoder that accepts any value of a list, for a union of literal types.
 *
 * Prefer it over {@link oneOf} with a {@link literal} for each value, because its message names all the accepted values once.
 * For a TypeScript `enum`, use {@link enumeration}.
 *
 * TypeScript does not report a missing value when you assign the result to the decoder of a larger union.
 *
 * @category Utils
 * @param values The accepted values. An array declared with `as const` works too.
 * @returns A decoder that only accepts the given values
 *
 * @example
 * ```ts
 * const severityDecoder = JsonDecoder.literals(['error', 'warning']); // Decoder<'error' | 'warning'>
 *
 * severityDecoder.decode('error'); // Ok<'error' | 'warning'>({value: 'error'})
 * severityDecoder.decode('info');
 * // Err({ issues: [{ message: 'must be one of "error", "warning", but got "info"', path: [] }] })
 * ```
 */
export function literals<const T extends string | number | boolean | null>(
  values: ReadonlyArray<T>
): Decoder<T> {
  return new Decoder<T>(literalsFn(values));
}
