/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder } from '../core';
import { lazyFn } from '../internal/schemas';

/**
 * Decoder for recursive data structures.
 *
 * For a recursive union, use it with {@link discriminatedUnion}, not with {@link oneOf}. The reason is in the documentation of `oneOf`.
 *
 * @category Data Structures
 * @param mkDecoder A function that returns a decoder
 * @returns A decoder that can handle recursive data structures
 *
 * @example
 * ```ts
 * interface Tree {
 *   value: number;
 *   children?: Tree[];
 * }
 *
 * const treeDecoder: JsonDecoder.Decoder<Tree> = JsonDecoder.lazy(() =>
 *   JsonDecoder.object<Tree>({
 *     value: JsonDecoder.number(),
 *     children: JsonDecoder.optional(JsonDecoder.array(treeDecoder))
 *   })
 * );
 * ```
 */
export function lazy<T>(mkDecoder: () => Decoder<T>): Decoder<T> {
  return new Decoder(lazyFn(() => Decoder.toDecodeFn(mkDecoder())));
}
