/**
 * This module contains the Result type, which is a type-safe way to handle success and error cases.
 *
 * @module result
 * @category Main entry point
 */

import { formatIssues } from '../internal/runtime';

/**
 * Identifies the kind of failure. The values are stable, so code can compare them.
 *
 * | Code                 | Reported by                                                                         |
 * | -------------------- | ----------------------------------------------------------------------------------- |
 * | `invalid_type`       | Every decoder that expects one type, such as `string`, `array` or `object`          |
 * | `missing_key`        | `object`, `objectStrict` and `discriminatedUnion`, when a required key is absent    |
 * | `invalid_literal`    | `literal` and `literals`                                                            |
 * | `invalid_enum_value` | `enumeration`                                                                       |
 * | `invalid_length`     | `tuple`, when the number of items is wrong                                          |
 * | `unknown_key`        | `objectStrict`                                                                      |
 * | `invalid_tag`        | `discriminatedUnion`                                                                |
 * | `no_match`           | `oneOf`, and an item of `alternatives` that joins failures with different codes     |
 * | `custom`             | `fail` and {@link customIssue}                                                      |
 */
export type DecodingIssueCode =
  | 'invalid_type'
  | 'missing_key'
  | 'invalid_literal'
  | 'invalid_enum_value'
  | 'invalid_length'
  | 'unknown_key'
  | 'invalid_tag'
  | 'no_match'
  | 'custom';

/**
 * A single decoding failure: what failed, and the path from
 * the root of the decoded value to the field that failed.
 *
 * @example
 * ```typescript
 * // A failure at users[2].name would look like:
 * const issue: DecodingIssue = {
 *   code: 'invalid_type',
 *   message: 'null is not a valid string',
 *   path: ['users', 2, 'name'],
 *   expected: 'string',
 *   received: null
 * };
 * ```
 */
export interface DecodingIssue {
  readonly code: DecodingIssueCode;
  /** Text for people. It can change in any release, so compare `code` instead. */
  readonly message: string;
  /**
   * Path segments from the decoded root to the failing field.
   * An empty array means the failure is at the root level.
   */
  readonly path: ReadonlyArray<string | number>;
  /**
   * Describes the accepted value. Absent when the decoder cannot describe it.
   * It is text for people and can change in any release, so compare `code` instead.
   */
  readonly expected?: string;
  /** The rejected value itself, not a copy and not rendered as text. */
  readonly received?: unknown;
  /**
   * Why each alternative of `oneOf` failed. Only an issue with the code `no_match` has it.
   * Failures at the same path are joined into one issue.
   *
   * The paths start at the value that `oneOf` received, not at the root. The `path` of this issue is the location of that value.
   */
  readonly alternatives?: ReadonlyArray<DecodingIssue>;
}

/**
 * Creates an issue with the code `custom`, for decoders that you write yourself.
 *
 * @param message - Describes the failure.
 * @param path - The path to the failing field. The default is the root.
 *
 * @example
 * ```typescript
 * const evenDecoder = new JsonDecoder.Decoder<number>(json =>
 *   typeof json === 'number' && json % 2 === 0
 *     ? JsonDecoder.ok(json)
 *     : JsonDecoder.err([JsonDecoder.customIssue('Expected an even number')])
 * );
 * ```
 */
export function customIssue(
  message: string,
  path: ReadonlyArray<string | number> = []
): DecodingIssue {
  return { code: 'custom', message, path };
}

/**
 * A successful result.
 *
 * @typeParam T - The type of the value
 */
export interface Ok<T> {
  readonly ok: true;
  readonly value: T;
}

/**
 * A failed result, with one or more issues.
 */
export interface Err {
  readonly ok: false;
  readonly issues: ReadonlyArray<DecodingIssue>;
}

/**
 * What a decoder returns: an {@link Ok} or an {@link Err}. It is a plain object, and `ok` tells them apart.
 *
 * @typeParam T - The type of the successful value
 *
 * @example
 * ```typescript
 * const result: Result<number> = JsonDecoder.number().decode(json);
 * if (result.ok) {
 *   console.log(result.value);
 * } else {
 *   console.log(result.issues);
 * }
 * ```
 */
export type Result<T> = Ok<T> | Err;

/**
 * Creates a successful result.
 *
 * @typeParam T - The type of the value
 * @param value - The successful value
 *
 * @example
 * ```typescript
 * const result = JsonDecoder.ok(42);
 * // result is { ok: true, value: 42 }
 * ```
 */
export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

/**
 * Creates a failed result.
 *
 * Without a type argument it is a `Result<never>`, so it fits a result of any type.
 *
 * @param issues - One or more structured issues describing what went wrong and where.
 *
 * @example
 * ```typescript
 * const result = JsonDecoder.err([JsonDecoder.customIssue('Invalid number', ['age'])]);
 * // result is { ok: false, issues: [{ code: 'custom', message: 'Invalid number', path: ['age'] }] }
 * ```
 */
