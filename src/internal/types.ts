/**
 * The type-level shapes shared by both entry points.
 *
 * Each shape is declared once here so the main entry and `./mini` cannot drift apart.
 * This module has no dependency on the `Decoder` class: {@link OutputOf} recovers a decoder's output type from either representation,
 * so the shapes built on it serve both entries unchanged.
 *
 * @module
 * @internal
 */

import type { Result } from '../utils/result';

/**
 * The type a decoder produces, read from either representation: the `Decoder` class used by the main entry,
 * or the plain decode function used by `./mini`.
 *
 * Requires `decodePromise` because a schema of another library, such as Zod, can have a `decode` method too.
 * Does not use the `Decoder` class: the ESM and the CommonJS declarations each have their own, and one does not extend the other.
 *
 * @internal
 */
export type OutputOf<D> = D extends {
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
 * @internal
 */
export type OutputsOf<T> = { [K in keyof T]: OutputOf<T[K]> };

/**
 * Union to intersection inference.
 *
 * @internal
 */
export type UnionToIntersectionOf<U> = (
  U extends any ? (x: U) => any : never
) extends (x: infer I) => any
  ? I
  : never;

/**
 * The intersection of every decoder's output in a list.
 *
 * @internal
 */
export type IntersectionOfOutputs<T extends readonly unknown[]> =
  UnionToIntersectionOf<OutputOf<T[number]>>;

/**
 * The property that marks the decoder that `optional()` returns. It exists only in the types.
 *
 * The output type of a decoder is not enough to find an optional field. In a generic function,
 * TypeScript cannot know if `T` contains `undefined`, so it does not resolve the type of the whole object.
 *
 * The key is a string and not a `unique symbol`, because the ESM and the CommonJS declarations each have their own symbol.
 *
 * @internal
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
 *
 * @internal
 */
export type EnumObjectOf<E extends string | number> = Readonly<
  Record<Capitalize<string> | Uncapitalize<string>, E>
>;

/**
 * The type an `emptyObject` decoder produces. Re-exported by both entry points,
 * so unlike the shapes above it is public API.
 *
 * @category Internal Types
 */
export type EmptyObject = Record<string, never>;

// Declared with its public name. With an alias in each entry point, the declarations of a consumer refer to this file.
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
