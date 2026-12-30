/**
 * The failures that decoders exchange inside the library.
 *
 * Deep input with many issues is slow when each level copies all issues to extend their paths.
 * So the failure of a nested decoder can have incomplete paths, and each path is built once at the end.
 *
 * Other decoders call the nested function of a decoder, which can return a {@link NestedErr}.
 * All other code calls the public function, which always returns a complete `Err`.
 *
 * @module
 * @internal
 */

import { Err, type DecodingIssue, type Ok } from '../utils/result';
import type { DecodeFn } from './runtime';

type Path = DecodingIssue['path'];

/**
 * The issues of one key or index. Their paths start inside the value of that key or index.
 *
 * @internal
 */
export class IssueGroup {
  constructor(
    readonly segment: Path[number],
    readonly items: ReadonlyArray<IssueItem>,
    /** True when a `oneOf` has already joined the messages that have the same path. */
    readonly isCollapsed: boolean
  ) {}
}

/** @internal */
export type IssueItem = DecodingIssue | IssueGroup;

/** An issue is copied at each level up to this number. For fewer levels, a copy is faster than a group. */
const MAX_COPIED_LEVELS = 8;

/**
 * A failure that the user never receives.
 * Not one class with {@link NestedErr}: a bundle with only `string()` must not contain the code that builds paths.
 *
 * @internal
 */
export abstract class InternalErr {
  isOk(): this is Ok<never> {
    return false;
  }

  /** Creates the failure for the user, with complete paths. */
  abstract toErr(): Err<any>;
}

/**
 * The failure of a decoder that contains other decoders, such as `object` and `array`.
 *
 * @internal
 */
export class NestedErr extends InternalErr {
  items: IssueItem[] = [];

  /** The number of levels in `items`. There are groups only when it is more than {@link MAX_COPIED_LEVELS}. */
  level = 0;

  toErr(): Err<any> {
    return new Err(
      this.level > MAX_COPIED_LEVELS
        ? collectIssues(this.items)
        : (this.items as DecodingIssue[])
    );
  }
}

/** @internal */
export type Failure = Err<any> | NestedErr;

/** @internal */
export type NestedDecodeFn<T> = (json: any) => Ok<T> | Failure;

// ---------------------------------------------------------------------------
// Functions of a decoder
// ---------------------------------------------------------------------------

/** The key of the nested function on a public function. A `WeakMap` is about 10 times slower when a decoder is created. */
const nestedLink = Symbol('nestedLink');

type PublicFn<T> = DecodeFn<T> & {
  [nestedLink]?: { publicFn: DecodeFn<T>; nestedFn: NestedDecodeFn<T> };
};

/**
 * Creates the public function of a decoder from its nested function.
 * A decoder that never returns a {@link NestedErr} does not need it.
 *
 * @internal
 */
export function toPublicFn<T>(nestedFn: NestedDecodeFn<T>): DecodeFn<T> {
  const publicFn: PublicFn<T> = json => {
    const result = nestedFn(json);
    return result instanceof InternalErr ? result.toErr() : result;
  };
  publicFn[nestedLink] = { publicFn, nestedFn };
  return publicFn;
}

/**
 * Returns the function that a decoder must call to run another decoder.
 * A function that the user wrote has no nested function, so it is returned unchanged.
 *
 * @internal
 */
export function toNestedFn<T>(decode: PublicFn<T>): NestedDecodeFn<T> {
  // A `mini` decoder can be undefined because of a circular import. Only a call of it must throw.
  const link = decode?.[nestedLink];
  // A wrapper that the user wrote can have a copy of the link, and must not be skipped.
  return link?.publicFn === decode ? link.nestedFn : decode;
}

// ---------------------------------------------------------------------------
// Issues
// ---------------------------------------------------------------------------

/**
 * Returns a failure with the same issues, for a decoder with another value type.
 *
 * @internal
 */
export function copyFailure(failure: Failure): Failure {
  return failure instanceof InternalErr ? failure : new Err(failure.issues);
}

/**
 * Adds the issues of `failure` to `target`. Creates `target` for the first issue.
 * A custom decoder can fail without issues, and then `target` does not change.
 *
 * @param segment - The key or the index that failed. Undefined when both decoders received the same value.
 * @internal
 */
export function addFailure(
  target: NestedErr | undefined,
  failure: Failure,
  segment?: Path[number]
): NestedErr | undefined {
  const isNested = failure instanceof NestedErr;
  const items = isNested ? failure.items : failure.issues;
  const level = isNested ? failure.level : 0;
  if (items.length === 0) {
    return target;
  }
  const result = target ?? new NestedErr();
  if (segment === undefined) {
    // Not `push(...items)`, which throws a RangeError when the list is very long.
    for (const item of items) {
      result.items.push(item);
    }
    result.level = Math.max(result.level, level);
    return result;
  }
  if (level < MAX_COPIED_LEVELS) {
    addCopies(result.items, items as ReadonlyArray<DecodingIssue>, segment);
  } else {
    result.items.push(new IssueGroup(segment, items, false));
  }
  result.level = Math.max(result.level, level + 1);
  return result;
}

function addCopies(
  target: IssueItem[],
  issues: ReadonlyArray<DecodingIssue>,
  segment: Path[number]
): void {
  for (const issue of issues) {
    // Most paths are empty here, and then the first form is much faster.
    const path = issue.path.length === 0 ? [segment] : [segment, ...issue.path];
    target.push({ ...issue, path });
  }
}

/**
 * Returns all issues with their complete paths, and builds each path once.
 * Uses a list of parents and not recursion, because deep input can overflow the call stack.
 */
function collectIssues(items: ReadonlyArray<IssueItem>): DecodingIssue[] {
  const issues: DecodingIssue[] = [];
  const path: Array<Path[number]> = [];
  const parents: Array<{ items: ReadonlyArray<IssueItem>; index: number }> = [];
  let index = 0;
  for (;;) {
    if (index < items.length) {
      const item = items[index++];
      if (item instanceof IssueGroup) {
        path.push(item.segment);
        parents.push({ items, index });
        items = item.items;
        index = 0;
      } else {
        issues.push(
          path.length === 0 ? item : { ...item, path: [...path, ...item.path] }
        );
      }
    } else {
      const parent = parents.pop();
      if (!parent) {
        return issues;
      }
      path.pop();
      ({ items, index } = parent);
    }
  }
}
