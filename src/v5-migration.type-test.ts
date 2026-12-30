/**
 * Checks a claim of `assets/documents/v5-migration.md`: TypeScript reports each v4 name and signature that the guide replaces.
 *
 * Every line below compiles with v4. If one compiles with v5, this file fails to compile.
 *
 * @module
 * @internal
 */

import * as JsonDecoder from './index';
import * as Mini from './mini';

const result = JsonDecoder.string().decode('a');
const issues = [{ message: 'Wrong', path: [] }];

// @ts-expect-error `result.ok`
export const isOk = result.isOk();
// @ts-expect-error `mapOk(result, fn)`
export const mapped = result.map(text => text.length);
// @ts-expect-error `ok(value)`
export const newOk = new JsonDecoder.Ok('a');
// @ts-expect-error `err(issues)`
export const newErr = new JsonDecoder.Err([]);
// @ts-expect-error `result.ok`
export const instanceOfOk = result instanceof JsonDecoder.Ok;
// @ts-expect-error `!result.ok`
export const instanceOfErr = result instanceof JsonDecoder.Err;
// @ts-expect-error `Err`, without a parameter
export type ErrWithParameter = JsonDecoder.Err<string>;

// @ts-expect-error `customIssue(message, path)`
export const issueWithoutCode = JsonDecoder.err(issues);
// @ts-expect-error `customIssue(message, path)`
export const miniIssueWithoutCode = Mini.err(issues);

// @ts-expect-error `unknown()` or `constant(value)`
export const succeed = JsonDecoder.succeed();
// @ts-expect-error `unknown()` or `constant(value)`
export const miniSucceed = Mini.succeed();

// @ts-expect-error `fallback(decoder, defaultValue)`
export const fallback = JsonDecoder.fallback(0, JsonDecoder.number());
// @ts-expect-error `fallback(decoder, defaultValue)`
export const miniFallback = Mini.fallback(0, Mini.number());

// @ts-expect-error `nullValue()`
export const nullAlias = JsonDecoder.null();
// @ts-expect-error `undefinedValue()`
export const undefinedAlias = JsonDecoder.undefined();

// @ts-expect-error `FromDecoder`
export type Output = JsonDecoder.DecoderOutput<JsonDecoder.Decoder<string>>;
// @ts-expect-error `FromDecoder`
export type MiniOutput = Mini.DecoderOutput<Mini.Decoder<string>>;

export const uncheckedInput = new JsonDecoder.Decoder<number>(json =>
  // @ts-expect-error check the type of `json` first
  JsonDecoder.ok(json.length)
);
export const miniUncheckedInput: Mini.Decoder<number> = json =>
  // @ts-expect-error check the type of `json` first
  Mini.ok(json.length);

export const genericFields = <T>(
  fields: JsonDecoder.DecoderObject<T>
): JsonDecoder.Decoder<T> =>
  // @ts-expect-error `object<T>(fields)`
  JsonDecoder.object(fields);
