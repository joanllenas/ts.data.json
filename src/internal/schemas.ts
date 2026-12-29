/**
 * The decoding logic for every schema, expressed as plain {@link DecodeFn} factories with no dependency on the `Decoder` class.
 *
 * Both entry points build on these:
 * - the main entry (`src/schemas/*`) adapts its `Decoder` arguments with `Decoder.toDecodeFn` and wraps the result in a new `Decoder`,
 * - the `./mini` entry (`src/mini.ts`) exposes them directly.
 *
 * Every factory takes and returns plain functions.
 * Keeping the class out of this module is what lets a consumer of `./mini` tree-shake away everything they do not use, down to a small fixed core.
 *
 * @module
 * @internal
 */

import {
  customIssue,
  err,
  ok,
  type DecodingIssue,
  type DecodingIssueCode,
  type Err
} from '../utils/result';
import { formatIssuesUpTo, type DecodeFn } from './runtime';
import { nestedErr, ownFailure, type NestedFailure } from './nested-failures';
import { cutText, primitiveError, renderValue } from '../utils/errors';
import type { EmptyObject, EnumObjectOf } from './types';

// ---------------------------------------------------------------------------
// Guards for object input
// ---------------------------------------------------------------------------

/**
 * True for the input that object decoders accept. False for an array and for a built-in type such as `Date` or `Map` (#62).
 *
 * Does not require a plain object, because `process.env` and class instances are valid input.
 * A null prototype is checked first, because a module namespace has its own tag.
 */
function isObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    (Object.getPrototypeOf(value) === null ||
      Object.prototype.toString.call(value) === '[object Object]')
  );
}

/** The issue for input that {@link isObject} rejects. */
function objectError(received: unknown, expected: string): DecodingIssue[] {
  const issues = primitiveError(received, expected);
  const isBuiltIn =
    typeof received === 'object' &&
    received !== null &&
    !Array.isArray(received) &&
    !isObject(received);
  if (!isBuiltIn) {
    return issues;
  }
  // JSON renders a `Map` as `{}`, so the message shows the tag instead, such as `[object Map]`.
  const tag = Object.prototype.toString.call(received);
  return [{ ...issues[0], message: `${tag} is not a valid ${expected}` }];
}

/** Reads an own key. An inherited key, such as `toString`, is not part of the data. */
function getOwn<V>(source: Record<string, V>, key: string): V | undefined {
  return Object.hasOwn(source, key) ? source[key] : undefined;
}

/** Adds an own key. A plain assignment to `__proto__` replaces the prototype of the object instead. */
function setOwn(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  if (key === '__proto__') {
    Object.defineProperty(target, key, {
      value,
      configurable: true,
      enumerable: true,
      writable: true
    });
  } else {
    target[key] = value;
  }
}

// ---------------------------------------------------------------------------
// Object field specs
// ---------------------------------------------------------------------------

/**
 * A single field spec for object-like decoders: either a decoder for the same-named JSON key,
 * or a `{ fromKey, decoder }` pair reading a different key.
 * @internal
 */
export type FieldSpec<D> = D | { fromKey: string; decoder: D };

/**
 * One object field, resolved to the JSON key to read and the function to read it with.
 * @internal
 */
export type ObjectField = {
  key: string;
  sourceKey: string;
  decode: DecodeFn<unknown>;
};

/**
 * True for a `{ fromKey, decoder }` pair. `fromKey` is the discriminant of the {@link FieldSpec} union,
 * and neither decoder representation carries it: a `./mini` decoder is a function, and a `Decoder` instance has no such property
 */
function isFromKeyPair<D>(
  spec: FieldSpec<D>
): spec is { fromKey: string; decoder: D } {
  return typeof spec === 'object' && spec !== null && 'fromKey' in spec;
}

/**
 * Resolves a record of field specs into a flat list, once, at decoder construction time.
 * `toFn` adapts one decoder of the caller's representation into a {@link DecodeFn}.
 *
 * @internal
 */
