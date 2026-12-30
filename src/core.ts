/**
 * This module contains the Decoder type, which is a type-safe way to handle JSON decoding.
 * @module core
 * @category Main entry point
 */

import * as Result from './utils/result';
import type { StandardSchemaV1 } from './utils/standard-schema-v1';
import { copyFailure, toNestedFn, toPublicFn } from './internal/failures';
import { formatIssues, type DecodeFn } from './internal/runtime';
import type { OutputOf } from './internal/types';
export { formatIssuePath } from './internal/runtime';

/**
 * Extracts the type parameter T from a JsonDecoder.Decoder<T>.
 *
 * This utility type is useful when you want to get the type that a decoder will produce,
 * without having to manually specify it.
 *
 * @example
 * ```typescript
 * const userDecoder = JsonDecoder.object({
 *   id: JsonDecoder.number(),
 *   name: JsonDecoder.string()
 * });
 *
 * // You can extract the type from the decoder:
 * type User = JsonDecoder.FromDecoder<typeof userDecoder>;
 * ```
 *
 * @typeParam D - A JsonDecoder.Decoder type
 * @category Core Types
 */
export type FromDecoder<D> = OutputOf<D>;

/**
 * A decoder that can validate and transform JSON data into strongly typed TypeScript values.
 *
 * @example
 * Let's replicate the string decoder:
 * ```ts
 * const myStringDecoder = (): JsonDecoder.Decoder<string> => new JsonDecoder.Decoder(
 *   (json: unknown) => {
 *     if (typeof json === 'string') {
 *       return JsonDecoder.ok(json);
 *     } else {
 *       return JsonDecoder.err([{ message: 'Expected a string', path: [] }]);
 *     }
 *   }
 * );
 * myStringDecoder().decode('hello'); // Ok<string>({value: 'hello'})
 * myStringDecoder().decode(123); // Err({ issues: [{ message: 'Expected a string', path: [] }] })
 * ```
 *
 * @template T - The type that this decoder will produce when successful
 * @category Core Types
 */
export class Decoder<T> implements StandardSchemaV1<unknown, T> {
  /**
   * Creates a new decoder that can validate and transform JSON data into strongly typed TypeScript values.
   *
   * @param decodeFn - A function that takes a JSON object and returns a Result<T>
   * @category Constructor
   */
  constructor(private decodeFn: (json: any) => Result.Result<T>) {}

  /**
   * Unwraps a decoder into the plain decode function that the shared schema factories in `src/internal` take.
   * A static method reaches `decodeFn` without widening the class API,
   * and returns it directly so adapting adds no call indirection.
   *
   * @internal
   */
  static toDecodeFn<U>(decoder: Decoder<U>): DecodeFn<U> {
    return decoder.decodeFn;
  }

  /**
   * Parses a JSON object of type <T> and returns the decoded value or throws an error
   * @param json The JSON object to decode
   * @returns The decoded value of type T
   * @throws {Error} Throws an Error whose message describes the failure and whose `cause` contains the structured `DecodingIssue[]`
   * @category Entry Point
   *
   * @example
   * ```ts
   * JsonDecoder.string().parse('hello'); // 'hello'
   * JsonDecoder.string().parse(123); // throws Error('123 is not a valid string')
   *
   * // The thrown message prefixes each failure with its location, array indices use bracket notation:
   * const decoder = JsonDecoder.object({ items: JsonDecoder.array(JsonDecoder.number()) });
   * decoder.parse({ items: ['x'] }); // throws Error('items[0]: "x" is not a valid number')
   * ```
   */
  parse(json: any): T {
    const result = this.decode(json);
    if (result.isOk()) {
      return result.value;
    } else {
      const failure = result as Result.Err<T>;
      throw new Error(formatIssues(failure.issues), { cause: failure.issues });
    }
  }

