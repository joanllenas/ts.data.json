import { describe, expect, it, vi } from 'vitest';
import {
  DecodingError,
  customIssue,
  err,
  fold,
  getOrElse,
  mapErr,
  mapOk,
  ok,
  unwrap,
  type Result
} from './result';

describe('Result', () => {
  const issues = [customIssue('Wrong!', ['user', 'name'])];
  const failed: Result<string> = err(issues);

  // `toStrictEqual` also compares the prototype, so these cases fail for a class instance.
  it('ok() returns a plain object with the value', () => {
    expect(ok('hola')).toStrictEqual({ ok: true, value: 'hola' });
  });

  it('err() returns a plain object with the issues', () => {
    expect(failed).toStrictEqual({ ok: false, issues });
  });

  describe('mapOk', () => {
    it('transforms the value', () => {
      expect(mapOk(ok('hola'), text => text.length)).toStrictEqual(ok(4));
    });

    it('returns a failed result unchanged and does not call the function', () => {
      const transform = vi.fn();
      expect(mapOk(failed, transform)).toBe(failed);
      expect(transform).not.toHaveBeenCalled();
    });
  });

  describe('mapErr', () => {
    it('transforms the issues', () => {
      const prefixed = mapErr(failed, current =>
        current.map(issue => ({ ...issue, path: ['body', ...issue.path] }))
      );
      expect(prefixed).toStrictEqual(
        err([customIssue('Wrong!', ['body', 'user', 'name'])])
      );
    });

    it('returns a successful result unchanged and does not call the function', () => {
      const transform = vi.fn();
      const successful = ok('hola');
      expect(mapErr(successful, transform)).toBe(successful);
      expect(transform).not.toHaveBeenCalled();
    });
  });

  describe('getOrElse', () => {
    it('returns the value of a successful result, also when it is falsy', () => {
      expect(getOrElse(ok('hola'), 'default')).toBe('hola');
      expect(getOrElse(ok(0), 1)).toBe(0);
      expect(getOrElse(ok<string | undefined>(undefined), 'default')).toBe(
        undefined
      );
    });

    it('returns the default value for a failed result', () => {
      expect(getOrElse(failed, 'default')).toBe('default');
    });
  });

  describe('fold', () => {
    const describeResult = (result: Result<string>) =>
      fold(
        result,
        value => `value: ${value}`,
        current => `issues: ${current.length}`
      );

    it('calls the first function with the value of a successful result', () => {
      expect(describeResult(ok('hola'))).toBe('value: hola');
    });

    it('calls the second function with the issues of a failed result', () => {
      expect(describeResult(failed)).toBe('issues: 1');
    });
  });

  describe('unwrap', () => {
    it('returns the value of a successful result', () => {
      expect(unwrap(ok('hola'))).toBe('hola');
    });

    it('throws a DecodingError with the issues of the result', () => {
      let thrown: unknown;
      try {
        unwrap(failed);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(DecodingError);
      expect((thrown as DecodingError).issues).toBe(issues);
    });
  });

  describe('DecodingError', () => {
    const error = new DecodingError([
      customIssue('Wrong!', ['user', 'name']),
      customIssue('Also wrong!')
    ]);

    it('is an Error with its own name', () => {
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe('DecodingError');
      expect(String(error)).toBe(
        'DecodingError: user.name: Wrong!; Also wrong!'
      );
    });

    it('has the same list on issues and on cause', () => {
      const failure = new DecodingError(issues);
      expect(failure.issues).toBe(issues);
      expect(failure.cause).toBe(issues);
    });

    it('does not include the issues in JSON.stringify, because received can hold any value', () => {
      const withBigInt = new DecodingError([
        { ...customIssue('Wrong!'), received: 10n }
      ]);
      expect(JSON.stringify(withBigInt)).toBe('{}');
    });
  });
});