export function normalizeFields<D>(
  specs: Record<string, FieldSpec<D>>,
  toFn: (decoder: D) => DecodeFn<unknown>
): ObjectField[] {
  const fields: ObjectField[] = [];
  for (const [key, spec] of Object.entries(specs)) {
    if (isFromKeyPair(spec)) {
      fields.push({
        key,
        sourceKey: spec.fromKey,
        decode: toFn(spec.decoder)
      });
    } else {
      fields.push({ key, sourceKey: key, decode: toFn(spec) });
    }
  }
  return fields;
}

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

/** @internal */
export function stringFn(): DecodeFn<string> {
  return (json: unknown) =>
    typeof json === 'string' ? ok(json) : err(primitiveError(json, 'string'));
}

/** @internal */
export function numberFn(): DecodeFn<number> {
  return (json: unknown) =>
    Number.isFinite(json)
      ? ok(json as number)
      : err(primitiveError(json, 'number'));
}

/** @internal */
export function booleanFn(): DecodeFn<boolean> {
  return (json: unknown) =>
    typeof json === 'boolean' ? ok(json) : err(primitiveError(json, 'boolean'));
}

/** @internal */
export function nullFn(): DecodeFn<null> {
  return (json: unknown) =>
    json === null
      ? ok(null)
      : err([
          {
            code: 'invalid_type',
            message: `${renderValue(json)} is not null`,
            path: [],
            expected: 'null',
            received: json
          }
        ]);
}

/** @internal */
export function undefinedFn(): DecodeFn<undefined> {
  return (json: unknown) =>
    json === undefined
      ? ok(undefined)
      : err([
          {
            code: 'invalid_type',
            message: `${renderValue(json)} is not undefined`,
            path: [],
            expected: 'undefined',
            received: json
          }
        ]);
}

/** @internal */
export function constantFn<T>(value: T): DecodeFn<T> {
  return () => ok(value);
}

/** @internal */
export function unknownFn(): DecodeFn<unknown> {
  return (json: unknown) => ok(json);
}

/** @internal */
export function failFn(
  error: string | ReadonlyArray<DecodingIssue>
): DecodeFn<never> {
  const issues = typeof error === 'string' ? [customIssue(error)] : error;
  return () => err(issues);
}

/** @internal */
export function literalFn<const T>(value: T): DecodeFn<T> {
  const expected = renderValue(value);
  return (json: unknown) =>
    json === value
      ? ok<T>(value)
      : err<T>([
          {
            code: 'invalid_literal',
            message: `${renderValue(json)} is not exactly ${expected}`,
            path: [],
            expected,
            received: json
          }
        ]);
}

/**
 * The distinct values of an enum object, without the member names.
 * TypeScript adds a key for each numeric value: `enum E { A = 1 }` is `{ A: 1, 1: 'A' }` at runtime.
 */
function enumValues(enumObj: Readonly<Record<string, unknown>>): Set<unknown> {
  const values = new Set<unknown>();
  for (const [key, value] of Object.entries(enumObj)) {
    const member = typeof value === 'string' ? enumObj[value] : undefined;
    const isNameOfNumber = typeof member === 'number' && String(member) === key;
    if (!isNameOfNumber) {
      values.add(value);
    }
  }
  return values;
}

/** The maximum length of a list inside a message: the accepted values, or the failures of a `oneOf`. */
const MAX_LIST_LENGTH = 1000;

/** The `expected` text of a decoder that accepts a list of values, such as `one of "a", "b"`. */
function oneOfValues(values: Iterable<unknown>): string {
  const list = Array.from(values, renderValue).join(', ');
  return `one of ${cutText(list, MAX_LIST_LENGTH)}`;
}

/** Accepts any of `values`. `code` tells `enumeration` and `literals` apart. */
function memberFn<T>(
  values: ReadonlySet<unknown>,
  code: DecodingIssueCode
): DecodeFn<T> {
  const expected = oneOfValues(values);
  return (json: unknown) =>
    values.has(json)
      ? ok<T>(json as T)
      : err<T>([
          {
            code,
            message: `must be ${expected}, but got ${renderValue(json)}`,
            path: [],
            expected,
            received: json
          }
        ]);
}

