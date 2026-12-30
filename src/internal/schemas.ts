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

import { ok, err, type DecodingIssue } from '../utils/result';
import type { DecodeFn } from './runtime';
import {
  addFailure,
  IssueGroup,
  NestedErr,
  toNestedFn,
  toPublicFn,
  type Failure,
  type IssueItem,
  type NestedDecodeFn
} from './failures';
import { rejectValue, renderValue } from '../utils/errors';
import type { EmptyObject } from './types';

export type { EmptyObject } from './types';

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
  decode: NestedDecodeFn<unknown>;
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
          decode: toNestedFn(toFn(spec.decoder))
        });
      } else {
        fields.push({ key, sourceKey: key, decode: toNestedFn(toFn(spec)) });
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
  return (json: any) =>
    typeof json === 'string' ? ok(json) : rejectValue(json, 'a valid string');
}

/** @internal */
export function numberFn(): DecodeFn<number> {
  return (json: any) =>
    typeof json === 'number' ? ok(json) : rejectValue(json, 'a valid number');
}

/** @internal */
export function booleanFn(): DecodeFn<boolean> {
  return (json: any) =>
    typeof json === 'boolean' ? ok(json) : rejectValue(json, 'a valid boolean');
}

/** @internal */
export function nullFn(): DecodeFn<null> {
  return (json: any) => (json === null ? ok(null) : rejectValue(json, 'null'));
}

/** @internal */
export function undefinedFn(): DecodeFn<undefined> {
  return (json: any) =>
    json === undefined ? ok(undefined) : rejectValue(json, 'undefined');
}

/** @internal */
export function constantFn<T>(value: T): DecodeFn<T> {
  return () => ok(value);
}

/** @internal */
export function succeedFn(): DecodeFn<any> {
  return (json: any) => ok(json);
}

/** @internal */
export function failFn<T>(error: string): DecodeFn<T> {
  return () => err<T>([{ message: error, path: [] }]);
}

/** @internal */
export function literalFn<const T>(value: T): DecodeFn<T> {
  return (json: any) =>
    json === value
      ? ok<T>(value)
      : rejectValue(json, `exactly ${renderValue(value)}`);
}

/** @internal */
export function enumerationFn<E>(enumObj: object): DecodeFn<E> {
  return (json: any) => {
    const enumValue = Object.values(enumObj).find((x: any) => x === json);
    if (enumValue !== undefined) {
      return ok<E>(enumValue);
    }
    return rejectValue(json, 'a valid enum value');
  };
}

/** @internal */
export function emptyObjectFn(): DecodeFn<EmptyObject> {
  return (json: any) =>
    isNonArrayObject(json) && Object.keys(json).length === 0
      ? ok<EmptyObject>(json)
      : rejectValue(json, 'a valid empty object');
}

// ---------------------------------------------------------------------------
// Data structures
// ---------------------------------------------------------------------------

/** @internal */
export function arrayFn<T>(decode: DecodeFn<T>): DecodeFn<Array<T>> {
  const nestedFn = toNestedFn(decode);
  return toPublicFn((json: any) => {
    if (json instanceof Array) {
      const arr: Array<T> = [];
      let failure: NestedErr | undefined;
      for (let i = 0; i < json.length; i++) {
        const result = nestedFn(json[i]);
        if (result.isOk()) {
          arr.push(result.value);
        } else {
          failure = addFailure(failure, result, i);
        }
      }
      return failure ?? ok<Array<T>>(arr);
    } else {
      return rejectValue(json, 'a valid array');
    }
  });
}

/** @internal */
export function tupleFn(decoders: ReadonlyArray<DecodeFn<any>>): DecodeFn<any> {
  return toPublicFn((json: any) => {
    if (json instanceof Array) {
      if (json.length !== decoders.length) {
        return err([
          {
            message: `tuple received ${json.length} items but expected ${decoders.length}`,
            path: []
          }
        ]);
      }
      const arr: any[] = [];
      let failure: NestedErr | undefined;
      for (let i = 0; i < json.length; i++) {
        const result = toNestedFn(decoders[i])(json[i]);
        if (result.isOk()) {
          arr.push(result.value);
        } else {
          failure = addFailure(failure, result, i);
        }
      }
      return failure ?? ok(arr);
    } else {
      return rejectValue(json, 'a valid tuple');
    }
  });
}

