/**
 * The failures of the decoders that contain other decoders, such as `object` and `array`.
 *
 * An issue has the complete path from the value that a decoder received, so each level must extend the paths of the level below.
 * For deep input with many issues, that needs many seconds. So from {@link MAX_COPIED_PATH} on, a level only keeps the failed results,
 * and the paths are built once, when the issues are read.
 *
 * @module
 */

import {
  err,
  type DecodingIssue,
  type Err,
  type Result
} from '../utils/result';

/**
 * A failed result, and where its value is inside the value of the decoder that contains it.
 *
 * @internal
 */
export type NestedFailure = {
  /** The key or the index of the value. Undefined when both decoders received the same value. */
  readonly segment: string | number | undefined;
  readonly failure: Err;
};

/**
 * An issue of the containing decoder itself, such as an unknown key.
 *
 * @internal
 */
export function ownFailure(issue: DecodingIssue): NestedFailure {
  return { segment: undefined, failure: { ok: false, issues: [issue] } };
}

/** For a short path, a copy at each level is about 5 times faster than a deferred result. */
const MAX_COPIED_PATH = 32;

/** The nested failures of each result whose issues are not built yet. */
const deferredFailures = new WeakMap<Err, ReadonlyArray<NestedFailure>>();

/**
 * Creates a failed result from the results of other decoders.
 *
 * @internal
 */
export function nestedErr(failures: ReadonlyArray<NestedFailure>): Err {
  if (!failures.every(hasShortPaths)) {
    return deferredErr(failures);
  }
  const issues: DecodingIssue[] = [];
  for (const { segment, failure } of failures) {
    // Not `issues.push(...failure.issues)`, which throws a RangeError when the list is very long.
    for (const issue of failure.issues) {
      issues.push(
        segment === undefined
          ? issue
          : { ...issue, path: [segment, ...issue.path] }
      );
    }
  }
  return { ok: false, issues };
}

/**
 * Replaces the getter of a deferred result with the list of issues, so that `console.log` shows them.
 *
 * @internal
 */
export function toPlainResult<T>(result: Result<T>): Result<T> {
  return result.ok ? result : err(result.issues);
}

function hasShortPaths({ failure }: NestedFailure): boolean {
  // First the map, because reading `issues` of a deferred result builds them.
  return (
    !deferredFailures.has(failure) &&
    failure.issues.every(({ path }) => path.length < MAX_COPIED_PATH)
  );
}

/** A failed result that builds its issues when they are read. Most of these are only a part of another result, and nothing reads them. */
function deferredErr(failures: ReadonlyArray<NestedFailure>): Err {
  let issues: ReadonlyArray<DecodingIssue> | undefined;
  const result: Err = {
    ok: false,
    get issues() {
      issues ??= collectIssues(result);
      return issues;
    }
  };
  deferredFailures.set(result, failures);
  return result;
}

/** Uses a list of pending results and not recursion, because deep input can overflow the call stack. */
function collectIssues(root: Err): DecodingIssue[] {
  const issues: DecodingIssue[] = [];
  const pending: Array<{ path: DecodingIssue['path']; failure: Err }> = [
    { path: [], failure: root }
  ];
  let current: (typeof pending)[number] | undefined;
  while ((current = pending.pop())) {
    const { path, failure } = current;
    const nested = deferredFailures.get(failure);
    if (nested) {
      // `pop` takes the last one first, so the reverse order here keeps the order of the issues.
      for (const { segment, failure: child } of [...nested].reverse()) {
        pending.push({
          path: segment === undefined ? path : [...path, segment],
          failure: child
        });
      }
    } else {
      for (const issue of failure.issues) {
        issues.push({ ...issue, path: [...path, ...issue.path] });
      }
    }
  }
  return issues;
}
