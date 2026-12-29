/**
 * Shared decoding primitives used by both the class-based entry point (`.`) and the function-based entry point (`./mini`).
 *
 * This module has no dependency on the `Decoder` class,
 * so the `./mini` build can pull in only the pieces it needs without dragging the class (and its methods) into a consumer's bundle.
 *
 * @module
 */

import type { DecodingIssue, Result } from '../utils/result';
import type { StandardSchemaV1 } from '../utils/standard-schema-v1';
import { cutText } from '../utils/errors';

/**
 * The raw decoding function every schema is built from: it takes an unknown JSON value and returns a {@link Result}.
 *
 * @internal
 */
export type DecodeFn<T> = (json: unknown) => Result<T>;

/**
 * Renders a {@link DecodingIssue} `path` as a human-readable location string.
 *
 * Object keys are joined with dots, while array indices use bracket notation, matching the convention developers expect from JSON paths.
 *
 * @param path - The structured path from the decoded root to the failing field.
 * @returns The location string (empty for a root-level issue).
 * @category Error Handling
 *
 * @example
 * ```ts
 * formatIssuePath(['user', 'name']); // 'user.name'
 * formatIssuePath(['user', 'roles', 1]); // 'user.roles[1]'
 * formatIssuePath([0, 'email']); // '[0].email'
 * ```
 */
export function formatIssuePath(path: ReadonlyArray<string | number>): string {
  return path.reduce<string>((location, segment) => {
    if (typeof segment === 'number') {
      return `${location}[${segment}]`;
    }
    return location.length === 0 ? String(segment) : `${location}.${segment}`;
  }, '');
}

/**
 * Renders one issue as text: its message, with the location in front when the issue is not at the root.
 *
 * @param issue - The issue to render.
 * @returns The text for people. It can change in any release.
 * @category Error Handling
 *
 * @example
 * ```ts
 * formatIssue({ code: 'custom', message: 'Wrong', path: ['user', 'name'] }); // 'user.name: Wrong'
 * formatIssue({ code: 'custom', message: 'Wrong', path: [] }); // 'Wrong'
 * ```
 */
export function formatIssue(issue: DecodingIssue): string {
  return issue.path.length === 0
    ? issue.message
    : `${formatIssuePath(issue.path)}: ${issue.message}`;
}

/**
 * Renders issues until the text is longer than `maxLength`, and cuts it there.
 *
 * Does not render all issues first. Each one can contain the same long key, so the complete text can be too long for a string.
 *
 * @internal
 */
export function formatIssuesUpTo(
  issues: ReadonlyArray<DecodingIssue>,
  maxLength: number
): string {
  let text = '';
  let separator = '';
  for (const issue of issues) {
    if (text.length > maxLength) {
      break;
    }
    text += separator + formatIssue(issue);
    separator = '; ';
  }
  return cutText(text, maxLength);
}

const MAX_MESSAGE_LENGTH = 10_000;

/**
 * Renders a list of issues as one text. It is the message of the error that `parse()` throws.
 *
 * @param issues - The issues to render.
 * @returns The text of each issue, separated by `; `. It is cut at 10,000 characters and then ends with `...`.
 * @category Error Handling
 *
 * @example
 * ```ts
 * const result = userDecoder.decode({ id: 'x', name: 1 });
 * if (!result.ok) {
 *   formatIssues(result.issues); // 'id: "x" is not a valid number; name: 1 is not a valid string'
 * }
 * ```
 */
export function formatIssues(issues: ReadonlyArray<DecodingIssue>): string {
  return formatIssuesUpTo(issues, MAX_MESSAGE_LENGTH);
}

/**
 * Builds the `~standard` property for both entry points: the class exposes it on each decoder, and `./mini` adds it in `toStandardSchema`.
 *
 * @internal
 */
export function standardSchemaProps<T>(
  decode: DecodeFn<T>
): StandardSchemaV1.Props<unknown, T> {
  return {
    version: 1,
    vendor: 'ts.data.json',
    validate: (value: unknown): StandardSchemaV1.Result<T> => {
      const result = decode(value);
      if (result.ok) {
        return { value: result.value };
      }
      return {
        issues: result.issues.map(issue => ({
          message: issue.message,
          path:
            issue.path.length > 0
              ? issue.path.map(segment => ({ key: segment }))
              : undefined
        }))
      };
    }
  };
}