/** @internal */
export function objectFn<T>(fields: ReadonlyArray<ObjectField>): DecodeFn<T> {
  return toPublicFn<T>((json: any) => {
    if (isNonArrayObject(json)) {
      const result: any = {};
      let failure: NestedErr | undefined;
      for (let i = 0; i < fields.length; i++) {
        const field = fields[i];
        const r = field.decode(json[field.sourceKey]);
        if (r.isOk()) {
          setOwn(result, field.key, r.value);
        } else {
          failure = addFailure(failure, r, field.key);
        }
      }
      return failure ?? ok<T>(result);
    } else {
      return rejectValue(json, 'a valid object');
    }
  });
}

/** @internal */
export function objectStrictFn<T>(
  fields: ReadonlyArray<ObjectField>
): DecodeFn<T> {
  // The allowed JSON key for a field is its `fromKey` when it has one, and the TypeScript property name otherwise.
  // Both are already resolved in `sourceKey`, so the set is built once here rather than on every decode
  const allowedKeys = new Set<string>(fields.map(field => field.sourceKey));
  return toPublicFn<T>((json: any) => {
    if (isNonArrayObject(json)) {
      let failure: NestedErr | undefined;
      for (const key in json) {
        if (!allowedKeys.has(key)) {
          failure ??= new NestedErr();
          failure.items.push({
            message: `Unknown key "${key}" found in strict object`,
            path: []
          });
        }
      }
      const result: any = {};
      for (let i = 0; i < fields.length; i++) {
        const field = fields[i];
        const r = field.decode(json[field.sourceKey]);
        if (r.isOk()) {
          setOwn(result, field.key, r.value);
        } else {
          failure = addFailure(failure, r, field.key);
        }
      }
      return failure ?? ok<T>(result);
    } else {
      return rejectValue(json, 'a valid object');
    }
  });
}

/** @internal */
export function recordFn<V>(decode: DecodeFn<V>): DecodeFn<{ [K: string]: V }> {
  const nestedFn = toNestedFn(decode);
  return toPublicFn((json: any) => {
    if (isNonArrayObject(json)) {
      const obj: { [K: string]: V } = {};
      let failure: NestedErr | undefined;
      for (const key in json) {
        if (Object.prototype.hasOwnProperty.call(json, key)) {
          const result = nestedFn(json[key]);
          if (result.isOk()) {
            setOwn(obj, key, result.value);
          } else {
            failure = addFailure(failure, result, key);
          }
        }
      }
      return failure ?? ok<{ [K: string]: V }>(obj);
    } else {
      return rejectValue(json, 'a valid object');
    }
  });
}

// ---------------------------------------------------------------------------
// Combinators
// ---------------------------------------------------------------------------

/** @internal */
export function optionalFn<T>(decode: DecodeFn<T>): DecodeFn<T | undefined> {
  const nestedFn = toNestedFn(decode);
  return toPublicFn((json: any) =>
    json === undefined ? ok<undefined>(undefined) : nestedFn(json)
  );
}

/** @internal */
export function nullableFn<T>(decode: DecodeFn<T>): DecodeFn<T | null> {
  const nestedFn = toNestedFn(decode);
  return toPublicFn((json: any) =>
    json === null ? ok<T | null>(null) : nestedFn(json)
  );
}

/** @internal */
export function fallbackFn<T>(
  defaultValue: T,
  decode: DecodeFn<T>
): DecodeFn<T> {
  const nestedFn = toNestedFn(decode);
  return (json: any) => {
    const result = nestedFn(json);
    return result.isOk() ? result : ok<T>(defaultValue);
  };
}

/** @internal */
export function lazyFn<T>(mkDecode: () => DecodeFn<T>): DecodeFn<T> {
  // Not inside the decoder: a smaller function uses less of the call stack at each level of a recursive decoder.
  const getNestedFn = () => toNestedFn(mkDecode());
  return toPublicFn((json: any) => getNestedFn()(json));
}

/** @internal */
export function oneOfFn<T>(decoders: ReadonlyArray<DecodeFn<T>>): DecodeFn<T> {
  return toPublicFn((json: any) => {
    const failures: Failure[] = [];
    // Without a counter, for the same reason as in `rejectAlternatives`.
    while (failures.length < decoders.length) {
      const result = toNestedFn(decoders[failures.length])(json);
      if (result.isOk()) {
        return result;
      }
      failures.push(result);
    }
    return rejectAlternatives(failures);
  });
}

