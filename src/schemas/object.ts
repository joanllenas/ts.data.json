/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder } from '../core';
import { objectFn, normalizeFields, type FieldSpec } from '../internal/schemas';
import type { ObjectOutput } from '../internal/types';

export type { ObjectOutput } from '../internal/types';

/**
 * Represents an object that maps properties of a TypeScript type `T` to
 * decoders used to validate raw JSON values. Each property may either be a
 * `Decoder<T[P]>` (decoding a field from the same key in the input JSON) or
 * an object with `fromKey` and `decoder` to decode from a different input
 * key.
 *
 * The `fromKey` option is useful when your TypeScript property name differs
 * from the incoming JSON key (for example, snake_case JSON keys mapped to
 * camelCase TypeScript properties). Errors reported still reference the
 * TypeScript property name (the key of `DecoderObject`).
 *
 * @example
 * ```ts
 * // Example where the JSON has `first_name`, but our TypeScript property is `firstName`
 * interface User { firstName: string; lastName: string; age: number }
 *
 * const decoders: DecoderObject<User> = {
 *   firstName: { fromKey: 'first_name', decoder: JsonDecoder.string() },
 *   lastName: { fromKey: 'last_name', decoder: JsonDecoder.string() },
 *   age: JsonDecoder.number()
 * };
 * ```
 *
 * @category Internal Types
 */
export type DecoderObject<T> = {
  [P in keyof Required<T>]:
    Decoder<T[P]> | { fromKey: string; decoder: Decoder<T[P]> };
};

/**
 * Decoder for objects with specified field decoders. Supports mapping a
 * TypeScript property to a different JSON key via a `{ fromKey, decoder }`
 * entry in the `decoders` map.
 *
 * Accepts any object, except an array or a built-in type such as `Date` or `Map`.
 * Reads only own keys, so an inherited key is `undefined`.
 * Drops the keys that have no decoder. Use {@link objectStrict} to reject them.
 *
 * The output type is inferred from the decoders. A field with {@link optional} becomes an optional property.
 * Pass an explicit type argument to state the output type instead.
 *
 * When a key is absent from the input and its decoder returns `undefined`, the key is absent from the result too.
 *
 * @category Data Structures
 * @param decoders Key/value pairs of decoders for each object field.
 * @returns A decoder that validates and returns objects matching the specified structure
 *
 * @example
 * ```ts
 * interface User {
 *   firstName: string;
 *   lastName: string;
 *   age: number;
 * }
 *
 * const userDecoder = JsonDecoder.object<User>({
 *   firstName: JsonDecoder.string(),
 *   lastName: JsonDecoder.string(),
 *   age: JsonDecoder.number()
 * });
 *
 * userDecoder.decode({ firstName: 'John', lastName: 'Doe', age: 30 }); // Ok<User>
 *
 * // All field failures are collected before returning:
 * userDecoder.decode({ firstName: 1, lastName: 2, age: 30 });
 * // Err({ issues: [
 * //   { message: '1 is not a valid string', path: ['firstName'] },
 * //   { message: '2 is not a valid string', path: ['lastName'] }
 * // ] })
 * ```
 *
 * @example
 * ```ts
 * // Without a type argument, the output type is inferred
 * const userDecoder = JsonDecoder.object({
 *   name: JsonDecoder.string(),
 *   age: JsonDecoder.optional(JsonDecoder.number())
 * }); // Decoder<{ name: string; age?: number }>
 *
 * userDecoder.decode({ name: 'John' }); // Ok({ name: 'John' })
 * ```
 *
 * @example
 * ```ts
 * // Use `fromKey` to map TypeScript properties to different JSON keys
 * const userDecoder = JsonDecoder.object<User>({
 *   firstName: { fromKey: 'first_name', decoder: JsonDecoder.string() },
 *   lastName: { fromKey: 'last_name', decoder: JsonDecoder.string() },
 *   age: JsonDecoder.number()
 * });
 * ```
 */
export function object<T, Fields>(
  decoders: DecoderObject<T> & Fields
): Decoder<ObjectOutput<T, Fields>>;
/**
 * The same decoder, with an explicit output type. TypeScript uses this signature for a call with one type argument, such as `object<User>(...)`.
 *
 * @category Data Structures
 */
export function object<T>(decoders: DecoderObject<T>): Decoder<T>;
export function object<T>(decoders: DecoderObject<T>): Decoder<T> {
  return new Decoder<T>(
    objectFn<T>(
      normalizeFields<Decoder<any>>(
        decoders as Record<string, FieldSpec<Decoder<any>>>,
        Decoder.toDecodeFn
      )
    )
  );
}
