/**
 * @module
 * @mergeModuleWith decoders
 * @category Main entry point
 */

import { Decoder, type FromDecoder } from '../core';
import { oneOfFn } from '../internal/schemas';

// `T` takes the type that the context expects, such as the type of a variable, so that `constant('dark')` is not widened to `string`.
// The output does not use it, because the condition is always true.
// `readonly []` makes TypeScript infer a tuple. In an array, it drops an alternative that is a subtype of another one.

/**
 * Decoder for a union of alternatives. Tries each decoder in order and returns
 * the first success. When all of them fail, it returns a summary issue stating
 * that none matched, followed by every alternative's failure; issues that share
 * a path are collapsed into a single "X or Y" message so competing alternatives
 * don't read as conjunctive requirements.
 *
 * **When to use:** reach for `oneOf` for flat unions (primitives, literals) or
 * "try these shapes in order". For other common unions there are more precise
 * tools that produce cleaner errors:
 * - tagged object unions (a shared literal field) -> {@link discriminatedUnion}
 * - `X | null` -> {@link nullable}
 * - `X | undefined` -> {@link optional}
 *
 * @category Utils
 * @param decoders Array of decoders to try in sequence
 * @returns A decoder that tries each decoder in sequence until one succeeds
 *
 * @example
 * ```ts
 * // The output type is inferred as the union of the alternatives.
 * const stringOrNumber = JsonDecoder.oneOf([
 *   JsonDecoder.string(),
 *   JsonDecoder.number()
 * ]); // Decoder<string | number>
 *
 * // Pass an explicit type argument to state the target type instead.
 * const stringOrNumber2 = JsonDecoder.oneOf<string | number>([
 *   JsonDecoder.string(),
 *   JsonDecoder.number()
 * ]);
 *
 * stringOrNumber.decode('hello'); // Ok<string>
 * stringOrNumber.decode(42); // Ok<number>
 * stringOrNumber.decode(true);
 * // Err({ issues: [
 * //   { message: 'no alternative matched (tried 2)', path: [] },
 * //   { message: 'true is not a valid string or true is not a valid number', path: [] }
 * // ] })
 * ```
 *
 * @example
 * ```ts
 * // Every alternative's failure is reported. For `X | null`, prefer nullable(X)
 * // which delegates to X and yields just X's error.
 * const circle = JsonDecoder.object({
 *   kind: JsonDecoder.literal('circle'),
 *   radius: JsonDecoder.number()
 * });
 *
 * JsonDecoder.oneOf([circle, JsonDecoder.nullValue()]).decode({ kind: 'circle', radius: 'big' });
 * // Err({ issues: [
 * //   { message: 'no alternative matched (tried 2)', path: [] },
 * //   { message: '{"kind":"circle","radius":"big"} is not null', path: [] },
 * //   { message: '"big" is not a valid number', path: ['radius'] }
 * // ] })
 *
 * JsonDecoder.nullable(circle).decode({ kind: 'circle', radius: 'big' });
 * // Err({ issues: [{ message: '"big" is not a valid number', path: ['radius'] }] })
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
  return new Decoder<any>(oneOfFn(decoders.map(Decoder.toDecodeFn)));
}
