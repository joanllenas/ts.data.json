/**
 * Function-based entry point for ts.data.json.
 *
 * @example
 * ```ts
 * import * as J from 'ts.data.json/mini';
 *
 * const user = J.object({ id: J.number(), name: J.string() });
 *
 * J.decode(user, json);            // Result<{ id: number; name: string }>
 * J.parse(user, json);             // throws on failure
 * const trimmed = J.map(J.string(), s => s.trim());
 * ```
 *
 * @module mini
 * @category Mini entry point
 */

import { mapOk, unwrap, type DecodingIssue, type Result } from './utils/result';
import { toPlainResult } from './internal/nested-failures';
import { standardSchemaProps, type DecodeFn } from './internal/runtime';
import type {
  AllOfOutput,
  EmptyObject,
  EnumObjectOf,
  FromDecoder,
  ObjectOutput,
  OptionalMark,
  TupleOfResults
} from './internal/types';
import type { StandardSchemaV1 } from './utils/standard-schema-v1';
import {
  stringFn,
  numberFn,
  booleanFn,
  nullFn,
  undefinedFn,
  constantFn,
  unknownFn,
  failFn,
  literalFn,
  literalsFn,
  enumerationFn,
  emptyObjectFn,
  arrayFn,
  tupleFn,
  objectFn,
  objectStrictFn,
  recordFn,
  optionalFn,
  nullableFn,
  fallbackFn,
  lazyFn,
  oneOfFn,
  allOfFn,
  discriminatedUnionFn,
  normalizeFields,
  type FieldSpec
} from './internal/schemas';

/** @category Results */
export {
  ok,
  err,
  mapOk,
  mapErr,
  getOrElse,
  fold,
  unwrap,
  type Ok,
  type Err,
  type Result
} from './utils/result';

/** @category Error Handling */
export {
  DecodingError,
  customIssue,
  type DecodingIssue,
  type DecodingIssueCode
} from './utils/result';

/** @category Error Handling */
export { formatIssue, formatIssuePath, formatIssues } from './internal/runtime';

/** @category Core Types */
export type { FromDecoder } from './internal/types';

/** @category Core Types */
export type { StandardSchemaV1 } from './utils/standard-schema-v1';

/** @category Internal Types */
export type {
  AllOfOutput,
  EmptyObject,
  ObjectOutput,
  TupleOfResults,
  UnionToIntersection
} from './internal/types';

// ---------------------------------------------------------------------------
// Core types
// ---------------------------------------------------------------------------

/**
 * A decoder: a function that validates an unknown JSON value and returns a {@link Result}.
 * Build decoders with the schema functions below, run them with {@link decode}, {@link parse}, or {@link decodePromise},
 * and combine them with {@link map} and {@link flatMap}
 *
 * @category Core Types
 */
export type Decoder<T> = (json: unknown) => Result<T>;

// ---------------------------------------------------------------------------
// Schema builders
//
// These re-expose the shared factories with decoder-precise public types. The
// typed-const form (`export const x: Sig = xFn`) adds no runtime wrapper,
// because the factories already take and return plain decode functions.
// ---------------------------------------------------------------------------

/**
 * Decoder for `string` values.
 *
 * @category Primitives
 * @function
 */
export const string: () => Decoder<string> = stringFn;

/**
 * Decoder for finite `number` values. Rejects `NaN` and `Infinity`.
 *
 * @category Primitives
 * @function
 */
export const number: () => Decoder<number> = numberFn;

/**
 * Decoder for `boolean` values.
 *
 * @category Primitives
 * @function
 */
export const boolean: () => Decoder<boolean> = booleanFn;

/**
 * Decoder for `null` values.
 *
 * @category Primitives
 * @function
 */
export const nullValue: () => Decoder<null> = nullFn;

/**
 * Decoder for `undefined` values.
 *
 * @category Primitives
 * @function
 */