/** @internal */
export function enumerationFn<E extends string | number>(
  enumObj: EnumObjectOf<E>
): DecodeFn<E> {
  return memberFn(enumValues(enumObj), 'invalid_enum_value');
}

/** @internal */
export function literalsFn<T>(values: ReadonlyArray<T>): DecodeFn<T> {
  return memberFn(new Set(values), 'invalid_literal');
}

/** @internal */
export function emptyObjectFn(): DecodeFn<EmptyObject> {
  return (json: unknown) =>
    isObject(json) && Object.keys(json).length === 0
      ? ok(json as EmptyObject)
      : err(objectError(json, 'empty object'));
}

// ---------------------------------------------------------------------------
// Data structures
// ---------------------------------------------------------------------------

/** @internal */
export function arrayFn<T>(decode: DecodeFn<T>): DecodeFn<Array<T>> {
  return (json: unknown) => {
    if (Array.isArray(json)) {
      const arr: Array<T> = [];
      const failures: NestedFailure[] = [];
      for (let i = 0; i < json.length; i++) {
        const result = decode(json[i]);
        if (result.ok) {
          arr.push(result.value);
        } else {
          failures.push({ segment: i, failure: result });
        }
      }
      if (failures.length > 0) {
        return nestedErr(failures);
      }
      return ok<Array<T>>(arr);
    } else {
      return err<Array<T>>(primitiveError(json, 'array'));
    }
  };
}

/** @internal */
export function tupleFn(decoders: ReadonlyArray<DecodeFn<any>>): DecodeFn<any> {
  const expected = `${decoders.length} items`;
  return (json: unknown) => {
    if (Array.isArray(json)) {
      if (json.length !== decoders.length) {
        return err([
          {
            code: 'invalid_length',
            message: `tuple received ${json.length} items but expected ${decoders.length}`,
            path: [],
            expected,
            received: json
          }
        ]);
      }
      const arr: any[] = [];
      const failures: NestedFailure[] = [];
      decoders.forEach((decode, index) => {
        const result = decode(json[index]);
        if (result.ok) {
          arr.push(result.value);
        } else {
          failures.push({ segment: index, failure: result });
        }
      });
      if (failures.length > 0) {
        return nestedErr(failures);
      }
      return ok(arr);
    } else {
      return err(primitiveError(json, 'tuple'));
    }
  };
}

/** The issue for a required key that the input does not contain. */
function missingKeyIssue(
  { key, sourceKey }: Pick<ObjectField, 'key' | 'sourceKey'>,
  expected: string | undefined
): DecodingIssue {
  // The path has the name of the property, so the message names the JSON key when `fromKey` makes them different.
  const jsonKey = key === sourceKey ? '' : ` ${renderValue(sourceKey)}`;
  const expectation = expected === undefined ? '' : `, expected ${expected}`;
  const issue: DecodingIssue = {
    code: 'missing_key',
    message: `missing key${jsonKey}${expectation}`,
    path: [key]
  };
  return expected === undefined ? issue : { ...issue, expected };
}

/** The failure of one field. An absent key is reported as a missing key, not as a wrong value. */
function fieldFailure(
  json: Record<string, unknown>,
  field: ObjectField,
  failure: Err
): NestedFailure {
  const isMissingKey =
    !Object.hasOwn(json, field.sourceKey) &&
    // A `custom` issue keeps the message that the user wrote.
    failure.issues.every(
      ({ code, path }) => code !== 'custom' && path.length === 0
    );
  return isMissingKey
    ? ownFailure(missingKeyIssue(field, failure.issues[0]?.expected))
    : { segment: field.key, failure };
}

/**
 * Decodes each field of `json` into a new object. Adds the fields that fail to `failures`.
 *
 * A key that is absent from `json` stays absent when its decoder returns `undefined`,
 * because an optional field has the type `key?: T`.
 */