/** Not a part of `oneOfFn`: a smaller function uses less of the call stack at each level of a recursive decoder. */
function rejectAlternatives(failures: ReadonlyArray<Failure>): NestedErr {
  const rejection = new NestedErr();
  for (const failure of failures) {
    addFailure(rejection, failure);
  }
  // No alternative matched: report a summary followed by every alternative's failure.
  // Issues sharing a path are collapsed into a single "X or Y" message so competing alternatives don't read as conjunctive requirements
  const summary = {
    message: `no alternative matched (tried ${failures.length})`,
    path: []
  };
  rejection.items = [summary, ...collapseAlternatives(rejection.items)];
  return rejection;
}

/**
 * Collapses issues from competing branches into one issue per path, joining the distinct messages at that path with " or "
 */
function collapseAlternatives(
  items: ReadonlyArray<IssueItem>
): ReadonlyArray<IssueItem> {
  // The items of all alternatives form one group, and its key is not used.
  const root = { current: new IssueGroup('', items, false) };
  const openLists: ItemList[] = [];
  addItems(openGroup(root, {}, openLists), openLists);
  // A group is opened after the group that contains it, so the inner groups are complete first.
  for (const { group, results } of openLists.reverse()) {
    const items = results.map(toIssueItem);
    group.current = new IssueGroup(group.current.segment, items, true);
  }
  return root.current.items;
}

/** All messages of one path. They are joined at the end, because equal messages are shown once. */
type CollapsedIssue = { path: DecodingIssue['path']; messages: string[] };

/** An open group gets a new `IssueGroup` at the end. An existing `IssueGroup` never changes. */
type CollapsedGroup = { current: IssueGroup };

type CollapsedItem = CollapsedIssue | CollapsedGroup;

/**
 * One location in a tree of paths.
 * Not a map with the path as text: with a long key, a map compares the complete text of each path with many others.
 */
type PathNode = {
  /** The list that created this location. */
  source?: ItemList;
  issue?: CollapsedIssue;
  children?: Map<string | number, PathNode>;
  /**
   * Collapsed groups whose paths are different from all other paths in the tree. They are opened when a path reaches them.
   * In a recursive `oneOf`, they contain the issues of all levels below, and most of them stay closed.
   */
  closed?: CollapsedGroup[];
};

/** The items of an open group. */
type ItemList = {
  group: CollapsedGroup;
  items: ReadonlyArray<IssueItem>;
  /** The next item to add. */
  index: number;
  /** The location where the paths of the items start. */
  start: PathNode;
  results: CollapsedItem[];
  /** True when the paths of the items are different from all paths in the tree. */
  isNew: boolean;
};

/**
 * Adds each item to the results, or joins it with an earlier issue that has the same path.
 * Uses a list of parents and not recursion, because deep input can overflow the call stack.
 */
function addItems(first: ItemList, openLists: ItemList[]): void {
  const parents: ItemList[] = [];
  let list: ItemList | undefined = first;
  while (list) {
    if (list.index === list.items.length) {
      list = parents.pop();
      continue;
    }
    const item: IssueItem = list.items[list.index++];
    if (item instanceof IssueGroup) {
      const node = childOf(list.start, item.segment, list, openLists);
      const group: CollapsedGroup = { current: item };
      list.results.push(group);
      const isEmpty = !node.issue && !node.children;
      if (item.isCollapsed && (isEmpty || hasOnlyOtherPaths(node, list))) {
        (node.closed ??= []).push(group);
      } else {
        parents.push(list);
        list = openGroup(group, node, openLists);
      }
    } else {
      const { path, message } = item;
      let node = list.start;
      for (const segment of path) {
        node = childOf(node, segment, list, openLists);
      }
      if (node.issue) {
        node.issue.messages.push(message);
      } else {
        node.issue = { path, messages: [message] };
        list.results.push(node.issue);
      }
    }
  }
}

