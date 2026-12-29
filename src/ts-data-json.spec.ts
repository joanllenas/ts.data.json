/* eslint-disable @typescript-eslint/no-unused-vars */
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
// The published entry point, so a dropped or renamed export fails this suite.
import * as JsonDecoder from './index';
import {
  Decoder,
  err,
  type FromDecoder,
  ok,
  type Result,
  unwrap
} from './index';
import { primitiveError } from './utils/errors';
import type { StandardSchemaV1 } from './utils/standard-schema-v1';
import {
  expectErrWithIssues,
  expectIssues,
  expectOk
} from '../test/assert-result';

// Test utils
const expectStandardOkWithValue = <a>(
  result: StandardSchemaV1.Result<a> | Promise<StandardSchemaV1.Result<a>>,
  expectedValue: a
) => expect(result).toEqual({ value: expectedValue });
const expectErr = <a>(result: Result<a>) => expect(result.ok).toBe(false);
const expectStandardErrWithIssues = <a>(
  result: StandardSchemaV1.Result<a>,
  expectedIssues: ReadonlyArray<StandardSchemaV1.Issue>
) => expect(result).toEqual({ issues: expectedIssues });

// Tests
describe('json-decoder', () => {
  // string
  describe('string', () => {
    const tag = 'string';
    it('should decode a string', () => {
      expectOk(JsonDecoder.string().decode('hi'), 'hi');
    });
    it('should decode an empty string', () => {
      expectOk(JsonDecoder.string().decode(''), '');
    });
    it('should fail if not a string', () => {
      expectErrWithIssues(
        JsonDecoder.string().decode(true),
        primitiveError(true, tag)
      );
      expectErrWithIssues(
        JsonDecoder.string().decode(undefined),
        primitiveError(undefined, tag)
      );
      expectErrWithIssues(
        JsonDecoder.string().decode(null),
        primitiveError(null, tag)
      );
    });
  });

  // number
  describe('number', () => {
    const tag = 'number';
    it('should decode a number', () => {
      expectOk(JsonDecoder.number().decode(33), 33);
      expectOk(JsonDecoder.number().decode(3.3), 3.3);
    });
    it('should fail if not a number', () => {
      expectErrWithIssues(
        JsonDecoder.number().decode('33'),
        primitiveError('33', tag)
      );
      expectErrWithIssues(
        JsonDecoder.number().decode(null),
        primitiveError(null, tag)
      );
      expectErrWithIssues(
        JsonDecoder.number().decode(undefined),
        primitiveError(undefined, tag)
      );
    });
    it('should fail if not finite', () => {
      for (const [input, rendered] of [
        [NaN, 'NaN'],
        [Infinity, 'Infinity'],
        [-Infinity, '-Infinity'],
        [JSON.parse('1e999'), 'Infinity']
      ]) {
        expectErrWithIssues(JsonDecoder.number().decode(input), [
          {
            code: 'invalid_type',
            message: `${rendered} is not a valid number`,
            path: []
          }
        ]);
      }
    });
  });

  // boolean
  describe('boolean', () => {
    const tag = 'boolean';
    it('should decode a boolean', () => {
      expectOk(JsonDecoder.boolean().decode(true), true);
      expectOk(JsonDecoder.boolean().decode(false), false);
    });
    it('should fail if not a boolean', () => {
      expectErrWithIssues(
        JsonDecoder.boolean().decode('1'),
        primitiveError('1', tag)
      );
      expectErrWithIssues(
        JsonDecoder.boolean().decode(null),
        primitiveError(null, tag)
      );
      expectErrWithIssues(
        JsonDecoder.boolean().decode(undefined),
        primitiveError(undefined, tag)
      );
    });
  });

  // null
  describe('nullValue', () => {
    it('should decode null', () => {
      expectOk(JsonDecoder.nullValue().decode(null), null);
    });
    it('should fail if not null', () => {
      expectErrWithIssues(JsonDecoder.nullValue().decode(1), [
        { message: '1 is not null', path: [] }
      ]);
      expectErrWithIssues(JsonDecoder.nullValue().decode(undefined), [
        { message: 'undefined is not null', path: [] }
      ]);
    });
  });

  // undefined
  describe('undefinedValue', () => {
    it('should decode undefined', () => {
      expectOk(JsonDecoder.undefinedValue().decode(undefined), undefined);
    });
    it('should fail if not undefined', () => {
      expectErrWithIssues(JsonDecoder.undefinedValue().decode(1), [
        { message: '1 is not undefined', path: [] }
      ]);
      expectErrWithIssues(JsonDecoder.undefinedValue().decode(null), [
        { message: 'null is not undefined', path: [] }
      ]);
    });
  });

  // enumeration
  describe('enumeration', () => {
    enum IntEnum {
      A,
      B,
      C
    }
    enum OddlyOrderedIntEnum {
      A = 2,
      B = 8,
      C = -3,
      D = 0
    }
    enum HeterogeneousEnum {
      X = 1,
      Y /* 2 */,
      Z = 'foo'
    }
    it('should decode when the value is in the enum', () => {
      expectOk(
        JsonDecoder.enumeration<IntEnum>(IntEnum).decode(1),
        IntEnum.B /* 1 */
      );
      expectOk(
        JsonDecoder.enumeration<OddlyOrderedIntEnum>(
          OddlyOrderedIntEnum
        ).decode(-3),
        OddlyOrderedIntEnum.C /* -3 */
      );
      expectOk(
        JsonDecoder.enumeration<OddlyOrderedIntEnum>(
          OddlyOrderedIntEnum
        ).decode(0),
        OddlyOrderedIntEnum.D /* 0 */
      );
      expectOk(
        JsonDecoder.enumeration<HeterogeneousEnum>(HeterogeneousEnum).decode(2),
        HeterogeneousEnum.Y /* 2 */
      );
      expectOk(
        JsonDecoder.enumeration<HeterogeneousEnum>(HeterogeneousEnum).decode(
          'foo'
        ),
        HeterogeneousEnum.Z /* 'foo' */
      );
    });
    it('should fail when the value is not in the enum', () => {
      expectErrWithIssues(JsonDecoder.enumeration<IntEnum>(IntEnum).decode(3), [
        { message: 'must be one of 0, 1, 2, but got 3', path: [] }
      ]);
      expectErrWithIssues(
        JsonDecoder.enumeration<OddlyOrderedIntEnum>(
          OddlyOrderedIntEnum
        ).decode(3),
        [{ message: 'must be one of 2, 8, -3, 0, but got 3', path: [] }]
      );
      expectErrWithIssues(
        JsonDecoder.enumeration<HeterogeneousEnum>(HeterogeneousEnum).decode(0),
        [{ message: 'must be one of 1, 2, "foo", but got 0', path: [] }]
      );
    });
    it('should reject the member names of a numeric enum', () => {
      expectErrWithIssues(JsonDecoder.enumeration(IntEnum).decode('A'), [
        { message: 'must be one of 0, 1, 2, but got "A"', path: [] }
      ]);
      expectErrWithIssues(
        JsonDecoder.enumeration(OddlyOrderedIntEnum).decode('C'),
        [{ message: 'must be one of 2, 8, -3, 0, but got "C"', path: [] }]
      );
      expectErrWithIssues(
        JsonDecoder.enumeration(HeterogeneousEnum).decode('X'),
        [{ message: 'must be one of 1, 2, "foo", but got "X"', path: [] }]
      );
    });
    it('should accept a name that is also the value of another member', () => {
      enum NameAsValue {
        A = 1,
        B = 'A'
      }
      expectOk(JsonDecoder.enumeration(NameAsValue).decode('A'), NameAsValue.B);
    });
    it('should accept a string value that is the key of a number', () => {
      // Looks like a numeric enum, but '1' is not a key, so 'B' is a value.
      const constObject = { A: 'B', B: 1 } as const;
      expectOk(JsonDecoder.enumeration(constObject).decode('B'), 'B');
      expectOk(JsonDecoder.enumeration(constObject).decode(1), 1);
    });
    it('should list each value once in expected', () => {
      enum WithAlias {
        Low = 1,
        Minimum = Low,
        High = 2,
        None = 'none'
      }
      expectErrWithIssues(JsonDecoder.enumeration(WithAlias).decode('Low'), [
        {
          message: 'must be one of 1, 2, "none", but got "Low"',
          path: [],
          expected: 'one of 1, 2, "none"'
        }
      ]);
    });
  });

  // fallback
  describe('fallback (on failure provide a default value)', () => {
    it('should decode a value when value is provided', () => {
      expectOk(
        JsonDecoder.fallback(JsonDecoder.string(), '').decode('algo'),
        'algo'
      );
    });
    it('should return the fallback value when value is not provided', () => {
      expectOk(
        JsonDecoder.fallback(JsonDecoder.string(), 'fallback value').decode(44),
        'fallback value'
      );
      expectOk(
        JsonDecoder.fallback(JsonDecoder.number(), 2.1).decode(null),
        2.1
      );
      expectOk(
        JsonDecoder.fallback(JsonDecoder.boolean(), false).decode(undefined),
        false
      );
    });
    it('should call a function with the issues and return its result', () => {
      const received: JsonDecoder.DecodingIssue[] = [];
      const decoder = JsonDecoder.fallback(JsonDecoder.number(), issues => {
        received.push(...issues);
        return 0;
      });
      expectOk(decoder.decode(1), 1);
      expect(received).toEqual([]);
      expectOk(decoder.decode('x'), 0);
      expectIssues(received, [
        { message: '"x" is not a valid number', path: [] }
      ]);
    });
    it('should return a new value for each failure when it receives a function', () => {
      const decoder = JsonDecoder.fallback(
        JsonDecoder.array(JsonDecoder.string()),
        () => []
      );
      decoder.parse(1).push('x');
      expectOk(decoder.decode(1), []);
    });
  });

  // unknown
  describe('unknown', () => {
    it('should accept any value', () => {
      type SomeData = {
        name: string;
        meta: any;
      };
      const someDataDecoder = JsonDecoder.object<SomeData>({
        name: JsonDecoder.string(),
        meta: JsonDecoder.unknown()
      });
      const data = {
        name: 'John',
        meta: {
          some: 'data'
        }
      };
      expectOk(someDataDecoder.decode(data), {
        name: 'John',
        meta: {
          some: 'data'
        }
      });
    });
  });

  // optional
  describe('optional', () => {
    type User = {
      firstname: string;
      lastname: string;
      email?: string;
    };

    const userDecoder = JsonDecoder.object<User>({
      firstname: JsonDecoder.string(),
      lastname: JsonDecoder.string(),
      email: JsonDecoder.optional(JsonDecoder.string())
    });
    const user = {
      firstname: 'John',
      lastname: 'Doe'
    };
    const userWithEmail = {
      firstname: 'John',
      lastname: 'Doe',
      email: 'user@example.com'
    };

    const badUserData = {
      firstname: 2,
      lastname: 'Doe'
    };

    it('should not decode a null value', () => {
      expectErrWithIssues(
        JsonDecoder.optional(userDecoder).decode(null),
        primitiveError(null, 'object')
      );
    });

    it('should decode an undefined value', () => {
      expectOk(JsonDecoder.optional(userDecoder).decode(undefined), undefined);
    });

    it('should decode the value when a valid value is provided', () => {
      const expectedSuccessResult = userDecoder.decode(user);
      const result = JsonDecoder.optional(userDecoder).decode(user);

      expect(result).toEqual(expectedSuccessResult);
    });

    it('should recursively decode optional values when a valid value is provided', () => {
      const expectedSuccessResult = userDecoder.decode(userWithEmail);
      const result = JsonDecoder.optional(userDecoder).decode(userWithEmail);

      expect(result).toEqual(expectedSuccessResult);
    });

    it('should fail with message from wrapped decoder when unable to decode object', () => {
      const expectedErrorResult = userDecoder.decode(badUserData);
      const result = JsonDecoder.optional(userDecoder).decode(badUserData);

      expect(result).toEqual(expectedErrorResult);
    });
  });

  // nullable
  describe('nullable', () => {
    const nullableStringDecoder = JsonDecoder.nullable(JsonDecoder.string());

    it('should decode a null value', () => {
      expectOk(nullableStringDecoder.decode(null), null);
    });

    it('should decode an actual value', () => {
      expectOk(nullableStringDecoder.decode('a string'), 'a string');
    });

    it('should fail on undefined value', () => {
      const expectedErrorResult = JsonDecoder.string().decode(undefined);
      const result = nullableStringDecoder.decode(undefined);

      expect(result).toEqual(expectedErrorResult);
    });

    it('should fail with message from wrapped decoder when unable to decode object', () => {
      const expectedErrorResult = JsonDecoder.string().decode(1);
      const result = nullableStringDecoder.decode(1);

      expect(result).toEqual(expectedErrorResult);
    });
  });

  // oneOf
  describe('oneOf (union types)', () => {
    it('should pick the number decoder', () => {
      expectOk(
        JsonDecoder.oneOf<string | number>([
          JsonDecoder.string(),
          JsonDecoder.number()
        ]).decode(1),
        1
      );
    });
    it('should pick the string decoder', () => {
      expectOk(
        JsonDecoder.oneOf<string | number>([
          JsonDecoder.string(),
          JsonDecoder.number()
        ]).decode('hola'),
        'hola'
      );
    });
    it('should fail when no matching decoders are found', () => {
      expectErrWithIssues(
        JsonDecoder.oneOf<string | number>([
          JsonDecoder.string(),
          JsonDecoder.number()
        ]).decode(true),
        [
          {
            message:
              'no alternative matched (true is not a valid string or true is not a valid number)',
            path: []
          }
        ]
      );
    });
    it('should apply transformations', () => {
      const optionalV2 = JsonDecoder.oneOf([
        JsonDecoder.string(),
        JsonDecoder.nullValue().map(() => undefined),
        JsonDecoder.undefinedValue()
      ]);
      expectOk(optionalV2.decode(null), undefined);
    });
  });

  // discriminatedUnion
  describe('discriminatedUnion (tagged union types)', () => {
    type Circle = { kind: 'circle'; radius: number };
    type Square = { kind: 'square'; side: number };
    const shapeDecoder = JsonDecoder.discriminatedUnion('kind', {
      circle: JsonDecoder.object<Circle>({
        kind: JsonDecoder.literal('circle'),
        radius: JsonDecoder.number()
      }),
      square: JsonDecoder.object<Square>({
        kind: JsonDecoder.literal('square'),
        side: JsonDecoder.number()
      })
    });

    it('decodes each variant and infers the union type', () => {
      // Type assertion: the decoder produces Circle | Square.
      const _typeCheck: FromDecoder<typeof shapeDecoder> = {
        kind: 'circle',
        radius: 1
      };
      expectOk(shapeDecoder.decode({ kind: 'circle', radius: 5 }), {
        kind: 'circle',
        radius: 5
      });
      expectOk(shapeDecoder.decode({ kind: 'square', side: 4 }), {
        kind: 'square',
        side: 4
      });
    });

    it('reports the expected tags for an unknown discriminant', () => {
      expectErrWithIssues(shapeDecoder.decode({ kind: 'triangle' }), [
        {
          message:
            '"kind" must be one of "circle", "square", but got "triangle"',
          path: ['kind']
        }
      ]);
    });

    it('delegates to the matched variant on a field failure', () => {
      expectErrWithIssues(
        shapeDecoder.decode({ kind: 'circle', radius: 'x' }),
        [{ message: '"x" is not a valid number', path: ['radius'] }]
      );
    });

    it('fails for an array, because a JSON array is not an object', () => {
      expectErrWithIssues(
        shapeDecoder.decode([]),
        primitiveError([], 'object')
      );
    });
  });

  // allOf
  describe('allOf', () => {
    type User = { firstname: string; lastname: string; role: 'admin' | 'user' };
    const firstnameDecoder = JsonDecoder.object({
      firstname: JsonDecoder.string()
    });
    const lastnameDecoder = JsonDecoder.object({
      lastname: JsonDecoder.string()
    });
    const roleDecoder = JsonDecoder.oneOf([
      JsonDecoder.literal('admin'),
      JsonDecoder.literal('user')
    ]);
    const userDecoder: Decoder<User> = JsonDecoder.allOf([
      firstnameDecoder,
      lastnameDecoder,
      JsonDecoder.object({ role: roleDecoder })
    ]);
    it('should validate all decoders to get a user', () => {
      expectOk(
        userDecoder.decode({
          firstname: 'John',
          lastname: 'Doe',
          role: 'admin'
        }),
        { firstname: 'John', lastname: 'Doe', role: 'admin' }
      );
    });

    it('should fail when any of the provided decoders fail', () => {
      expectErrWithIssues(userDecoder.decode({ firstname: 'John' }), [
        { message: 'missing key, expected string', path: ['lastname'] },
        {
          message: 'missing key, expected "admin" or "user"',
          path: ['role']
        }
      ]);
    });

    it('should accumulate the changes of previous decoders', () => {
      const accumulatorDeocder = JsonDecoder.allOf([
        JsonDecoder.object({ a: JsonDecoder.number() }).map(obj => ({
          a: obj.a + 1
        })),
        JsonDecoder.object({ a: JsonDecoder.number() }).map(obj => ({
          a: obj.a + 1
        }))
      ]);
      expectOk(accumulatorDeocder.decode({ a: 0 }), { a: 2 });
    });

    it('should accumulate the changes of previous decoders 2', () => {
      const upperCaseStringDecoder = new Decoder<string>((value: unknown) =>
        typeof value === 'string'
          ? ok(value.toUpperCase())
          : err([JsonDecoder.customIssue('It is not a valid string')])
      );
      const allOfDecoder = JsonDecoder.allOf([upperCaseStringDecoder]);
      expectOk(allOfDecoder.decode('testValue'), 'TESTVALUE');
    });

    it('should not accumulate the changes of previous decoders with arrays', () => {
      const accumulatorDeocder = JsonDecoder.allOf([
        JsonDecoder.array(
          JsonDecoder.object({ a: JsonDecoder.number() }).map(obj => ({
            a: obj.a + 1
          }))
        ),
        JsonDecoder.array(
          JsonDecoder.object({ a: JsonDecoder.number() }).map(obj => ({
            a: obj.a + 1
          }))
        )
      ]);
      // Each member receives the original array, so the result is { a: 1 } and not { a: 2 }.
      expectOk(accumulatorDeocder.decode([{ a: 0 }]), [{ a: 1 }]);
    });

    describe('the output contains only the keys that the members declare', () => {
      it('drops an unknown key with a single member', () => {
        const decoder = JsonDecoder.allOf([
          JsonDecoder.object({ a: JsonDecoder.number() })
        ]);
        expectOk(decoder.decode({ a: 1, extra: true }), { a: 1 });
      });

      it('drops an unknown key with two members', () => {
        const decoder = JsonDecoder.allOf([
          JsonDecoder.object({ a: JsonDecoder.number() }),
          JsonDecoder.object({ n: JsonDecoder.string() })
        ]);
        expectOk(decoder.decode({ a: 1, n: 'x', extra: true }), {
          a: 1,
          n: 'x'
        });
      });

      it('drops an unknown key inside a nested object', () => {
        const decoder = JsonDecoder.allOf([
          JsonDecoder.object({
            o: JsonDecoder.object({ a: JsonDecoder.number() })
          }),
          JsonDecoder.object({ n: JsonDecoder.string() })
        ]);
        expectOk(decoder.decode({ o: { a: 1, junk: true }, n: 'x' }), {
          o: { a: 1 },
          n: 'x'
        });
      });

      it('drops the source key of a fromKey field', () => {
        const decoder = JsonDecoder.allOf([
          JsonDecoder.object<{ stars: number }>({
            stars: {
              fromKey: 'stargazers_count',
              decoder: JsonDecoder.number()
            }
          })
        ]);
        expectOk(decoder.decode({ stargazers_count: 7 }), {
          stars: 7
        });
      });

      it('returns the same value as object() for the same input', () => {
        const objectDecoder = JsonDecoder.object({ a: JsonDecoder.number() });
        const input = { a: 1, extra: true };
        expect(JsonDecoder.allOf([objectDecoder]).decode(input)).toEqual(
          objectDecoder.decode(input)
        );
      });

      it('drops an unknown key inside the items of an array input', () => {
        const decoder = JsonDecoder.allOf([
          JsonDecoder.array(JsonDecoder.object({ a: JsonDecoder.number() }))
        ]);
        expectOk(decoder.decode([{ a: 1, junk: true }]), [{ a: 1 }]);
      });

      it('does not modify the input', () => {
        const decoder = JsonDecoder.allOf([
          JsonDecoder.object({ a: JsonDecoder.number() }),
          JsonDecoder.object({ n: JsonDecoder.string() })
        ]);
        const input = { a: 1, n: 'x', extra: true };
        decoder.decode(input);
        expect(input).toEqual({ a: 1, n: 'x', extra: true });
      });
    });

    describe('members that do not return a plain object', () => {
      it('returns the result of the last member for primitives', () => {
        const decoder = JsonDecoder.allOf([
          JsonDecoder.string().map(value => value + '!'),
          JsonDecoder.string().map(value => value.toUpperCase())
        ]);
        expectOk(decoder.decode('a'), 'A!');
      });

      it('returns the result of the last member for arrays, without merging them', () => {
        const decoder = JsonDecoder.allOf([
          JsonDecoder.array(JsonDecoder.number()),
          JsonDecoder.array(JsonDecoder.number()).map(values =>
            values.map(value => value + 1)
          )
        ]);
        expectOk(decoder.decode([1, 2]), [2, 3]);
      });

      it('returns null when every member returns null', () => {
        const decoder = JsonDecoder.allOf([
          JsonDecoder.nullValue(),
          JsonDecoder.nullValue()
        ]);
        expectOk(decoder.decode(null), null);
      });

      it('replaces an earlier plain object with a later primitive', () => {
        const decoder: Decoder<unknown> = JsonDecoder.allOf([
          JsonDecoder.object({ a: JsonDecoder.number() }),
          JsonDecoder.object({ a: JsonDecoder.number() }).map(obj => obj.a)
        ]);
        expectOk(decoder.decode({ a: 1, extra: true }), 1);
      });

      it('replaces an earlier primitive with a later plain object', () => {
        const decoder: Decoder<unknown> = JsonDecoder.allOf([
          JsonDecoder.object({ a: JsonDecoder.number() }).map(obj => obj.a),
          JsonDecoder.object({ a: JsonDecoder.number() })
        ]);
        expectOk(decoder.decode({ a: 1, extra: true }), { a: 1 });
      });

      it('does not copy array indexes into the input of the next member', () => {
        const decoder: Decoder<unknown> = JsonDecoder.allOf([
          JsonDecoder.object({ a: JsonDecoder.number() }).map(obj => [obj.a]),
          JsonDecoder.record(JsonDecoder.number())
        ]);
        expectOk(decoder.decode({ a: 1 }), { a: 1 });
      });

      it('replaces a nested array with the array of the later member', () => {
        const decoder = JsonDecoder.allOf([
          JsonDecoder.object({
            tags: JsonDecoder.array(JsonDecoder.string())
          }),
          JsonDecoder.object({
            tags: JsonDecoder.array(JsonDecoder.string()).map(tags =>
              tags.map(tag => tag.toUpperCase())
            )
          })
        ]);
        expectOk(decoder.decode({ tags: ['a', 'b'] }), {
          tags: ['A', 'B']
        });
      });
    });
  });

  // object
  describe('object', () => {
    type User = {
      firstname: string;
      lastname: string;
    };

    type Payment = {
      iban: string;
      valid: boolean;
      account_holder: User;
    };

    const userDecoder = JsonDecoder.object<User>({
      firstname: JsonDecoder.string(),
      lastname: JsonDecoder.string()
    });

    it('should decode a User', () => {
      const user = {
        firstname: 'John',
        lastname: 'Doe'
      };
      expectOk(userDecoder.decode(user), {
        firstname: 'John',
        lastname: 'Doe'
      });
    });

    const paymentDecoder = JsonDecoder.object<Payment>({
      iban: JsonDecoder.string(),
      valid: JsonDecoder.boolean(),
      account_holder: userDecoder
    });

    it('should decode a Payment (with a nested User)', () => {
      const payment = {
        iban: 'ES123456789',
        valid: true,
        account_holder: {
          firstname: 'John',
          lastname: 'Doe'
        }
      };
      expectOk(paymentDecoder.decode(payment), {
        iban: 'ES123456789',
        valid: true,
        account_holder: {
          firstname: 'John',
          lastname: 'Doe'
        }
      });
    });

    it('should not include properties that are not explicitly in the decoder', () => {
      const user = {
        firstname: 'John',
        lastname: 'Doe',
        extra: true
      };
      const res = userDecoder.decode(user);
      expect(res.ok).toBe(true);
      expect(res).not.toHaveProperty('value.extra');
      expectOk(userDecoder.decode(user), {
        firstname: 'John',
        lastname: 'Doe'
      });
      expectStandardOkWithValue(userDecoder['~standard'].validate(user), {
        firstname: 'John',
        lastname: 'Doe'
      });
    });

    it('should fail decoding when any inner decode decoder fails', () => {
      const user = {
        firstname: 2,
        lastname: true
      };
      expectErrWithIssues(userDecoder.decode(user), [
        { message: '2 is not a valid string', path: ['firstname'] },
        { message: 'true is not a valid string', path: ['lastname'] }
      ]);

      expectStandardErrWithIssues(
        userDecoder['~standard'].validate(user) as Result<User>,
        [
          { message: '2 is not a valid string', path: [{ key: 'firstname' }] },
          { message: 'true is not a valid string', path: [{ key: 'lastname' }] }
        ]
      );
    });

    it('should fail decoding when json is not an object', () => {
      expectErrWithIssues(userDecoder.decode(5), primitiveError(5, 'object'));
    });

    it('should fail decoding an array', () => {
      // Before #62, a `length` field read the length of the array and returned Ok.
      const lengthDecoder = JsonDecoder.object({
        length: JsonDecoder.number()
      });
      expectErrWithIssues(
        lengthDecoder.decode([1, 2]),
        primitiveError([1, 2], 'object')
      );
      expectErrWithIssues(userDecoder.decode([]), primitiveError([], 'object'));
    });

    it('should allow decoding from different keys', () => {
      const paymentDecoderFromDifferentKeys = JsonDecoder.object<Payment>({
        iban: { fromKey: 'the_iban', decoder: JsonDecoder.string() },
        valid: JsonDecoder.boolean(),
        account_holder: userDecoder
      });

      const the_payment = {
        the_iban: 'ES123456789',
        valid: true,
        account_holder: {
          firstname: 'John',
          lastname: 'Doe'
        }
      };
      expectOk(paymentDecoderFromDifferentKeys.decode(the_payment), {
        iban: 'ES123456789',
        valid: true,
        account_holder: {
          firstname: 'John',
          lastname: 'Doe'
        }
      });
    });

    describe('objectStrict', () => {
      const strictUserDecoder = JsonDecoder.objectStrict<User>({
        firstname: JsonDecoder.string(),
        lastname: JsonDecoder.string()
      });
      it('should succeed when object has exactly all keys', () => {
        const user = {
          firstname: 'John',
          lastname: 'Doe'
        };
        expectOk(strictUserDecoder.decode(user), {
          firstname: 'John',
          lastname: 'Doe'
        });
      });
      it('should allow decoding from different keys', () => {
        const paymentDecoderFromDifferentKeys =
          JsonDecoder.objectStrict<Payment>({
            iban: { fromKey: 'the_iban', decoder: JsonDecoder.string() },
            valid: JsonDecoder.boolean(),
            account_holder: userDecoder
          });

        const the_payment = {
          the_iban: 'ES123456789',
          valid: true,
          account_holder: {
            firstname: 'John',
            lastname: 'Doe'
          }
        };
        expectOk(paymentDecoderFromDifferentKeys.decode(the_payment), {
          iban: 'ES123456789',
          valid: true,
          account_holder: {
            firstname: 'John',
            lastname: 'Doe'
          }
        });
      });
      it('should fail when object has unknown keys', () => {
        const user = {
          firstname: 'John',
          lastname: 'Doe',
          email: 'doe@johndoe.com'
        };
        expectErrWithIssues(strictUserDecoder.decode(user), [
          {
            message: 'Unknown key "email" found in strict object',
            path: ['email']
          }
        ]);
      });
      it('should fail when any decoded key fails to decode', () => {
        const user = {
          firstname: 'John',
          lastname: undefined
        };
        expectErrWithIssues(strictUserDecoder.decode(user), [
          { message: 'undefined is not a valid string', path: ['lastname'] }
        ]);
      });
      it('should fail when the provided json is not an object', () => {
        expectErrWithIssues(
          strictUserDecoder.decode('hello'),
          primitiveError('hello', 'object')
        );
      });
      it('should fail when the provided json is an array', () => {
        expectErrWithIssues(
          JsonDecoder.objectStrict({}).decode([]),
          primitiveError([], 'object')
        );
        expectErrWithIssues(
          strictUserDecoder.decode([]),
          primitiveError([], 'object')
        );
      });
    });
  });

  // empty object
  describe('empty object', () => {
    it('should decode an empty object', () => {
      const json = {};
      expectOk(JsonDecoder.emptyObject().decode(json), {});
    });
    it('should fail to decode an object with properties', () => {
      const json = { a: 1 };
      expectErrWithIssues(
        JsonDecoder.emptyObject().decode(json),
        primitiveError(json, 'empty object')
      );
    });
    it('should fail to decode a non-object', () => {
      expectErrWithIssues(
        JsonDecoder.emptyObject().decode('hello'),
        primitiveError('hello', 'empty object')
      );
      expectErrWithIssues(
        JsonDecoder.emptyObject().decode(undefined),
        primitiveError(undefined, 'empty object')
      );
      expectErrWithIssues(
        JsonDecoder.emptyObject().decode(null),
        primitiveError(null, 'empty object')
      );
    });
    it('should fail to decode an empty array', () => {
      expectErrWithIssues(
        JsonDecoder.emptyObject().decode([]),
        primitiveError([], 'empty object')
      );
    });
  });

  // record
  describe('record (key / value pairs)', () => {
    type User = {
      firstname: string;
      lastname: string;
    };

    type GroupOfUsers = {
      [id: string]: User;
    };

    type Group = {
      id: number;
      users: GroupOfUsers;
    };

    const userDecoder = JsonDecoder.object<User>({
      firstname: JsonDecoder.string(),
      lastname: JsonDecoder.string()
    });
    const groupOfUsersDecoder = JsonDecoder.record<User>(userDecoder);
    const groupDecoder = JsonDecoder.object<Group>({
      id: JsonDecoder.number(),
      users: groupOfUsersDecoder
    });

    it('should decode a homogeneous record', () => {
      const group = {
        id: 2,
        users: {
          KJH764: {
            firstname: 'John',
            lastname: 'Johanson'
          },
          ASD345: {
            firstname: 'Peter',
            lastname: 'Peters'
          }
        }
      };

      expectOk(groupDecoder.decode(group), {
        id: 2,
        users: {
          KJH764: {
            firstname: 'John',
            lastname: 'Johanson'
          },
          ASD345: {
            firstname: 'Peter',
            lastname: 'Peters'
          }
        }
      });
    });

    it('should fail when the provided json is not a record', () => {
      expectErrWithIssues(
        JsonDecoder.record(JsonDecoder.number()).decode('hello'),
        primitiveError('hello', 'object')
      );
    });

    it('should fail when the provided json is an array', () => {
      expectErrWithIssues(
        JsonDecoder.record(JsonDecoder.number()).decode([1, 2]),
        primitiveError([1, 2], 'object')
      );
      expectErrWithIssues(
        groupOfUsersDecoder.decode([]),
        primitiveError([], 'object')
      );
    });

    it('should keep a "__proto__" key as data and not change the prototype', () => {
      // `JSON.parse` creates an own key. An object literal would set the prototype.
      const json = JSON.parse('{ "a": {}, "__proto__": { "isAdmin": true } }');
      const anyRecord = JsonDecoder.record(JsonDecoder.unknown());
      const decoders: Decoder<any>[] = [
        anyRecord,
        JsonDecoder.object({ ['__proto__']: JsonDecoder.unknown() }),
        JsonDecoder.objectStrict({
          a: JsonDecoder.unknown(),
          ['__proto__']: JsonDecoder.unknown()
        }),
        JsonDecoder.allOf([
          JsonDecoder.object({ a: JsonDecoder.unknown() }),
          anyRecord
        ])
      ];
      for (const decoder of decoders) {
        const value = decoder.parse(json);
        expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
        expect(value.isAdmin).toBe(undefined);
        expect(JSON.stringify(value)).toContain('"__proto__":{"isAdmin":true}');
      }
    });

    it('should fail to decode a primitive record with an invalid value', () => {
      expectErrWithIssues(
        JsonDecoder.record(JsonDecoder.number()).decode({
          a: 1,
          b: 2,
          c: null
        }),
        [{ message: 'null is not a valid number', path: ['c'] }]
      );
    });

    it('should fail to decode a record with a partial key/value pair object value', () => {
      const group = {
        id: 2,
        users: {
          KJH764: {
            firstname: 'John'
          },
          ASD345: {
            firstname: 'Peter',
            lastname: 'Peters'
          }
        }
      };

      expectErrWithIssues(groupDecoder.decode(group), [
        {
          message: 'missing key, expected string',
          path: ['users', 'KJH764', 'lastname']
        }
      ]);
    });
  });

  // array
  describe('array', () => {
    it('should decode an array of another realm', () => {
      const foreignArray = runInNewContext('[1, 2]');
      expect(foreignArray).not.toBeInstanceOf(Array);
      expectOk(
        JsonDecoder.array(JsonDecoder.number()).decode(foreignArray),
        [1, 2]
      );
      expectOk(
        JsonDecoder.tuple([JsonDecoder.number(), JsonDecoder.number()]).decode(
          foreignArray
        ),
        [1, 2]
      );
    });
    it('should decode a filled array', () => {
      expectOk(
        JsonDecoder.array<number>(JsonDecoder.number()).decode([1, 2, 3]),
        [1, 2, 3]
      );
    });
    it('should decode an object array', () => {
      type User = {
        firstname: string;
        lastname: string;
      };
      const userDecoder = JsonDecoder.object<User>({
        firstname: JsonDecoder.string(),
        lastname: JsonDecoder.string()
      });

      const users = [
        {
          firstname: 'John',
          lastname: 'Doe'
        },
        {
          firstname: 'David',
          lastname: 'Dow'
        }
      ];

      expectOk(
        JsonDecoder.array<User>(userDecoder).decode(users),
        users.slice()
      );
    });
    it('should decode an empty array', () => {
      expectOk(JsonDecoder.array<number>(JsonDecoder.number()).decode([]), []);
    });
    it('should fail to decode something other than an array', () => {
      expectErrWithIssues(
        JsonDecoder.array<number>(JsonDecoder.number()).decode('hola'),
        primitiveError('hola', 'array')
      );
    });
    it('should fail to decode null or undefined', () => {
      expectErrWithIssues(
        JsonDecoder.array<number>(JsonDecoder.number()).decode(null),
        primitiveError(null, 'array')
      );
      expectErrWithIssues(
        JsonDecoder.array<number>(JsonDecoder.number()).decode(undefined),
        primitiveError(undefined, 'array')
      );
    });
    it('should fail to decode a mixed array', () => {
      expectErrWithIssues(
        JsonDecoder.array<number>(JsonDecoder.number()).decode([1, '2']),
        [{ message: '"2" is not a valid number', path: [1] }]
      );
      expectErrWithIssues(
        JsonDecoder.array<number>(JsonDecoder.number()).decode(undefined),
        primitiveError(undefined, 'array')
      );
    });
  });

  // tuple
  describe('tuple', () => {
    it('no decoders returns empty tuple', () => {
      expectOk(JsonDecoder.tuple([]).decode([]), []);
    });
    it('should decode a [number, number] tuple', () => {
      const decoder: Decoder<[number, number]> = JsonDecoder.tuple([
        JsonDecoder.number(),
        JsonDecoder.number()
      ]);
      expectOk(decoder.decode([2, 3]), [2, 3]);
    });
    it('should decode a [number, string, number[]] tuple', () => {
      const decoder: Decoder<[number, string, number[]]> = JsonDecoder.tuple([
        JsonDecoder.number(),
        JsonDecoder.string(),
        JsonDecoder.array<number>(JsonDecoder.number())
      ]);
      expectOk(decoder.decode([2, 'foo', [3, 4, 5]]), [2, 'foo', [3, 4, 5]]);
    });
    it('should fail when the decoded value is not an array', () => {
      const decoder: Decoder<[number, string]> = JsonDecoder.tuple([
        JsonDecoder.number(),
        JsonDecoder.string()
      ]);
      expectErrWithIssues(
        decoder.decode('hello'),
        primitiveError('hello', 'tuple')
      );
    });
    it('should fail when ny of the tuplde items decoder fails', () => {
      const decoder: Decoder<[number, string]> = JsonDecoder.tuple([
        JsonDecoder.number(),
        JsonDecoder.string()
      ]);
      expectErrWithIssues(decoder.decode([1, 2]), [
        { message: '2 is not a valid string', path: [1] }
      ]);
    });
    it('should fail with a length mismatch error', () => {
      const decoder: Decoder<[number, number[]]> = JsonDecoder.tuple([
        JsonDecoder.number(),
        JsonDecoder.array<number>(JsonDecoder.number())
      ]);
      expectErrWithIssues(decoder.decode([2, 'foo', [3, 4, 5]]), [
        { message: 'tuple received 3 items but expected 2', path: [] }
      ]);
    });
  });

  // lazy
  describe('lazy (recursive decoders)', () => {
    type Node<a> = {
      value: a;
      children?: Node<a>[];
    };
    const treeDecoder: Decoder<Node<string>> = JsonDecoder.object<Node<string>>(
      {
        value: JsonDecoder.string(),
        children: JsonDecoder.oneOf<Node<string>[]>([
          JsonDecoder.lazy(() => JsonDecoder.array(treeDecoder)),
          JsonDecoder.undefinedValue().map(() => [])
        ])
      }
    );
    const json: Node<string> = {
      value: 'root',
      children: [
        { value: '1' },
        { value: '2', children: [{ value: '2.1' }, { value: '2.2' }] },
        {
          value: '3',
          children: [
            { value: '3.1', children: [] },
            { value: '3.2', children: [{ value: '3.2.1' }] }
          ]
        }
      ]
    };
    it('should decode a recursive tree data structure', () => {
      expectOk(treeDecoder.decode(json), {
        value: 'root',
        children: [
          { value: '1', children: [] },
          {
            value: '2',
            children: [
              { value: '2.1', children: [] },
              { value: '2.2', children: [] }
            ]
          },
          {
            value: '3',
            children: [
              { value: '3.1', children: [] },
              { value: '3.2', children: [{ value: '3.2.1', children: [] }] }
            ]
          }
        ]
      });
    });
    it('should fail to decode a recursive tree data structure if any of its nodes fails', () => {
      const json2 = {
        value: 'root',
        children: [
          { value: '1' },
          { value: '2', children: [{ value: '2.1' }, { value: '2.2' }] },
          {
            value: '3',
            children: [
              { children: [] }, // required `value` property is missing
              { value: '3.2', children: [{ value: '3.2.1' }] }
            ]
          }
        ]
      };
      expectErr(treeDecoder.decode(json2));
    });
    it('should fail to decode a recursive tree data structure if the value is null or undefined', () => {
      expectErrWithIssues(
        treeDecoder.decode(null),
        primitiveError(null, 'object')
      );
      expectErrWithIssues(
        treeDecoder.decode(undefined),
        primitiveError(undefined, 'object')
      );
    });
  });

  // constant
  describe('constant (always return the provided value)', () => {
    it('should decode always to a constant value', () => {
      expectOk(
        JsonDecoder.constant('constant value').decode(999),
        'constant value'
      );
    });
    it('should decode undefined to a constant value', () => {
      expectOk(
        JsonDecoder.constant('constant value').decode(undefined),
        'constant value'
      );
    });
    it('should decode null to a constant value', () => {
      expectOk(
        JsonDecoder.constant('constant value').decode(null),
        'constant value'
      );
    });
  });

  // literal
  describe('literal (only succeed decoding when json is exactly like the provided value)', () => {
    it('should decode only if json is exactly some given value', () => {
      expectOk(JsonDecoder.literal(3.1).decode(3.1), 3.1);
      expectOk(JsonDecoder.literal(null).decode(null), null);
      expectOk(JsonDecoder.literal(undefined).decode(undefined), undefined);
    });
    it('should fail to decode when json is not exactly the given value', () => {
      expectErrWithIssues(JsonDecoder.literal(3.1).decode(3), [
        { message: '3 is not exactly 3.1', path: [] }
      ]);
    });
  });

  // Mixed
  describe('complex combinations', () => {
    type User = {
      firstname: string;
      lastname: string;
    };

    type Payment = {
      iban: string;
      valid: boolean;
      account_holder?: User;
    };

    type Tracking = {
      uid: string;
      ga: string;
    };

    type Session = {
      id: string;
      name: User;
      payment: Payment;
      tracking: Tracking;
      addons: Array<string>;
    };

    const session_json: any = {
      id: 'xy-12345',
      name: {
        firstname: 'John',
        lastname: 'Doe'
      },
      payment: {
        iban: 'DE123456435343434343',
        valid: false
      },
      tracking: {
        uid: '3242314-jk4jle-3124324',
        ga: 'djsakdasjdkasdkaskdl'
      },
      addons: ['foo', 'bar']
    };

    const session_json2: any = {
      id: 'xy-12345',
      name: {
        firstname: 'John',
        lastname: 'Doe'
      },
      payment: {
        iban: 'DE123456435343434343',
        valid: false,
        account_holder: {
          firstname: 'Donald',
          lastname: 'Duck'
        }
      },
      tracking: {
        uid: '3242314-jk4jle-3124324',
        ga: 'djsakdasjdkasdkaskdl'
      },
      addons: ['foo', 'bar']
    };

    const session_json_invalid: any = {
      id: 'xy-12345',
      name: {
        firstname: 'John',
        lastname: 'Doe'
      },
      payment: {
        iban: 'DE123456435343434343',
        valid: false
      },
      tracking: {
        uid: '3242314-jk4jle-3124324',
        ga: 'djsakdasjdkasdkaskdl'
      },
      addons: ['foo', 'bar', true]
    };
    const userDecoder = JsonDecoder.object<User>({
      firstname: JsonDecoder.string(),
      lastname: JsonDecoder.string()
    });
    const decodeSession: Decoder<Session> = JsonDecoder.object<Session>({
      id: JsonDecoder.string(),
      name: userDecoder,
      payment: JsonDecoder.object<Payment>({
        iban: JsonDecoder.string(),
        valid: JsonDecoder.boolean(),
        account_holder: JsonDecoder.fallback<undefined | User>(
          JsonDecoder.object<User>({
            firstname: JsonDecoder.string(),
            lastname: JsonDecoder.string()
          }),
          undefined
        )
      }),
      tracking: JsonDecoder.object<Tracking>({
        uid: JsonDecoder.string(),
        ga: JsonDecoder.string()
      }),
      addons: JsonDecoder.array(JsonDecoder.string())
    });

    it('should work', () => {
      expect(decodeSession.decode(session_json).ok).toBe(true);
    });

    it('should work', () => {
      expect(decodeSession.decode(session_json2).ok).toBe(true);
    });

    it('should not work', () => {
      expectErr(decodeSession.decode(session_json_invalid));
    });
  });

  describe('Decoder<a>', () => {
    describe('parse', () => {
      const userDecoder = JsonDecoder.object({
        firstname: JsonDecoder.string(),
        lastname: JsonDecoder.string()
      });

      it('should fail if parsing a number with a string deocder', () => {
        expect(() => JsonDecoder.string().parse(123)).toThrowError(
          '123 is not a valid string'
        );
      });

      it('should parse a valid JSON string', () => {
        expect(
          userDecoder.parse({ firstname: 'John', lastname: 'Doe' })
        ).toEqual({
          firstname: 'John',
          lastname: 'Doe'
        });
      });

      it('should fail when decoded value does not match schema', () => {
        expect(() => userDecoder.parse({ firstname: 'John' })).toThrowError(
          'lastname: missing key, expected string'
        );
      });
    });

    describe('decodePromise', () => {
      it('should resolve when decoding succeeds', async () => {
        expect(await JsonDecoder.string().decodePromise('hola')).toEqual(
          'hola'
        );
      });
      it('should reject when decoding fails', () => {
        JsonDecoder.string()
          .decodePromise(2)
          .catch((error: Error) => {
            expect(error).toBeInstanceOf(Error);
            expect(error.message).toBe(primitiveError(2, 'string')[0].message);
            expectIssues(error.cause, primitiveError(2, 'string'));
          });
      });
    });

    describe('map', () => {
      it('should transform a string date into a Date', () => {
        const stringToDateDecoder = JsonDecoder.string().map(
          stringDate => new Date(stringDate)
        );
        expect(
          unwrap(stringToDateDecoder.decode('2018-12-21T18:22:25.490Z'))
        ).toBeInstanceOf(Date);
      });
      it('should keep transforming based on the previous transformation value', () => {
        const decoder = JsonDecoder.array(JsonDecoder.number())
          .map(arr => arr.slice(2))
          .map(arr => arr.slice(2))
          .map(arr => arr.slice(2));
        expectOk(decoder.decode([1, 2, 3, 4, 5, 6, 7, 8, 9]), [7, 8, 9]);
      });
    });

    describe('flatMap', () => {
      type SquareProps = { side: number };
      type RectangleProps = { width: number; height: number };
      type Shape<T> = {
        type: string;
        properties: T;
      };

      const squareDecoder = JsonDecoder.object<Shape<SquareProps>>({
        type: JsonDecoder.string(),
        properties: JsonDecoder.object({
          side: JsonDecoder.number()
        })
      });

      const rectangleDecoder = JsonDecoder.object<Shape<RectangleProps>>({
        type: JsonDecoder.string(),
        properties: JsonDecoder.object({
          width: JsonDecoder.number(),
          height: JsonDecoder.number()
        })
      });

      const shapeDecoder = JsonDecoder.object({
        type: JsonDecoder.string(),
        properties: JsonDecoder.unknown()
      }).flatMap(value => {
        switch (value.type) {
          case 'square':
            return squareDecoder;
          case 'rectangle':
            return rectangleDecoder;
          default:
            return JsonDecoder.fail<Shape<SquareProps | RectangleProps>>(
              `<Shape> does not support type "${value.type}"`
            );
        }
      });

      it('should chain Shape and Square decoders', () => {
        const square = {
          type: 'square',
          properties: {
            side: 5
          }
        };

        expectOk(shapeDecoder.decode(square), {
          type: 'square',
          properties: {
            side: 5
          }
        });
      });

      it('should chain Shape and Rectangle decoders', () => {
        const rect = {
          type: 'rectangle',
          properties: {
            width: 5,
            height: 3
          }
        };

        expectOk(shapeDecoder.decode(rect), {
          type: 'rectangle',
          properties: {
            width: 5,
            height: 3
          }
        });
      });

      it('should fail when Shape type is not supported', () => {
        const circle = {
          type: 'circle',
          properties: {
            radius: 10
          }
        };

        expectErrWithIssues(shapeDecoder.decode(circle), [
          { message: '<Shape> does not support type "circle"', path: [] }
        ]);
      });

      it('should fail when flatMap fails', () => {
        expectErrWithIssues(
          JsonDecoder.string()
            .flatMap(() => {
              return JsonDecoder.fail('Ouch!');
            })
            .decode(''),
          [{ message: 'Ouch!', path: [] }]
        );
      });

      it('should chain decoders based on previous value', () => {
        const hasLength = (len: number) => (json: any[]) =>
          new Decoder(_ => {
            if ((json as any[]).length === len) {
              return ok<any[]>(json);
            } else {
              return err<any[]>([
                JsonDecoder.customIssue(
                  `Array length is not ${len}, is ${json.length}`
                )
              ]);
            }
          });
        const decoder = JsonDecoder.array(JsonDecoder.number())
          .map(arr => arr.slice(2))
          .flatMap(hasLength(8))
          .map(arr => arr.slice(2))
          .flatMap(hasLength(6))
          .map(arr => arr.slice(2))
          .flatMap(hasLength(4));
        expectOk(
          decoder.decode([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
          [7, 8, 9, 10]
        );
      });

      it('should chain age decoder', () => {
        const adultDecoder = JsonDecoder.number().flatMap(age =>
          age >= 18
            ? JsonDecoder.constant(age)
            : JsonDecoder.fail(`Age ${age} is less than 18`)
        );
        expectOk(adultDecoder.decode(18), 18);
        expectErrWithIssues(adultDecoder.decode(17), [
          { message: 'Age 17 is less than 18', path: [] }
        ]);
      });
    });
  });

  // type checker tests
  describe('FromDecoder<D>', () => {
    it('should infer the primitive types', () => {
      type Str = FromDecoder<ReturnType<typeof JsonDecoder.string>>;
      type StrTest = Expect<Equal<Str, string>>;

      type Num = FromDecoder<ReturnType<typeof JsonDecoder.number>>;
      type NumTest = Expect<Equal<Num, number>>;

      type Bool = FromDecoder<ReturnType<typeof JsonDecoder.boolean>>;
      type BoolTest = Expect<Equal<Bool, boolean>>;

      expect(true).eql(true);
    });

    it('should infer object', () => {
      const userDecoder = JsonDecoder.object({
        name: JsonDecoder.string(),
        age: JsonDecoder.number()
      });
      type User = FromDecoder<typeof userDecoder>;
      type UserTest = Expect<Equal<User, { name: string; age: number }>>;

      expect(true).eql(true);
    });
  });

  describe('StandardSchemaV1', () => {
    async function standardValidate<T extends StandardSchemaV1>(
      schema: T,
      input: StandardSchemaV1.InferInput<T>
    ): Promise<StandardSchemaV1.InferOutput<T>> {
      let result = schema['~standard'].validate(input);
      if (result instanceof Promise) result = await result;

      // if the `issues` field exists, the validation failed
      if (result.issues) {
        throw new Error(JSON.stringify(result.issues, null, 2));
      }

      return result.value;
    }

    it('should integrate with standard schema', async () => {
      const res = await standardValidate(JsonDecoder.string(), 'hello');
      type TestType = Expect<Equal<typeof res, string>>;
      expect(res).equal('hello');
    });
  });

  describe('readme examples', () => {
    type User = {
      firstname: string;
      lastname: string;
    };

    const userDecoder = JsonDecoder.object<User>({
      firstname: JsonDecoder.string(),
      lastname: JsonDecoder.string()
    });

    it('should succeed', async () => {
      const jsonObjectOk = {
        firstname: 'Damien',
        lastname: 'Jurado'
      };
      await expect(userDecoder.decodePromise(jsonObjectOk)).resolves.toEqual({
        firstname: 'Damien',
        lastname: 'Jurado'
      });
    });

    it('should fail', async () => {
      const jsonObjectKo = {
        firstname: 'Erik',
        lastname: null
      };
      await expect(userDecoder.decodePromise(jsonObjectKo)).rejects.toThrow();
    });
  });
});

// -- Type-level testing

export type Expect<T extends true> = T;
export type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2
    ? true
    : false;
