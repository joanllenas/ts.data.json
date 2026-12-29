/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder } from '../core';
import { fallbackFn } from '../internal/schemas';
import type { DecodingIssue } from '../utils/result';

/**
 * Decoder that falls back to a default value if the given decoder fails.
 *
 * In the issues that a function receives, the path starts at the value that `fallback` received, not at the root.
 * When the key of the field is absent, that value is `undefined`, so the code is not `missing_key`.
 *
 * @category Utils
 * @param decoder The decoder to try first
 * @param defaultValue The value to return if the decoder fails, or a function that receives the issues and returns that value
 * @returns A decoder that returns the default value if the given decoder fails
 *
 * @example
 * ```ts
 * const numberOrZero = JsonDecoder.fallback(JsonDecoder.number(), 0);
 * numberOrZero.decode(42); // Ok<number>({value: 42})
 * numberOrZero.decode('not a number'); // Ok<number>({value: 0})
 * ```
 *
 * @example
 * ```ts
 * // A function creates a new array for each failure. With `[]`, every failure returns the same array.
 * // It can also log the issues, which are lost otherwise.
 * const tagsDecoder = JsonDecoder.fallback(JsonDecoder.array(JsonDecoder.string()), issues => {
 *   console.warn(`Used the default tags: ${issues.length} issues`);
 *   return [];
 * });
 * ```
 */
export function fallback<T>(
  decoder: Decoder<T>,
  defaultValue: T | ((issues: ReadonlyArray<DecodingIssue>) => T)
): Decoder<T> {
  return new Decoder<T>(fallbackFn(Decoder.toDecodeFn(decoder), defaultValue));
}
