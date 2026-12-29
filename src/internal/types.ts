/**
 * The type-level shapes shared by both entry points.
 *
 * Each shape is declared once here so the main entry and `./mini` cannot drift apart.
 * This module has no dependency on the `Decoder` class: {@link FromDecoder} recovers a decoder's output type from either representation,
 * so the shapes built on it serve both entries unchanged.
 *
 * Two rules, because public signatures use these types:
 * - Do not add the `internal` tag. `stripInternal` removes a tagged type, and the signatures that use it stop resolving.
 * - Declare a type that both entry points export with its public name, and re-export it.
 *   With an alias in each entry point, the declarations of a consumer refer to this file, which is an error (TS2742).
 *
 * @module
 */

import type { Result } from '../utils/result';

// Reads both representations: the `Decoder` class of the main entry, and the plain decode function of `./mini`.
// Requires `decodePromise` because a schema of another library, such as Zod, can have a `decode` method too.
// Does not use the `Decoder` class: the ESM and the CommonJS declarations each have their own, and one does not extend the other.
/**
 * Extracts the type that a decoder produces.
 *
 * Use it to get the type from the decoder, instead of declaring the type a second time.
 *
 * @typeParam D - The type of a decoder
 * @category Core Types
 *
 * @example
 * ```ts
 * const userDecoder = JsonDecoder.object({
 *   id: JsonDecoder.number(),
 *   name: JsonDecoder.string()
 * });
 * type User = JsonDecoder.FromDecoder<typeof userDecoder>; // { id: number; name: string }
 * ```
 */
export type FromDecoder<D> = D extends {
  decode(json: unknown): Result<infer T>;
  decodePromise: unknown;
}
  ? T
  : D extends (json: unknown) => Result<infer T>
    ? T
    : never;

/**
 * Maps a tuple of decoders to a tuple of the types they produce.
 *
 * @typeParam T - A tuple of decoder types
 * @category Internal Types
 *
 * @example
 * ```ts
 * type Point = TupleOfResults<[Decoder<number>, Decoder<number>]>; // [number, number]
 * ```
 */
export type TupleOfResults<T extends readonly unknown[]> = {
  [K in keyof T]: FromDecoder<T[K]>;
};

/**
 * Converts a union to an intersection.
 *
 * @category Internal Types
 */
export type UnionToIntersection<U> = (
  U extends any ? (x: U) => any : never
) extends (x: infer I) => any
  ? I
  : never;

/**
 * The intersection of the types that a list of decoders produces. It is the output of `allOf`.
 *
 * @typeParam T - A list of decoder types
 * @category Internal Types
 */
export type AllOfOutput<T extends readonly unknown[]> = UnionToIntersection<
  FromDecoder<T[number]>
>;

/**
 * The property that marks the decoder that `optional()` returns. It exists only in the types.
 *
 * The output type of a decoder is not enough to find an optional field. In a generic function,
 * TypeScript cannot know if `T` contains `undefined`, so it does not resolve the type of the whole object.
 *
 * The key is a string and not a `unique symbol`, because the ESM and the CommonJS declarations each have their own symbol.
 */
export type OptionalMark = { readonly '~optional'?: true };

/** The decoder of an object field, which is either a decoder or a `{ fromKey, decoder }` pair. */
type DecoderOfField<Field> = Field extends {
  fromKey: string;
  decoder: infer D;
}
  ? D
  : Field;

/** The keys of the fields that `optional()` decodes. */
type OptionalKeysOf<Fields> = {
  [K in keyof Fields]: keyof OptionalMark extends keyof DecoderOfField<
    Fields[K]
  >
    ? K
    : never;
}[keyof Fields];

/**
 * An enum object whose member values have the type `E`.
 *
 * The key is not `string`, because that also matches the index signature `[x: number]: string`,
 * which TypeScript adds to an enum that has a numeric member. This union matches every member name, but not a number.
 */
export type EnumObjectOf<E extends string | number> = Readonly<
  Record<Capitalize<string> | Uncapitalize<string>, E>
>;

/**
 * The type an `emptyObject` decoder produces.
 *
 * @category Internal Types
 */
export type EmptyObject = Record<string, never>;

/**
 * The type that `object` and `objectStrict` infer: `T`, with an optional property for each field of `Fields`
 * that `optional` decodes.
 *
 * Without optional fields the result is `T` itself, so a generic function can still read its properties.
 * The last mapped type only joins the two parts, so that an editor shows one object.
 *
 * @category Internal Types
 */
export type ObjectOutput<T, Fields> = [OptionalKeysOf<Fields>] extends [never]
  ? T
  : Omit<T, OptionalKeysOf<Fields>> &
        Partial<Pick<T, OptionalKeysOf<Fields> & keyof T>> extends infer Output
    ? { [K in keyof Output]: Output[K] }
    : never;