export const undefinedValue: () => Decoder<undefined> = undefinedFn;

/**
 * Decoder that always succeeds with the provided value, ignoring its input.
 *
 * @category Utils
 * @function
 */
export const constant: <T>(value: T) => Decoder<T> = constantFn;

/**
 * Decoder that accepts any input and returns it unchanged.
 *
 * To accept a value inside {@link flatMap}, use {@link constant} instead, because it keeps the type.
 *
 * @category Utils
 * @function
 */
export const unknown: () => Decoder<unknown> = unknownFn;

/**
 * Decoder that always fails with the given error message or list of issues.
 *
 * Without a type argument it is a `Decoder<never>`, so it adds nothing to the type of a union.
 *
 * @category Utils
 * @function
 */
export const fail: {
  (error: string | ReadonlyArray<DecodingIssue>): Decoder<never>;
  <T>(error: string | ReadonlyArray<DecodingIssue>): Decoder<T>;
} = failFn;

/**
 * Decoder that only accepts the exact provided value.
 *
 * @category Utils
 * @function
 */
export const literal: <const T>(value: T) => Decoder<T> = literalFn;

/**
 * Decoder that accepts any value of a list, for a union of literal types.
 *
 * Prefer it over {@link oneOf} with a {@link literal} for each value, because its message names all the accepted values once.
 * For a TypeScript `enum`, use {@link enumeration}.
 *
 * TypeScript does not report a missing value when you assign the result to the decoder of a larger union.
 *
 * @category Utils
 * @function
 *
 * @example
 * ```ts
 * literals(['error', 'warning']); // Decoder<'error' | 'warning'>
 * ```
 */
export const literals: <const T extends string | number | boolean | null>(
  values: ReadonlyArray<T>
) => Decoder<T> = literalsFn;

/**
 * Decoder for `enum` values.
 *
 * Accepts the values of the enum, not its member names.
 * The output type is inferred from the enum. Pass an explicit type argument to state it instead.
 *
 * @category Data Structures
 * @function
 */
export const enumeration: <E extends string | number>(
  enumObj: EnumObjectOf<E>
) => Decoder<E> = enumerationFn;

/**
 * Decoder for an empty object (`{}`).
 *
 * @category Data Structures
 * @function
 */
export const emptyObject: () => Decoder<EmptyObject> = emptyObjectFn;

/**
 * Decoder for arrays whose elements all match `decoder`.
 *
 * @category Data Structures
 * @function
 */
export const array: <T>(decoder: Decoder<T>) => Decoder<Array<T>> = arrayFn;

/**
 * Decoder for `Record<string, V>` values.
 *
 * @category Data Structures
 * @function
 */
export const record: <V>(decoder: Decoder<V>) => Decoder<{ [K: string]: V }> =
  recordFn;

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
export interface OptionalDecoder<T> extends OptionalMark {
  (json: unknown): Result<T | undefined>;
}

/**
 * Decoder that accepts the decoded value or `undefined`.
 *
 * In an object decoder, the field becomes an optional property.
 * When the key is absent from the input, it is absent from the result too.
 *
 * @category Utils
 * @function
 */
export const optional: <T>(decoder: Decoder<T>) => OptionalDecoder<T> =
  optionalFn;

/**
 * Decoder that accepts the decoded value or `null`.
 *
 * @category Utils
 * @function
 */
export const nullable: <T>(decoder: Decoder<T>) => Decoder<T | null> =
  nullableFn;

/**
 * Decoder that falls back to `defaultValue` when `decoder` fails.
 *
 * `defaultValue` can also be a function that receives the issues and returns the value.
 * Use a function to log the issues, or to create a new array or object for each failure.
 *
 * In the issues that a function receives, the path starts at the value that `fallback` received, not at the root.
 * When the key of the field is absent, that value is `undefined`, so the code is not `missing_key`.
 *
 * @category Utils
 * @function
 */