  /**
   * Decodes a JSON object of type <T> and returns a Result<T>
   * @param json The JSON object to decode
   * @returns A Result containing either the decoded value or an error message
   * @category Entry Point
   *
   * @example
   * ```ts
   * JsonDecoder.string().decode('hi'); // Ok<string>({value: 'hi'})
   * JsonDecoder.string().decode(5); // Err({ issues: [{ message: '5 is not a valid string', path: [] }] })
   * ```
   */
  decode(json: any): Result.Result<T> {
    return this.decodeFn(json);
  }

  /**
   * The Standard Schema interface for this decoder.
   * @see [Standard Schema](https://standardschema.dev)
   * @category Entry Point
   */
  '~standard': StandardSchemaV1.Props<unknown, T> = {
    version: 1 as const,
    vendor: 'ts.data.json',
    validate: (value: unknown): StandardSchemaV1.Result<T> => {
      const result = this.decode(value);
      if (result.isOk()) {
        return { value: result.value };
      } else {
        const failure = result as Result.Err<T>;
        return {
          issues: failure.issues.map(issue => ({
            message: issue.message,
            path:
              issue.path.length > 0
                ? issue.path.map(segment => ({ key: segment }))
                : undefined
          }))
        };
      }
    }
  };

  /**
   * Decodes a JSON object of type <T> and returns a Promise<T>
   * @param json The JSON object to decode
   * @returns A Promise that resolves with the decoded value or rejects with an error message
   * @category Entry Point
   *
   * @example
   * ```ts
   * JsonDecoder.string().decodePromise('hola').then(res => console.log(res)); // 'hola'
   * JsonDecoder.string().decodePromise(2).catch(err => console.log(err.message)); // '2 is not a valid string'
   * ```
   */
  decodePromise(json: any): Promise<T> {
    return new Promise((resolve, reject) => {
      const result = this.decode(json);
      if (result.isOk()) {
        return resolve(result.value);
      } else {
        const failure = result as Result.Err<T>;
        return reject(
          new Error(formatIssues(failure.issues), { cause: failure.issues })
        );
      }
    });
  }

  /**
   * If the decoder has succeeded, transforms the decoded value into something else
   * @param fn The transformation function
   * @returns A new decoder that applies the transformation
   * @category Transformation
   *
   * @example
   * ```ts
   * // Decode a string, then transform it into a Date
   * const dateDecoder = JsonDecoder.string().map(stringDate => new Date(stringDate));
   * // Ok scenario
   * dateDecoder.decode('2018-12-21T18:22:25.490Z'); // Ok<Date>({value: Date(......)})
   * // Err scenario
   * dateDecoder.decode(false); // Err({ issues: [{ message: 'false is not a valid string', path: [] }] })
   * ```
   */
  map<O>(fn: (value: T) => O): Decoder<O> {
    const decode = toNestedFn(this.decodeFn);
    return new Decoder<O>(
      toPublicFn((json: any) => {
        const result = decode(json);
        return result.isOk()
          ? Result.ok(fn(result.value))
          : copyFailure(result);
      })
    );
  }

  /**
   * Chain together a sequence of decoders that may fail.
   * @param fn Function that returns a new decoder
   * @returns A new decoder that chains the current decoder with the result of fn
   * @category Transformation
   *
   * @example
   * ```ts
   * const adultDecoder = JsonDecoder.number().flatMap(age =>
   *   age >= 18
   *     ? JsonDecoder.succeed()
   *     : JsonDecoder.fail(`Age ${age} is less than 18`)
   * );
   * adultDecoder.decode(18); // Ok<number>({value: 18})
   * adultDecoder.decode(17); // Err({ issues: [{ message: 'Age 17 is less than 18', path: [] }] })
   * ```
   */
  flatMap<O>(fn: (value: T) => Decoder<O>): Decoder<O> {
    const decode = toNestedFn(this.decodeFn);
    return new Decoder<O>(
      toPublicFn((json: any) => {
        const result = decode(json);
        if (!result.isOk()) {
          return copyFailure(result);
        }
        const next = fn(result.value);
        // A subclass or a test can replace `decode`.
        return next.decode === Decoder.prototype.decode
          ? toNestedFn(next.decodeFn)(json)
          : next.decode(json);
      })
    );
  }
}
