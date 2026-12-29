import type { DecodingIssue } from './result';

const MAX_RENDERED_LENGTH = 100;

/** @internal */
export const cutText = (text: string, maxLength: number): string =>
  text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;

/**
 * Renders a value for an issue message. Never throws, and cuts the text at {@link MAX_RENDERED_LENGTH} characters.
 *
 * @internal
 */
export const renderValue = (value: unknown): string => {
  let rendered: string;
  try {
    if (typeof value === 'bigint') {
      rendered = `${value}n`;
    } else if (typeof value === 'number' || typeof value === 'symbol') {
      // `JSON.stringify` returns "null" for NaN and Infinity, and undefined for a symbol.
      rendered = String(value);
    } else {
      // The result is undefined for `undefined`, a function, and an object whose `toJSON` returns undefined.
      rendered = JSON.stringify(value) ?? typeof value;
    }
  } catch {
    // Circular, too deeply nested, contains a BigInt, or has a `toJSON` or getter that throws.
    rendered = typeof value;
  }
  return cutText(rendered, MAX_RENDERED_LENGTH);
};

/** @internal */
export const primitiveError = (
  received: unknown,
  expected: string
): [DecodingIssue] => [
  {
    code: 'invalid_type',
    message: `${renderValue(received)} is not a valid ${expected}`,
    path: [],
    expected,
    received
  }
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
