import { Err } from './result';

/** The maximum length of the text of one value in a message. */
const MAX_VALUE_LENGTH = 10_000;

/** @internal */
export const cutText = (text: string, maxLength: number): string =>
  text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;

/**
 * Renders a value for an issue message. Never throws, and cuts the text at {@link MAX_VALUE_LENGTH} characters.
 *
 * @internal
 */
export const renderValue = (value: unknown): string => {
  try {
    // `JSON.stringify` returns undefined for some values, such as `undefined` and a function.
    return cutText(String(JSON.stringify(value)), MAX_VALUE_LENGTH);
  } catch {
    // Too deeply nested, circular, or contains a BigInt.
    return typeof value;
  }
};

/**
 * Creates the failure of a decoder that expected something else, for example `a valid string`.
 *
 * @internal
 */
export const rejectValue = (value: unknown, expected: string): Err<any> =>
  new Err([{ message: `${renderValue(value)} is not ${expected}`, path: [] }]);
