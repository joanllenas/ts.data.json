/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder } from '../core';
import { enumerationFn } from '../internal/schemas';
import type { EnumObjectOf } from '../internal/types';

/**
 * Decoder for `enumeration` values.
 *
 * Accepts the values of the enum, not its member names.
 * The output type is inferred from the enum. Pass an explicit type argument to state it instead.
 *
 * @category Data Structures
 * @param enumObj The enum object to use for decoding. Must not be a const enum.
 * @returns A decoder that validates and returns enum values
 *
 * @example
 * ```ts
 * enum Color {
 *   Red = 'red',
 *   Blue = 'blue'
 * }
 *
 * const colorDecoder = JsonDecoder.enumeration(Color);
 * colorDecoder.decode('red'); // Ok<Color>
 * // The rejected value is rendered with JSON.stringify, so a string keeps its quotes...
 * colorDecoder.decode('green'); // Err with issues: [{ message: 'must be one of "red", "blue", but got "green"', path: [] }]
 * // ...while a non-string value (here a number) is rendered without quotes.
 * colorDecoder.decode(42); // Err with issues: [{ message: 'must be one of "red", "blue", but got 42', path: [] }]
 * ```
 *
 * @example
 * ```ts
 * // An object declared with `as const` works too.
 * const Size = { Small: 's', Large: 'l' } as const;
 *
 * JsonDecoder.enumeration(Size); // Decoder<'s' | 'l'>
 * ```
 */
export function enumeration<E extends string | number>(
  enumObj: EnumObjectOf<E>
): Decoder<E> {
  return new Decoder<E>(enumerationFn(enumObj));
}
