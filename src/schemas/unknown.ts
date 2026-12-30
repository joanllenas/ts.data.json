/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder } from '../core';
import { unknownFn } from '../internal/schemas';

/**
 * Decoder that accepts any input and returns it unchanged.
 *
 * To accept a value inside {@link Decoder.flatMap}, use {@link constant} instead, because it keeps the type.
 *
 * @category Utils
 * @returns A decoder that accepts any input
 *
 * @example
 * ```ts
 * const eventDecoder = JsonDecoder.object({
 *   name: JsonDecoder.string(),
 *   payload: JsonDecoder.unknown()
 * }); // Decoder<{ name: string; payload: unknown }>
 * ```
 */
export function unknown(): Decoder<unknown> {
  return new Decoder<unknown>(unknownFn());
}
