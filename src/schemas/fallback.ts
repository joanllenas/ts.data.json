/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder } from '../core';
import { fallbackFn } from '../internal/schemas';

/**
 * Decoder that falls back to a default value if the given decoder fails.
 *
 * @category Utils
 * @param decoder The decoder to try first
 * @param defaultValue The value to return if the decoder fails
 * @returns A decoder that returns the default value if the given decoder fails
 *
 * @example
 * ```ts
 * const numberOrZero = JsonDecoder.fallback(JsonDecoder.number(), 0);
 * numberOrZero.decode(42); // Ok<number>({value: 42})
 * numberOrZero.decode('not a number'); // Ok<number>({value: 0})
 * ```
 */
export function fallback<T>(decoder: Decoder<T>, defaultValue: T): Decoder<T> {
  return new Decoder<T>(fallbackFn(Decoder.toDecodeFn(decoder), defaultValue));
}
