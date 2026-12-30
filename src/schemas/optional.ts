/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder } from '../core';
import { optionalFn } from '../internal/schemas';
import type { OptionalMark } from '../internal/types';

/**
 * The decoder that {@link optional} returns. An object decoder infers an optional property for it.
 *
 * It is a `Decoder<T | undefined>`. The `~optional` property exists only in the types.
 *
 * If the inner decoder is a `Decoder<T | undefined>`, write `OptionalDecoder<T | undefined>`.
 * TypeScript does not accept it as an `OptionalDecoder<T>`.
 *
 * @category Internal Types
 */
export interface OptionalDecoder<T>
  extends Decoder<T | undefined>, OptionalMark {}

/**
 * Decoder that makes a field optional.
 *
 * In an object decoder, the field becomes an optional property.
 * When the key is absent from the input, it is absent from the result too.
 *
 * @category Utils
 * @param decoder The decoder for the field when it is present
 * @returns A decoder that accepts either the decoded value or undefined
 *
 * @example
 * ```ts
 * interface User {
 *   name: string;
 *   age?: number;
 * }
 *
 * const userDecoder = JsonDecoder.object<User>({
 *   name: JsonDecoder.string(),
 *   age: JsonDecoder.optional(JsonDecoder.number())
 * });
 *
 * userDecoder.decode({name: 'John'}); // Ok<User>
 * userDecoder.decode({name: 'John', age: 30}); // Ok<User>
 * ```
 *
 * @example
 * ```ts
 * // Call `map` inside `optional()`. With `optional(...).map(...)`, the property is not optional.
 * const eventDecoder = JsonDecoder.object({
 *   endsAt: JsonDecoder.optional(JsonDecoder.string().map(text => new Date(text)))
 * }); // Decoder<{ endsAt?: Date }>
 * ```
 */
export function optional<T>(decoder: Decoder<T>): OptionalDecoder<T> {
  return new Decoder<T | undefined>(optionalFn(Decoder.toDecodeFn(decoder)));
}
