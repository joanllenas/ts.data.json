import type { DecodingIssue } from './result';

const MAX_RENDERED_LENGTH = 100;

/** @internal */
export const cutText = (text: string, maxLength: number): string =>
  text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;

/** True for a value with at most 20 entries in each array or object, and at most `maxDepth` nested levels. */
function isSmall(value: unknown, maxDepth: number): boolean {
  if (typeof value !== 'object' || value === null) {
    return true;
  }
  if (maxDepth === 0) {
    return false;
  }
  const entries: unknown[] = Object.values(value);
  return (
    entries.length <= 20 && entries.every(entry => isSmall(entry, maxDepth - 1))
  );
}

/**
 * Like `JSON.stringify`, but reads only the values at the start, and shows the others as `"..."`.
 *
 * `JSON.stringify` alone reads the complete value. A `oneOf` in a recursive decoder can reject the same large value at each level.
 */
function stringifyStart(value: unknown): string | undefined {
  let remaining = MAX_RENDERED_LENGTH;
  return JSON.stringify(value, (_key, item: unknown) => {
    if (remaining <= 0) {
      return '...';
    }
    // Reads at most 34 nested levels, because reading an object with many keys is slow and each level can repeat it.
    remaining -= typeof item === 'object' ? 3 : 1;
    return Array.isArray(item) ? item.slice(0, MAX_RENDERED_LENGTH) : item;
  });
}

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
      // `JSON.stringify` without a function is about 3 times faster for a small value.
      const json = isSmall(value, 3)
        ? JSON.stringify(value)
        : stringifyStart(value);
      rendered = json ?? typeof value;
    }
  } catch {
    // Circular, contains a BigInt, or has a `toJSON` or getter that throws.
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
