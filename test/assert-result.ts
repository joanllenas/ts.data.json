// Shared assertions for the specs in `src/`.
import { expect } from 'vitest';
import { ok, type DecodingIssue, type Result } from '../src/index';

/** `message` and `path` are required. Any other field is checked only when the expectation names it. */
export type ExpectedIssue = Pick<DecodingIssue, 'message' | 'path'> &
  Partial<DecodingIssue>;

export const expectOk = <T>(result: Result<T>, expectedValue: T): void => {
  // `toEqual` ignores a key whose value is `undefined`.
  expect(result).toStrictEqual(ok(expectedValue));
};

/** Accepts `unknown`, so it also checks the `cause` of a thrown error. */
export const expectIssues = (
  issues: unknown,
  expectedIssues: ReadonlyArray<ExpectedIssue>
): void => {
  // `toMatchObject` still requires the same number of issues and the exact `path`.
  expect(issues).toMatchObject(expectedIssues);
};

export const expectErrWithIssues = <T>(
  result: Result<T>,
  expectedIssues: ReadonlyArray<ExpectedIssue>
): void => {
  // Compares the complete result, so an unexpected success shows its value in the failure message.
  expect(result).toMatchObject({ ok: false, issues: expectedIssues });
};