function decodeFields(
  json: Record<string, unknown>,
  fields: ReadonlyArray<ObjectField>,
  failures: NestedFailure[]
): Record<string, unknown> {
  const decoded: Record<string, unknown> = {};
  for (const field of fields) {
    const result = field.decode(getOwn(json, field.sourceKey));
    if (!result.ok) {
      failures.push(fieldFailure(json, field, result));
    } else if (
      result.value !== undefined ||
      Object.hasOwn(json, field.sourceKey) ||
      // Without an own key, reading `constructor` returns the member of `Object.prototype`.
      field.key in decoded
    ) {
      setOwn(decoded, field.key, result.value);
    }
  }
  return decoded;
}

/** @internal */
export function objectFn<T>(fields: ReadonlyArray<ObjectField>): DecodeFn<T> {
  return (json: unknown) => {
    if (isObject(json)) {
      const failures: NestedFailure[] = [];
      const result = decodeFields(json, fields, failures);
      if (failures.length > 0) {
        return nestedErr(failures);
      }
      return ok(result as T);
    } else {
      return err<T>(objectError(json, 'object'));
    }
  };
}

/** @internal */
export function objectStrictFn<T>(
  fields: ReadonlyArray<ObjectField>
): DecodeFn<T> {
  // The allowed JSON key for a field is its `fromKey` when it has one, and the TypeScript property name otherwise.
  // Both are already resolved in `sourceKey`, so the set is built once here rather than on every decode
  const allowedKeys = new Set<string>(fields.map(field => field.sourceKey));
  return (json: unknown) => {
    if (isObject(json)) {
      const failures: NestedFailure[] = [];
      for (const key of Object.keys(json)) {
        if (!allowedKeys.has(key)) {
          // No `received`: reading the value could run a getter that no decoder asked for.
          failures.push(
            ownFailure({
              code: 'unknown_key',
              message: `Unknown key ${renderValue(key)} found in strict object`,
              path: [key]
            })
          );
        }
      }
      const result = decodeFields(json, fields, failures);
      if (failures.length > 0) {
        return nestedErr(failures);
      }
      return ok(result as T);
    } else {
      return err<T>(objectError(json, 'object'));
    }
  };
}

/** @internal */
export function recordFn<V>(decode: DecodeFn<V>): DecodeFn<{ [K: string]: V }> {
  return (json: unknown) => {
    if (isObject(json)) {
      const obj: { [K: string]: V } = {};
      const failures: NestedFailure[] = [];
      for (const key of Object.keys(json)) {
        const result = decode(json[key]);
        if (result.ok) {
          setOwn(obj, key, result.value);
        } else {
          failures.push({ segment: key, failure: result });
        }
      }
      if (failures.length > 0) {
        return nestedErr(failures);
      }
      return ok<{ [K: string]: V }>(obj);
    } else {
      return err<{ [K: string]: V }>(objectError(json, 'object'));
    }
  };
}

// ---------------------------------------------------------------------------
// Combinators
// ---------------------------------------------------------------------------

/** @internal */
export function optionalFn<T>(decode: DecodeFn<T>): DecodeFn<T | undefined> {
  return (json: unknown) =>
    json === undefined ? ok<undefined>(undefined) : decode(json);
}

/** @internal */
export function nullableFn<T>(decode: DecodeFn<T>): DecodeFn<T | null> {
  return (json: unknown) => (json === null ? ok<T | null>(null) : decode(json));
}

/** @internal */
export function fallbackFn<T>(
  decode: DecodeFn<T>,
  defaultValue: T | ((issues: ReadonlyArray<DecodingIssue>) => T)
): DecodeFn<T> {
  return (json: unknown) => {
    const result = decode(json);
    if (result.ok) {
      return result;
    }
    // TypeScript does not narrow `T`, because `T` can be a function type too.
    return ok<T>(
      typeof defaultValue === 'function'
        ? (defaultValue as (issues: ReadonlyArray<DecodingIssue>) => T)(
            result.issues
          )
        : defaultValue
    );
  };
}