/** Returns the location of `segment` inside `parent`. Opens its closed groups when `list` can have an equal path. */
function childOf(
  parent: PathNode,
  segment: string | number,
  list: ItemList,
  openLists: ItemList[]
): PathNode {
  parent.children ??= new Map();
  let child = parent.children.get(segment);
  if (!child) {
    child = { source: list };
    parent.children.set(segment, child);
  } else if (child.closed && !hasOnlyOtherPaths(child, list)) {
    for (const group of child.closed) {
      // The groups inside this group stay closed, so this is not a deep recursion.
      addItems(openGroup(group, child, openLists, true), openLists);
    }
    child.closed = undefined;
  }
  return child;
}

/** True when the items of `list` have no path that is already in `node`. */
function hasOnlyOtherPaths(node: PathNode, list: ItemList): boolean {
  // The paths inside a collapsed group are different from each other.
  return list.isNew || (node.source === list && list.group.current.isCollapsed);
}

function openGroup(
  group: CollapsedGroup,
  start: PathNode,
  openLists: ItemList[],
  isNew = false
): ItemList {
  const { items } = group.current;
  const list = { group, items, index: 0, start, results: [], isNew };
  openLists.push(list);
  return list;
}

function toIssueItem(item: CollapsedItem): IssueItem {
  return 'messages' in item
    ? { message: distinct(item.messages).join(' or '), path: item.path }
    : item.current;
}

function distinct(messages: ReadonlyArray<string>): ReadonlyArray<string> {
  // A set is slower for a few messages, but `objectStrict` can report thousands of unknown keys at one path.
  return messages.length < 10
    ? messages.filter((message, i) => messages.indexOf(message) === i)
    : Array.from(new Set(messages));
}

/** @internal */
export function allOfFn(decoders: ReadonlyArray<DecodeFn<any>>): DecodeFn<any> {
  return toPublicFn((json: any) => {
    const isObj = isPlainObject(json);
    // Each member receives the input with the earlier results applied, so it can still read keys that no earlier member declared.
    let memberInput = json;
    // The output is built from member results only, never from the input, so it cannot contain undeclared keys.
    let merged: unknown = undefined;
    let failure: NestedErr | undefined;
    for (let i = 0; i < decoders.length; i++) {
      const result = toNestedFn(decoders[i])(memberInput);
      if (result.isOk()) {
        merged = mergeResults(merged, result.value);
        if (isObj) {
          // `deepMerge` would copy the indexes of an array or a string as keys.
          if (isPlainObject(result.value)) {
            memberInput = deepMerge({
              target: memberInput,
              source: result.value
            });
          }
        } else if (!Array.isArray(json)) {
          memberInput = result.value;
        }
      } else {
        failure = addFailure(failure, result);
      }
    }
    return failure ?? ok(merged);
  });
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
      const targetValue = target[key];

      if (isPlainObject(sourceValue) && isPlainObject(targetValue)) {
        result[key] = deepMerge({ target: targetValue, source: sourceValue });
      } else {
        setOwn(result, key, sourceValue);
      }
    }
  }

  return result as T & U;
}

// `typeof` returns 'object' for an array, but a JSON array is not a JSON object (#62).
function isNonArrayObject(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

/**
 * Finds the decoder for a tag. A tag that is not a string is converted to one, so `['circle']` matches `circle`.
 * Returns undefined when the conversion throws, for example for `{ toString: null }`.
 */
function findVariant(
  mapping: Record<string, DecodeFn<any>>,
  tag: any
): DecodeFn<any> | undefined {
  try {
    return Object.prototype.hasOwnProperty.call(mapping, tag)
      ? mapping[tag]
      : undefined;
  } catch {
    return undefined;
  }
}

/** @internal */
export function discriminatedUnionFn(
  discriminant: string,
  mapping: Record<string, DecodeFn<any>>
): DecodeFn<any> {
  return toPublicFn((json: any) => {
    if (!isNonArrayObject(json)) {
      return rejectValue(json, 'a valid object');
    }
    const tag = json[discriminant];
    const decode = findVariant(mapping, tag);
    if (!decode) {
      const expected = Object.keys(mapping)
        .map(key => JSON.stringify(key))
        .join(', ');
      return err([
        {
          message: `"${discriminant}" must be one of ${expected}, but got ${renderValue(tag)}`,
          path: [discriminant]
        }
      ]);
    }
    return toNestedFn(decode)(json);
  });
}