export function err(issues: ReadonlyArray<DecodingIssue>): Result<never>;
/**
 * The same result, with an explicit value type. TypeScript uses this signature for a call with one type argument, such as `err<User>(...)`.
 */
export function err<T>(issues: ReadonlyArray<DecodingIssue>): Result<T>;
export function err<T>(issues: ReadonlyArray<DecodingIssue>): Result<T> {
  return { ok: false, issues };
}

/**
 * Transforms the value of a successful result. Returns a failed result unchanged.
 *
 * @param result - The result to transform.
 * @param fn - Receives the value and returns the new one.
 *
 * @example
 * ```typescript
 * mapOk(ok(5), n => n * 2); // { ok: true, value: 10 }
 * ```
 */
export function mapOk<T, O>(result: Result<T>, fn: (value: T) => O): Result<O> {
  return result.ok ? ok(fn(result.value)) : result;
}

/**
 * Transforms the issues of a failed result. Returns a successful result unchanged.
 *
 * @param result - The result to transform.
 * @param fn - Receives the issues and returns the new list.
 *
 * @example
 * ```typescript
 * // Add the location of the value in a larger document
 * mapErr(result, issues =>
 *   issues.map(issue => ({ ...issue, path: ['body', ...issue.path] }))
 * );
 * ```
 */
export function mapErr<T>(
  result: Result<T>,
  fn: (issues: ReadonlyArray<DecodingIssue>) => ReadonlyArray<DecodingIssue>
): Result<T> {
  return result.ok ? result : err(fn(result.issues));
}

/**
 * Returns the value of a successful result, or `defaultValue` for a failed one.
 *
 * @param result - The result to read.
 * @param defaultValue - Returned when the result is an {@link Err}.
 *
 * @example
 * ```typescript
 * getOrElse(JsonDecoder.number().decode('x'), 0); // 0
 * ```
 */
export function getOrElse<T>(result: Result<T>, defaultValue: T): T {
  return result.ok ? result.value : defaultValue;
}

/**
 * Converts both cases of a result to one type.
 *
 * @param result - The result to convert.
 * @param onOk - Called with the value of a successful result.
 * @param onErr - Called with the issues of a failed result.
 *
 * @example
 * ```typescript
 * const text = fold(
 *   JsonDecoder.number().decode(json),
 *   value => `Received ${value}`,
 *   issues => `Failed with ${issues.length} issues`
 * );
 * ```
 */
export function fold<T, O>(
  result: Result<T>,
  onOk: (value: T) => O,
  onErr: (issues: ReadonlyArray<DecodingIssue>) => O
): O {
  return result.ok ? onOk(result.value) : onErr(result.issues);
}

/**
 * The error that `parse()`, `decodePromise()` and {@link unwrap} produce for a failed result.
 *
 * `instanceof` fails when the error comes from another copy of the package. Compare `error.name` with `'DecodingError'` in that case.
 *
 * @example
 * ```typescript
 * try {
 *   userDecoder.parse(json);
 * } catch (error) {
 *   if (error instanceof JsonDecoder.DecodingError) {
 *     console.log(error.message); // 'id: "x" is not a valid number'
 *     console.log(error.issues[0].path); // ['id']
 *   }
 * }
 * ```
 */
export class DecodingError extends Error {
  /**
   * @param issues - The issues of the failed result. The error keeps them on `cause` too, as in v4.
   */
  constructor(issues: ReadonlyArray<DecodingIssue>) {
    super(formatIssues(issues), { cause: issues });
  }

  // Both properties are getters, so that `JSON.stringify(error)` does not include them.
  // `received` can hold private data, or a value that makes `JSON.stringify` throw.

  /** Always `'DecodingError'`, also in minified code. */
  override get name(): 'DecodingError' {
    return 'DecodingError';
  }

  /** The issues of the failed result. */
  get issues(): ReadonlyArray<DecodingIssue> {
    return this.cause as ReadonlyArray<DecodingIssue>;
  }
}

/**
 * Returns the value of a successful result, or throws the same error as `parse()` for a failed one.
 *
 * @param result - The result to read.
 * @throws A {@link DecodingError} when the result is an {@link Err}.
 *
 * @example
 * ```typescript
 * unwrap(JsonDecoder.string().decode('hello')); // 'hello'
 * unwrap(JsonDecoder.string().decode(123)); // throws DecodingError('123 is not a valid string')
 * ```
 */
export function unwrap<T>(result: Result<T>): T {
  if (result.ok) {
    return result.value;
  }
  throw new DecodingError(result.issues);
}