/** @internal */
export function lazyFn<T>(mkDecode: () => DecodeFn<T>): DecodeFn<T> {
  return (json: unknown) => mkDecode()(json);
}

/** @internal */
export function oneOfFn<T>(decoders: ReadonlyArray<DecodeFn<T>>): DecodeFn<T> {
  return (json: unknown) => {
    const failures: Err[] = [];
    for (const decode of decoders) {
      const result = decode(json);
      if (result.ok) {
        return result;
      }
      failures.push(result);
    }
    const alternatives = collapseAlternatives(
      failures.map(({ issues }) => issues.flatMap(alternativesOf))
    );
    return err<T>([{ ...noMatchIssue(alternatives), received: json }]);
  };
}

/**
 * The only issue of a `oneOf` that fails, because one wrong value is one problem.
 *
 * The message contains the failures too, because `parse()` and Standard Schema show nothing else.
 * It has a limit, because the message of a nested `oneOf` is part of the message of the outer one.
 */
function noMatchIssue(
  alternatives: ReadonlyArray<DecodingIssue>
): DecodingIssue {
  const [first, ...others] = alternatives;
  // With a failure inside the value, the type of the value itself can be correct.
  const expected =
    first?.path.length === 0 && others.length === 0
      ? first.expected
      : undefined;
  const failures =
    alternatives.length === 0
      ? ''
      : ` (${formatIssuesUpTo(alternatives, MAX_LIST_LENGTH)})`;
  return {
    code: 'no_match',
    message: `no alternative matched${failures}`,
    path: [],
    ...(expected !== undefined && { expected }),
    alternatives
  };
}

/**
 * The alternatives of a nested `oneOf` that failed at the root, or the issue itself.
 * Both `oneOf` decoders received the same value, so their alternatives belong to one list.
 */
function alternativesOf(issue: DecodingIssue): ReadonlyArray<DecodingIssue> {
  return issue.alternatives && issue.path.length === 0
    ? issue.alternatives
    : [issue];
}

type NonEmptyIssues = [DecodingIssue, ...DecodingIssue[]];

/** One location in a tree of paths: the issues at this location, and the locations inside it. */
type PathNode = {
  issues?: NonEmptyIssues;
  children?: Map<string | number, PathNode>;
};

/** Finds the node of `path`, and adds the nodes that do not exist. */
function nodeAt(
  root: PathNode,
  path: ReadonlyArray<string | number>
): PathNode {
  let node = root;
  for (const segment of path) {
    node.children ??= new Map();
    let child = node.children.get(segment);
    if (!child) {
      child = {};
      node.children.set(segment, child);
    }
    node = child;
  }
  return node;
}

/**
 * Collapses issues from competing branches into one issue per path, joining the distinct messages at that path with " or "
 */
function collapseAlternatives(
  branches: ReadonlyArray<ReadonlyArray<DecodingIssue>>
): DecodingIssue[] {
  const groups: NonEmptyIssues[] = [];
  // Not a map with the path as text: with long keys, a map compares the complete text of each path with many others.
  const root: PathNode = {};
  for (const branch of branches) {
    for (const issue of branch) {
      const node = nodeAt(root, issue.path);
      if (!node.issues) {
        node.issues = [issue];
        groups.push(node.issues);
      } else if (
        !node.issues.some(({ message }) => message === issue.message)
      ) {
        node.issues.push(issue);
      }
    }
  }
  return groups.map(joinAlternatives);
}

/**
 * Joins issues that share a path. Different codes become `no_match`.
 * `expected` is present only if every issue has one, and `received` only if every issue has the same one.
 */
