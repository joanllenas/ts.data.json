import type { DecodingIssue } from './result';

/**
 * Renders a value for an issue message. Never throws.
 *
 * @internal
 */
export const renderValue = (value: unknown): string => {
  try {
    // `JSON.stringify` returns undefined for some values, such as `undefined` and a function.
    return String(JSON.stringify(value));
  } catch {
    // Too deeply nested, circular, or contains a BigInt.
    return typeof value;
  }
};

/** @internal */
export const primitiveError = (value: any, tag: string): DecodingIssue[] => [
  { message: `${renderValue(value)} is not a valid ${tag}`, path: [] }
];

/** @internal */
export const prependPath = (
  issues: ReadonlyArray<DecodingIssue>,
  segment: string | number
): DecodingIssue[] =>
  issues.map(issue => ({ ...issue, path: [segment, ...issue.path] }));

/**
 * Appends one issue at a time. `target.push(...issues)` throws a RangeError when the list is very long.
 *
 * @internal
 */
export const appendIssues = (
  target: DecodingIssue[],
  issues: ReadonlyArray<DecodingIssue>
): void => {
  for (const issue of issues) {
    target.push(issue);
  }
};
