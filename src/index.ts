// Every export is named, not `export *`, so this file states the public surface.
// It is checked against `test/expected-exports.ts`.

export {
  Decoder,
  formatIssue,
  formatIssuePath,
  formatIssues,
  type FromDecoder,
  type StandardSchemaV1
} from './core';

// Primitives
export { string } from './schemas/string';
export { number } from './schemas/number';
export { boolean } from './schemas/boolean';
export { nullValue } from './schemas/null';
export { undefinedValue } from './schemas/undefined';
export { literal } from './schemas/literal';
export { literals } from './schemas/literals';
export { enumeration } from './schemas/enum';

// Data structures
export { array } from './schemas/array';
export { tuple, type TupleOfResults } from './schemas/tuple';
export {
  object,
  type DecoderObject,
  type ObjectOutput
} from './schemas/object';
export {
  objectStrict,
  type DecoderObjectStrict
} from './schemas/object-strict';
export { record } from './schemas/record';
export { emptyObject, type EmptyObject } from './schemas/empty-object';

// Combinators
export { oneOf } from './schemas/one-of';
export {
  allOf,
  type AllOfOutput,
  type UnionToIntersection
} from './schemas/all-of';
export { discriminatedUnion } from './schemas/discriminated-union';
export { optional, type OptionalDecoder } from './schemas/optional';
export { nullable } from './schemas/nullable';
export { lazy } from './schemas/lazy';

// Utils
export { constant } from './schemas/constant';
export { unknown } from './schemas/unknown';
export { fail } from './schemas/fail';
export { fallback } from './schemas/fallback';

// Results
export {
  DecodingError,
  customIssue,
  err,
  fold,
  getOrElse,
  mapErr,
  mapOk,
  ok,
  unwrap,
  type Err,
  type Ok,
  type Result,
  type DecodingIssue,
  type DecodingIssueCode
} from './utils/result';