export const fallback: <T>(
  decoder: Decoder<T>,
  defaultValue: T | ((issues: ReadonlyArray<DecodingIssue>) => T)
) => Decoder<T> = fallbackFn;

/**
 * Decoder for recursive structures, resolving `mkDecoder` lazily.
 *
 * @category Data Structures
 * @function
 */
export const lazy: <T>(mkDecoder: () => Decoder<T>) => Decoder<T> = lazyFn;

// --- Builders whose precise types need a thin wrapper ----------------------

/**
 * Field spec for {@link object}: a decoder for the same JSON key, or `{ fromKey, decoder }` to read a different key.
 *
 * @category Internal Types
 */
export type DecoderObject<T> = {
  [P in keyof Required<T>]:
    Decoder<T[P]> | { fromKey: string; decoder: Decoder<T[P]> };
};

/**
 * Field spec for {@link objectStrict}. Identical to {@link DecoderObject}.
 *
 * @category Internal Types
 */
export type DecoderObjectStrict<T> = DecoderObject<T>;

// A `DecoderObject` is heterogeneous, so it has to be widened before its entries can be iterated.
// `d => d` is the identity: a mini decoder already is the plain function the shared factories take.
const fieldsOf = <T>(decoders: DecoderObject<T>) =>
  normalizeFields<Decoder<any>>(
    decoders as Record<string, FieldSpec<Decoder<any>>>,
    d => d
  );

/**
 * Decoder for objects with the given field decoders.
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
  return objectFn<T>(fieldsOf(decoders));
}

/**
 * Like {@link object}, but fails when the input has unknown keys.
 *
 * @category Data Structures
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
  return objectStrictFn<T>(fieldsOf(decoders));
}

/**
 * Decoder for fixed-length, fixed-type tuples.
 *
 * @category Data Structures
 */
export function tuple<T extends readonly [] | readonly Decoder<unknown>[]>(
  decoders: T
): Decoder<TupleOfResults<T>> {
  return tupleFn(decoders as ReadonlyArray<DecodeFn<any>>) as Decoder<
    TupleOfResults<T>
  >;
}

/**
 * Decoder that succeeds only if every decoder succeeds, deep-merging results.
 *
 * The output is built only from the results of the decoders, never from the input, so a key that no decoder declares is dropped.
 * Two results that are both plain objects are deeply merged, and the value of the later decoder is kept for a key that both contain.
 * In every other case (a primitive, an array, `null` or a class instance on either side) the later result replaces the earlier one.
 *
 * @category Utils
 */
export function allOf<T extends readonly Decoder<unknown>[]>(
  decoders: T
): Decoder<AllOfOutput<T>> {
  return allOfFn(decoders as ReadonlyArray<DecodeFn<any>>) as Decoder<
    AllOfOutput<T>
  >;
}

// The reasons for this signature are in `src/schemas/one-of.ts`.
/**
 * Decoder that returns the first alternative to succeed.
 *
 * The output type is inferred as the union of the alternatives.
 * Pass an explicit type argument when you want to state the target type instead.
 *
 * When all alternatives fail, it returns one issue with the code `no_match`. Its `alternatives` property has the failures.
 *
 * Do not use it for a recursive type if two or more alternatives contain the recursive field, because the time doubles with each level of the input.
 * Use {@link discriminatedUnion} instead.
 *
 * @category Utils
 *
 * @example
 * ```ts
 * oneOf([string(), number()]); // Decoder<string | number>
 * ```
 */
export function oneOf<T, D extends readonly [] | readonly Decoder<T>[]>(
  decoders: D
): Decoder<D extends readonly Decoder<unknown>[] ? FromDecoder<D[number]> : T>;
/**
 * The same decoder, with an explicit output type. TypeScript uses this signature for a call with one type argument, such as `oneOf<User>(...)`.
 *
 * @category Utils
 */
