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

import { customIssue, err, ok, type DecodingIssue } from '../utils/result';
import type { DecodeFn } from './runtime';
import {
  appendIssues,
  primitiveError,
  prependPath,
  renderValue
} from '../utils/errors';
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
function getOwn(source: Record<string, unknown>, key: string): unknown {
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
  for (const key in specs) {
    if (Object.prototype.hasOwnProperty.call(specs, key)) {
      const spec = specs[key];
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

/** @internal */
export function enumerationFn<E extends string | number>(
  enumObj: EnumObjectOf<E>
): DecodeFn<E> {
  const values = enumValues(enumObj);
  const expected = Array.from(values, renderValue).join(', ');
  return (json: unknown) =>
    values.has(json)
      ? ok<E>(json as E)
      : err<E>([
          {
            code: 'invalid_enum_value',
            message: `${renderValue(json)} is not a valid enum value`,
            path: [],
            expected,
            received: json
          }
        ]);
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
      const allIssues: DecodingIssue[] = [];
      for (let i = 0; i < json.length; i++) {
        const result = decode(json[i]);
        if (result.ok) {
          arr.push(result.value);
        } else {
          appendIssues(allIssues, prependPath(result.issues, i));
        }
      }
      if (allIssues.length > 0) {
        return err<Array<T>>(allIssues);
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
      const allIssues: DecodingIssue[] = [];
      for (let i = 0; i < json.length; i++) {
        const result = decoders[i](json[i]);
        if (result.ok) {
          arr.push(result.value);
        } else {
          appendIssues(allIssues, prependPath(result.issues, i));
        }
      }
      if (allIssues.length > 0) {
        return err(allIssues);
      }
      return ok(arr);
    } else {
      return err(primitiveError(json, 'tuple'));
    }
  };
}

/**
 * Decodes each field of `json` into a new object. Appends the issues of the fields that fail to `allIssues`.
 *
 * A key that is absent from `json` stays absent when its decoder returns `undefined`,
 * because an optional field has the type `key?: T`.
 */
function decodeFields(
  json: Record<string, unknown>,
  fields: ReadonlyArray<ObjectField>,
  allIssues: DecodingIssue[]
): Record<string, unknown> {
  const decoded: Record<string, unknown> = {};
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i];
    const result = field.decode(getOwn(json, field.sourceKey));
    if (!result.ok) {
      appendIssues(allIssues, prependPath(result.issues, field.key));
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
      const allIssues: DecodingIssue[] = [];
      const result = decodeFields(json, fields, allIssues);
      if (allIssues.length > 0) {
        return err<T>(allIssues);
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
      const allIssues: DecodingIssue[] = [];
      for (const key of Object.keys(json)) {
        if (!allowedKeys.has(key)) {
          // No `received`: reading the value could run a getter that no decoder asked for.
          allIssues.push({
            code: 'unknown_key',
            message: `Unknown key ${renderValue(key)} found in strict object`,
            path: [key]
          });
        }
      }
      const result = decodeFields(json, fields, allIssues);
      if (allIssues.length > 0) {
        return err<T>(allIssues);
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
      const allIssues: DecodingIssue[] = [];
      for (const key of Object.keys(json)) {
        const result = decode(json[key]);
        if (result.ok) {
          setOwn(obj, key, result.value);
        } else {
          appendIssues(allIssues, prependPath(result.issues, key));
        }
      }
      if (allIssues.length > 0) {
        return err<{ [K: string]: V }>(allIssues);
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
  defaultValue: T
): DecodeFn<T> {
  return (json: unknown) => {
    const result = decode(json);
    return result.ok ? result : ok<T>(defaultValue);
  };
}

/** @internal */
export function lazyFn<T>(mkDecode: () => DecodeFn<T>): DecodeFn<T> {
  return (json: unknown) => mkDecode()(json);
}

/** @internal */
export function oneOfFn<T>(decoders: ReadonlyArray<DecodeFn<T>>): DecodeFn<T> {
  return (json: unknown) => {
    const branches: ReadonlyArray<DecodingIssue>[] = [];
    for (let i = 0; i < decoders.length; i++) {
      const result = decoders[i](json);
      if (result.ok) {
        return result;
      }
      branches.push(result.issues);
    }
    // No alternative matched: report a summary followed by every alternative's failure.
    // Issues sharing a path are collapsed into a single "X or Y" message so competing alternatives don't read as conjunctive requirements
    return err<T>([
      {
        code: 'no_match',
        message: `no alternative matched (tried ${decoders.length})`,
        path: [],
        received: json
      },
      ...collapseAlternatives(branches)
    ]);
  };
}

/**
 * Collapses issues from competing branches into one issue per path, joining the distinct messages at that path with " or "
 */
function collapseAlternatives(
  branches: ReadonlyArray<ReadonlyArray<DecodingIssue>>
): DecodingIssue[] {
  const byPath = new Map<string, DecodingIssue[]>();
  for (const branch of branches) {
    for (const issue of branch) {
      const key = JSON.stringify(issue.path);
      const samePath = byPath.get(key);
      if (!samePath) {
        byPath.set(key, [issue]);
      } else if (!samePath.some(({ message }) => message === issue.message)) {
        samePath.push(issue);
      }
    }
  }
  return Array.from(byPath.values(), joinAlternatives);
}

/**
 * Joins issues that share a path. Different codes become `no_match`.
 * `expected` is present only if every issue has one, and `received` only if every issue has the same one.
 */
function joinAlternatives(issues: DecodingIssue[]): DecodingIssue {
  const [first] = issues;
  if (issues.length === 1) {
    return first;
  }
  const expected = new Set(issues.map(issue => issue.expected));
  const hasSameReceived = issues.every(
    issue => 'received' in issue && Object.is(issue.received, first.received)
  );
  return {
    code: issues.every(issue => issue.code === first.code)
      ? first.code
      : 'no_match',
    message: issues.map(issue => issue.message).join(' or '),
    path: first.path,
    ...(!expected.has(undefined) && { expected: [...expected].join(' or ') }),
    ...(hasSameReceived && { received: first.received })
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
    const allIssues: DecodingIssue[] = [];
    for (let i = 0; i < decoders.length; i++) {
      const result = decoders[i](memberInput);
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
        appendIssues(allIssues, result.issues);
      }
    }
    if (allIssues.length > 0) {
      return err(allIssues);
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
  const expected = Object.keys(mapping)
    .map(key => JSON.stringify(key))
    .join(', ');
  return (json: unknown) => {
    if (!isObject(json)) {
      return err(objectError(json, 'object'));
    }
    const tag: any = getOwn(json, discriminant);
    // An object tag would be converted to a string. That can throw, and it makes `['circle']` match `circle`.
    const isObjectTag = Object(tag) === tag;
    if (isObjectTag || !Object.prototype.hasOwnProperty.call(mapping, tag)) {
      return err([
        {
          code: 'invalid_tag',
          message: `"${discriminant}" must be one of ${expected}, but got ${renderValue(tag)}`,
          path: [discriminant],
          expected,
          received: tag
        }
      ]);
    }
    return mapping[tag](json);
  };
}
