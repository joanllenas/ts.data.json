/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder } from '../core';
import { tupleFn } from '../internal/schemas';
import type { TupleOfResults } from '../internal/types';

export type { TupleOfResults } from '../internal/types';

/**
 * Decoder for tuples with fixed length and types.
 *
 * @category Data Structures
 * @param decoders Array of decoders for each tuple element
 * @returns A decoder that validates and returns tuples
 *
 * @example
 * ```ts
 * const pointDecoder = JsonDecoder.tuple([JsonDecoder.number(), JsonDecoder.number()]);
 *
 * pointDecoder.decode([1, 2]); // Ok<[number, number]>
 * pointDecoder.decode([1, 2, 3]); // Err({ issues: [{ message: 'tuple received 3 items but expected 2', path: [] }] })
 *
 * // All element failures are collected before returning:
 * pointDecoder.decode(['a', 'b']);
 * // Err({ issues: [
 * //   { message: '"a" is not a valid number', path: [0] },
 * //   { message: '"b" is not a valid number', path: [1] }
 * // ] })
 * ```
 */
export function tuple<T extends readonly [] | readonly Decoder<unknown>[]>(
  decoders: T
): Decoder<TupleOfResults<T>> {
  return new Decoder<TupleOfResults<T>>(
    tupleFn(decoders.map(Decoder.toDecodeFn))
  );
}