export function oneOf<T>(decoders: ReadonlyArray<Decoder<T>>): Decoder<T>;
export function oneOf(decoders: ReadonlyArray<Decoder<any>>): Decoder<any> {
  return oneOfFn(decoders);
}

/**
 * Decoder for tagged (discriminated) unions.
 *
 * TypeScript does not report a missing tag when you assign the result to the decoder of a larger union.
 * It also does not compare a key of `mapping` with the literal in its variant.
 *
 * @category Utils
 */
export function discriminatedUnion<M extends Record<string, Decoder<unknown>>>(
  discriminant: string,
  mapping: M
): Decoder<FromDecoder<M[keyof M]>> {
  return discriminatedUnionFn(discriminant, mapping) as Decoder<
    FromDecoder<M[keyof M]>
  >;
}

// ---------------------------------------------------------------------------
// Operations on decoders
// ---------------------------------------------------------------------------

/**
 * Runs a decoder and returns a {@link Result}.
 *
 * A direct call, `decoder(json)`, returns the same data. For very deep input, its `issues` is a getter that builds the list when you read it.
 *
 * Does not throw on invalid input. An exception from a {@link map}, {@link flatMap} or {@link fallback} callback, or from a getter in the input, reaches the caller.
 * So does the `RangeError` of a {@link lazy} or {@link allOf} decoder when the input is circular or nested too deeply.
 *
 * @category Entry Point
 *
 * @example
 * ```ts
 * const r = decode(string(), 'hi'); // Ok<string>
 * ```
 */
export function decode<T>(decoder: Decoder<T>, json: unknown): Result<T> {
  return toPlainResult(decoder(json));
}

/**
 * Runs a decoder and returns the decoded value, throwing on failure.
 *
 * @category Entry Point
 * @throws A {@link DecodingError} when the JSON value is not valid. Its `issues` property holds the structured `DecodingIssue[]`.
 */
export function parse<T>(decoder: Decoder<T>, json: unknown): T {
  return unwrap(decoder(json));
}

/**
 * Runs a decoder and resolves with the decoded value, rejecting with a {@link DecodingError} on failure.
 *
 * @category Entry Point
 */
export function decodePromise<T>(
  decoder: Decoder<T>,
  json: unknown
): Promise<T> {
  // An exception in the executor rejects the promise.
  return new Promise(resolve => resolve(unwrap(decoder(json))));
}

/**
 * Transforms the decoded value of a successful decoder.
 *
 * @category Transformation
 *
 * @example
 * ```ts
 * const date = map(string(), iso => new Date(iso));
 * ```
 */
export function map<T, O>(
  decoder: Decoder<T>,
  fn: (value: T) => O
): Decoder<O> {
  return (json: unknown) => mapOk(decoder(json), fn);
}

/**
 * Chains a decoder into another decoder that depends on the decoded value.
 *
 * @category Transformation
 *
 * @example
 * ```ts
 * const adult = flatMap(number(), age =>
 *   age >= 18 ? constant(age) : fail(`Age ${age} is less than 18`)
 * ); // Decoder<number>
 * ```
 */
export function flatMap<T, O>(
  decoder: Decoder<T>,
  fn: (value: T) => Decoder<O>
): Decoder<O> {
  return (json: unknown) => {
    const result = decoder(json);
    return result.ok ? fn(result.value)(json) : result;
  };
}

/**
 * Adapts a decoder into a [Standard Schema](https://standardschema.dev) so it drops into any Standard-Schema-aware tool.
 * Opt-in, so apps that don't use Standard Schema never bundle the adapter.
 *
 * @category Entry Point
 *
 * @example
 * ```ts
 * const schema = toStandardSchema(object({ id: number() }));
 * schema['~standard'].validate({ id: 1 });
 * ```
 */
export function toStandardSchema<T>(
  decoder: Decoder<T>
): StandardSchemaV1<unknown, T> {
  return { '~standard': standardSchemaProps(decoder) };
}
