/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder } from '../core';
import {
  objectStrictFn,
  normalizeFields,
  type FieldSpec
} from '../internal/schemas';
import type { ObjectOutput } from './object';

/**
 * Represents an object that maps properties of a TypeScript type `T` to
 * decoders used to validate raw JSON values. Each property may either be a
 * `Decoder<T[P]>` (decoding a field from the same key in the input JSON) or
 * an object with `fromKey` and `decoder` to decode from a different input
 * key.
 *
 * For the strict variant, the decoder will fail if any keys in the incoming
 * JSON are not present among the resulting set of JSON keys derived from
 * the provided decoders. When a decoder uses `fromKey`, the allowed JSON key
 * is `fromKey` rather than the TypeScript property name.
 *
 * @example
 * ```ts
 * interface User { firstName: string; lastName: string; age: number }
 *
 * const decoders: DecoderObjectStrict<User> = {
 *   firstName: { fromKey: 'first_name', decoder: JsonDecoder.string() },
 *   lastName: { fromKey: 'last_name', decoder: JsonDecoder.string() },
 *   age: JsonDecoder.number()
 * };
 * ```
 *
 * @category Internal Types
 */
export type DecoderObjectStrict<T> = {
  [P in keyof Required<T>]:
    Decoder<T[P]> | { fromKey: string; decoder: Decoder<T[P]> };
};

/**
 * Decoder for objects with specified field decoders that fails if unknown fields are present.
 *
 * Infers the output type and treats an absent key in the same way as {@link object}.
 *
 * @category Data Structures
 * @param decoders Key/value pairs of decoders for each object field.
 * @returns A decoder that validates and returns objects matching the specified structure, failing if unknown fields are present
 *
 * @example
 * ```ts
 * interface User {
 *   name: string;
 *   age: number;
 * }
 *
 * const userDecoder = JsonDecoder.objectStrict<User>({
 *   name: JsonDecoder.string(),
 *   age: JsonDecoder.number()
 * });
 *
 * userDecoder.decode({name: 'John', age: 30}); // Ok<User>
 * userDecoder.decode({name: 'John', age: 30, extra: 'field'}); // Err with issues: [{ message: 'Unknown key "extra" found in strict object', path: ['extra'] }]
 * ```
 *
 * @example
 * ```ts
 * // Use the fromKey API to decode from different JSON keys
 * const userDecoder = JsonDecoder.objectStrict<User>({
 *   name: { fromKey: 'user_name', decoder: JsonDecoder.string() },
 *   age: JsonDecoder.number()
 * });
 *
 * userDecoder.decode({user_name: 'John', age: 30}); // Ok<User>
 * ```
 */
export function objectStrict<T, Fields>(
  decoders: DecoderObjectStrict<T> & Fields
): Decoder<ObjectOutput<T, Fields>>;
/**
 * The same decoder, with an explicit output type. TypeScript uses this signature for a call with one type argument, such as `objectStrict<User>(...)`.
 *
 * @category Data Structures
 */
export function objectStrict<T>(decoders: DecoderObjectStrict<T>): Decoder<T>;
export function objectStrict<T>(decoders: DecoderObjectStrict<T>): Decoder<T> {
  return new Decoder<T>(
    objectStrictFn<T>(
      normalizeFields<Decoder<any>>(
        decoders as Record<string, FieldSpec<Decoder<any>>>,
        Decoder.toDecodeFn
      )
    )
  );
}