function joinAlternatives(issues: NonEmptyIssues): DecodingIssue {
  const [first] = issues;
  if (issues.length === 1) {
    return first;
  }
  const expected = new Set(issues.map(issue => issue.expected));
  const hasSameReceived = issues.every(
    issue => 'received' in issue && Object.is(issue.received, first.received)
  );
  const received = hasSameReceived ? { received: first.received } : {};
  if (issues.some(({ alternatives }) => alternatives)) {
    // A nested `oneOf` failed at this path, so the other failures here are more alternatives for the same value.
    const branches = issues.map(issue =>
      alternativesOf({ ...issue, path: [] })
    );
    return {
      ...noMatchIssue(collapseAlternatives(branches)),
      path: first.path,
      ...received
    };
  }
  return {
    code: issues.every(issue => issue.code === first.code)
      ? first.code
      : 'no_match',
    message: issues.map(issue => issue.message).join(' or '),
    path: first.path,
    ...(!expected.has(undefined) && { expected: [...expected].join(' or ') }),
    ...received
  };
}

/** @internal */
export function allOfFn(decoders: ReadonlyArray<DecodeFn<any>>): DecodeFn<any> {
  return (json: unknown) => {
    const isObj = isObject(json);
    // Each member receives the input with the earlier results applied, so it can still read keys that no earlier member declared.
    let memberInput = json;
    // The output is built from member results only, never from the input, so it cannot contain undeclared keys.
    let merged: unknown = undefined;
    const failures: NestedFailure[] = [];
    for (const decode of decoders) {
      const result = decode(memberInput);
      if (result.ok) {
        merged = mergeResults(merged, result.value);
        if (isObj) {
          // `deepMerge` would copy the indexes of an array or a string as keys.
          if (isPlainObject(result.value)) {
            memberInput = deepMerge({
              target: memberInput as Record<string, unknown>,
              source: result.value
            });
          }
        } else if (!Array.isArray(json)) {
          memberInput = result.value;
        }
      } else {
        failures.push({ segment: undefined, failure: result });
      }
    }
    if (failures.length > 0) {
      return nestedErr(failures);
    }
    return ok(merged);
  };
}

/**
 * Combines the results of two `allOf` members. Two plain objects are deeply merged.
 * In every other case the later result replaces the earlier one, which is also what {@link deepMerge} does for nested keys.
 */
function mergeResults(earlier: unknown, later: unknown): unknown {
  if (isPlainObject(earlier) && isPlainObject(later)) {
    return deepMerge({ target: earlier, source: later });
  }
  return later;
}

/**
 * Deeply merges two plain objects into one. Arrays are not merged.
 */
function deepMerge<
  T extends Record<string, any>,
  U extends Record<string, any>
>({ target, source }: { target: T; source: U }): T & U {
  const result: Record<string, any> = { ...target };

  for (const key in source) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      const sourceValue = source[key];
      const targetValue = getOwn(target, key);

      setOwn(
        result,
        key,
        isPlainObject(sourceValue) && isPlainObject(targetValue)
          ? deepMerge({ target: targetValue, source: sourceValue })
          : sourceValue
      );
    }
  }

  return result as T & U;
}

// Used to merge results, where a class instance must stay as it is. For input, use `isObject`.
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

/** @internal */
export function discriminatedUnionFn(
  discriminant: string,
  mapping: Record<string, DecodeFn<any>>
): DecodeFn<any> {
  const expected = oneOfValues(Object.keys(mapping));
  return (json: unknown) => {
    if (!isObject(json)) {
      return err(objectError(json, 'object'));
    }
    if (!Object.hasOwn(json, discriminant)) {
      const field = { key: discriminant, sourceKey: discriminant };
      return err([missingKeyIssue(field, expected)]);
    }
    const tag: any = json[discriminant];
    // An object tag would be converted to a string. That can throw, and it makes `['circle']` match `circle`.
    const isObjectTag = Object(tag) === tag;
    const decode = isObjectTag ? undefined : getOwn(mapping, tag);
    if (!decode) {
      return err([
        {
          code: 'invalid_tag',
          message: `"${discriminant}" must be ${expected}, but got ${renderValue(tag)}`,
          path: [discriminant],
          expected,
          received: tag
        }
      ]);
    }
    return decode(json);
  };
}
