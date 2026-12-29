/* eslint-disable @typescript-eslint/no-unused-vars */
import { inspect } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { $JsonDecoderErrors, FromDecoder, JsonDecoder } from './json-decoder';
import { Err, err, Ok, ok, Result } from './result';
import type { StandardSchemaV1 } from './standard-schema-v1';

// Test utils
const expectOkWithValue = <a>(result: Result<a>, expectedValue: a) => {
  expect(result).toBeInstanceOf(Ok);
  expect(result).toEqual(ok(expectedValue));
};
const expectStandardOkWithValue = <a>(
  result: StandardSchemaV1.Result<a> | Promise<StandardSchemaV1.Result<a>>,
  expectedValue: a
) => expect(result).toEqual({ value: expectedValue });
const expectErr = <a>(result: Result<a>) => expect(result).toBeInstanceOf(Err);
const expectErrWithMsg = <a>(result: Result<a>, expectedErrorMsg: string) => {
  expect(result).toBeInstanceOf(Err);
  expect(result).toEqual(err(expectedErrorMsg));
};
const expectStandardErrWithMsg = <a>(
  result: StandardSchemaV1.Result<a> | Promise<StandardSchemaV1.Result<a>>,
  expectedErrorMsg: string
) => expect(result).toEqual({ issues: [{ message: expectedErrorMsg }] });

// Tests
describe('json-decoder', () => {
  // string
  describe('string', () => {
    const tag = 'string';
    it('should decode a string', () => {
      expectOkWithValue(JsonDecoder.string.decode('hi'), 'hi');
    });
    it('should decode an empty string', () => {
      expectOkWithValue(JsonDecoder.string.decode(''), '');
    });
    it('should fail if not a string', () => {
      expectErrWithMsg(
        JsonDecoder.string.decode(true),
        $JsonDecoderErrors.primitiveError(true, tag)
      );
      expectErrWithMsg(
        JsonDecoder.string.decode(undefined),
        $JsonDecoderErrors.primitiveError(undefined, tag)
      );
      expectErrWithMsg(
        JsonDecoder.string.decode(null),
        $JsonDecoderErrors.primitiveError(null, tag)
      );
    });
  });

  // number
  describe('number', () => {
    const tag = 'number';
    it('should decode a number', () => {
      expectOkWithValue(JsonDecoder.number.decode(33), 33);
      expectOkWithValue(JsonDecoder.number.decode(3.3), 3.3);
    });
    it('should fail if not a number', () => {
      expectErrWithMsg(
        JsonDecoder.number.decode('33'),
        $JsonDecoderErrors.primitiveError('33', tag)
      );
      expectErrWithMsg(
        JsonDecoder.number.decode(null),
        $JsonDecoderErrors.primitiveError(null, tag)
      );
      expectErrWithMsg(
        JsonDecoder.number.decode(undefined),
        $JsonDecoderErrors.primitiveError(undefined, tag)
      );
    });
  });

  // boolean
  describe('boolean', () => {
    const tag = 'boolean';
    it('should decode a boolean', () => {
      expectOkWithValue(JsonDecoder.boolean.decode(true), true);
      expectOkWithValue(JsonDecoder.boolean.decode(false), false);
    });
    it('should fail if not a boolean', () => {
      expectErrWithMsg(
        JsonDecoder.boolean.decode('1'),
        $JsonDecoderErrors.primitiveError('1', tag)
      );
      expectErrWithMsg(
        JsonDecoder.boolean.decode(null),
        $JsonDecoderErrors.primitiveError(null, tag)
      );
      expectErrWithMsg(
        JsonDecoder.boolean.decode(undefined),
        $JsonDecoderErrors.primitiveError(undefined, tag)
      );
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
      expectOkWithValue(
        JsonDecoder.enumeration<IntEnum>(IntEnum, 'IntEnum').decode(1),
        IntEnum.B /* 1 */
      );
      expectOkWithValue(
        JsonDecoder.enumeration<OddlyOrderedIntEnum>(
          OddlyOrderedIntEnum,
          'OddlyOrderedIntEnum'
        ).decode(-3),
        OddlyOrderedIntEnum.C /* -3 */
      );
      expectOkWithValue(
        JsonDecoder.enumeration<OddlyOrderedIntEnum>(
          OddlyOrderedIntEnum,
          'OddlyOrderedIntEnum'
        ).decode(0),
        OddlyOrderedIntEnum.D /* 0 */
      );
      expectOkWithValue(
        JsonDecoder.enumeration<HeterogeneousEnum>(
          HeterogeneousEnum,
          'HeterogeneousEnum'
        ).decode(2),
        HeterogeneousEnum.Y /* 2 */
      );
      expectOkWithValue(
        JsonDecoder.enumeration<HeterogeneousEnum>(
          HeterogeneousEnum,
          'HeterogeneousEnum'
        ).decode('foo'),
        HeterogeneousEnum.Z /* 'foo' */
      );
    });
    it('should fail when the value is not in the enum', () => {
      expectErrWithMsg(
        JsonDecoder.enumeration<IntEnum>(IntEnum, 'IntEnum').decode(3),
        $JsonDecoderErrors.enumValueError('IntEnum', 3)
      );
      expectErrWithMsg(
        JsonDecoder.enumeration<IntEnum>(
          OddlyOrderedIntEnum,
          'OddlyOrderedIntEnum'
        ).decode(3),
        $JsonDecoderErrors.enumValueError('OddlyOrderedIntEnum', 3)
      );
      expectErrWithMsg(
        JsonDecoder.enumeration<HeterogeneousEnum>(
          HeterogeneousEnum,
          'HeterogeneousEnum'
        ).decode(0),
        $JsonDecoderErrors.enumValueError('HeterogeneousEnum', 0)
      );
    });
  });

  // failover
  describe('failover (on failure provide a default value)', () => {
    it('should decode a value when value is provided', () => {
      expectOkWithValue(
        JsonDecoder.failover('', JsonDecoder.string).decode('algo'),
        'algo'
      );
    });
    it('should return the failoverValue when value is not provided', () => {
      expectOkWithValue(
        JsonDecoder.failover('failover value', JsonDecoder.string).decode(44),
        'failover value'
      );
      expectOkWithValue(
        JsonDecoder.failover(2.1, JsonDecoder.number).decode(null),
        2.1
      );
      expectOkWithValue(
        JsonDecoder.failover(false, JsonDecoder.boolean).decode(undefined),
        false
      );
    });
  });

  // succeed
  describe('succeed', () => {
    it('should accept any value', () => {
      type SomeData = {
        name: string;
        meta: any;
      };
      const someDataDecoder = JsonDecoder.object<SomeData>(
        { name: JsonDecoder.string, meta: JsonDecoder.succeed },
        'SomeData'
      );
      const data = {
        name: 'John',
        meta: {
          some: 'data'
        }
      };
      expectOkWithValue(someDataDecoder.decode(data), {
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

    const userDecoder = JsonDecoder.object<User>(
      {
        firstname: JsonDecoder.string,
        lastname: JsonDecoder.string,
        email: JsonDecoder.optional(JsonDecoder.string)
      },
      'User'
    );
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

    it('should decode a null value', () => {
      expectOkWithValue(
        JsonDecoder.optional(userDecoder).decode(null),
        undefined
      );
    });

    it('should decode an undefined value', () => {
      expectOkWithValue(
        JsonDecoder.optional(userDecoder).decode(undefined),
        undefined
      );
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
    const nullableStringDecoder = JsonDecoder.nullable(JsonDecoder.string);

    it('should decode a null value', () => {
      expectOkWithValue(nullableStringDecoder.decode(null), null);
    });

    it('should decode an actual value', () => {
      expectOkWithValue(nullableStringDecoder.decode('a string'), 'a string');
    });

    it('should fail on undefined value', () => {
      const expectedErrorResult = JsonDecoder.string.decode(undefined);
      const result = nullableStringDecoder.decode(undefined);

      expect(result).toEqual(expectedErrorResult);
    });

    it('should fail with message from wrapped decoder when unable to decode object', () => {
      const expectedErrorResult = JsonDecoder.string.decode(1);
      const result = nullableStringDecoder.decode(1);

      expect(result).toEqual(expectedErrorResult);
    });
  });

  // oneOf
  describe('oneOf (union types)', () => {
    it('should pick the number decoder', () => {
      expectOkWithValue(
        JsonDecoder.oneOf<string | number>(
          [JsonDecoder.string, JsonDecoder.number],
          'string | number'
        ).decode(1),
        1
      );
    });
    it('should pick the string decoder', () => {
      expectOkWithValue(
        JsonDecoder.oneOf<string | number>(
          [JsonDecoder.string, JsonDecoder.number],
          'string | number'
        ).decode('hola'),
        'hola'
      );
    });
    it('should fail when no matching decoders are found', () => {
      expectErrWithMsg(
        JsonDecoder.oneOf<string | number>(
          [JsonDecoder.string, JsonDecoder.number],
          'string | number'
        ).decode(true),
        $JsonDecoderErrors.oneOfError('string | number', true)
      );
    });
  });

  // allOf
  describe('allOf', () => {
    it('should be equivalent to the string decoder', () => {
      expectOkWithValue(
        JsonDecoder.allOf(JsonDecoder.string).decode('hola'),
        'hola'
      );
    });
    it('should return output from the last decoder', () => {
      expectOkWithValue(
        JsonDecoder.allOf(
          JsonDecoder.string,
          JsonDecoder.failover(10, JsonDecoder.number)
        ).decode('hola'),
        10
      );
    });
    it('should fail if the first decoder fails', () => {
      expectErrWithMsg(
        JsonDecoder.allOf(JsonDecoder.string, JsonDecoder.number).decode(10),
        $JsonDecoderErrors.primitiveError(10, 'string')
      );
    });
    it('should fail if the last decoder fails', () => {
      expectErrWithMsg(
        JsonDecoder.allOf(JsonDecoder.string, JsonDecoder.number).decode('10'),
        $JsonDecoderErrors.primitiveError('10', 'number')
      );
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

    const userDecoder = JsonDecoder.object<User>(
      {
        firstname: JsonDecoder.string,
        lastname: JsonDecoder.string
      },
      'User'
    );

    it('should decode a User', () => {
      const user = {
        firstname: 'John',
        lastname: 'Doe'
      };
      expectOkWithValue(userDecoder.decode(user), {
        firstname: 'John',
        lastname: 'Doe'
      });
    });

    const paymentDecoder = JsonDecoder.object<Payment>(
      {
        iban: JsonDecoder.string,
        valid: JsonDecoder.boolean,
        account_holder: userDecoder
      },
      'Payment'
    );

    it('should decode a Payment (with a nested User)', () => {
      const payment = {
        iban: 'ES123456789',
        valid: true,
        account_holder: {
          firstname: 'John',
          lastname: 'Doe'
        }
      };
      expectOkWithValue(paymentDecoder.decode(payment), {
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
      expect(res).toBeInstanceOf(Ok);
      expect(res).not.toHaveProperty('value.extra');
      expectOkWithValue(userDecoder.decode(user), {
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
      expectErrWithMsg(
        userDecoder.decode(user),
        $JsonDecoderErrors.objectError(
          'User',
          'firstname',
          $JsonDecoderErrors.primitiveError(2, 'string')
        )
      );

      expectStandardErrWithMsg(
        userDecoder['~standard'].validate(user),
        $JsonDecoderErrors.objectError(
          'User',
          'firstname',
          $JsonDecoderErrors.primitiveError(2, 'string')
        )
      );
    });

    it('should fail decoding when json is not an object', () => {
      expectErrWithMsg(
        userDecoder.decode(5),
        $JsonDecoderErrors.primitiveError(5, 'User')
      );
    });

    describe('with JSON key mappings', () => {
      const userDecoderWithKeyMap = JsonDecoder.object<User>(
        {
          firstname: JsonDecoder.string,
          lastname: JsonDecoder.string
        },
        'User',
        {
          firstname: 'fName',
          lastname: 'lName'
        }
      );
      it('should decode a User object with JSON key mappings', () => {
        const json = {
          fName: 'John',
          lName: 'Doe'
        };
        expectOkWithValue(userDecoderWithKeyMap.decode(json), {
          firstname: 'John',
          lastname: 'Doe'
        });
      });
      it('should fail to denode a User object with JSON key mappings any of its decoders fails', () => {
        const json = {
          fName: 5,
          lName: 'Doe'
        };

        expectErrWithMsg(
          userDecoderWithKeyMap.decode(json),
          $JsonDecoderErrors.objectJsonKeyError(
            'User',
            'firstname',
            'fName',
            $JsonDecoderErrors.primitiveError(5, 'string')
          )
        );
      });
    });

    describe('objectStrict', () => {
      const strictUserDecoder = JsonDecoder.objectStrict<User>(
        {
          firstname: JsonDecoder.string,
          lastname: JsonDecoder.string
        },
        'User'
      );
      it('should succeed when object has exactly all keys', () => {
        const user = {
          firstname: 'John',
          lastname: 'Doe'
        };
        expectOkWithValue(strictUserDecoder.decode(user), {
          firstname: 'John',
          lastname: 'Doe'
        });
      });
      it('should fail when object has unknown keys', () => {
        const user = {
          firstname: 'John',
          lastname: 'Doe',
          email: 'doe@johndoe.com'
        };
        expectErrWithMsg(
          strictUserDecoder.decode(user),
          $JsonDecoderErrors.objectStrictUnknownKeyError('User', 'email')
        );
      });
    });
  });

  // empty object
  describe('empty object', () => {
    it('should decode an empty object', () => {
      const json = {};
      expectOkWithValue(JsonDecoder.emptyObject.decode(json), {});
    });
    it('should fail to decode an object with properties', () => {
      const json = { a: 1 };
      expectErrWithMsg(
        JsonDecoder.emptyObject.decode(json),
        $JsonDecoderErrors.primitiveError(json, 'empty object')
      );
    });
    it('should fail to decode a non-object', () => {
      expectErrWithMsg(
        JsonDecoder.emptyObject.decode('hello'),
        $JsonDecoderErrors.primitiveError('hello', 'empty object')
      );
      expectErrWithMsg(
        JsonDecoder.emptyObject.decode(undefined),
        $JsonDecoderErrors.primitiveError(undefined, 'empty object')
      );
      expectErrWithMsg(
        JsonDecoder.emptyObject.decode(null),
        $JsonDecoderErrors.primitiveError(null, 'empty object')
      );
    });
  });

  // dictionary
  describe('dictionary (key / value pairs)', () => {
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

    const userDecoder = JsonDecoder.object<User>(
      {
        firstname: JsonDecoder.string,
        lastname: JsonDecoder.string
      },
      'User'
    );
    const groupOfUsersDecoder = JsonDecoder.dictionary<User>(
      userDecoder,
      'Dict<User>'
    );
    const groupDecoder = JsonDecoder.object<Group>(
      {
        id: JsonDecoder.number,
        users: groupOfUsersDecoder
      },
      'Group'
    );

    it('should decode a homogeneous dictionary', () => {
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

      expectOkWithValue(groupDecoder.decode(group), {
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

    it('should fail to decode a primitive dictionary with an invalid value', () => {
      expectErrWithMsg(
        JsonDecoder.dictionary(JsonDecoder.number, 'Dict<number>').decode({
          a: 1,
          b: 2,
          c: null
        }),
        $JsonDecoderErrors.dictionaryError(
          'Dict<number>',
          'c',
          $JsonDecoderErrors.primitiveError(null, 'number')
        )
      );
    });

    it('should fail to decode a dictionary with a partial key/value pair object value', () => {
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

      expectErrWithMsg(
        groupDecoder.decode(group),
        $JsonDecoderErrors.objectError(
          'Group',
          'users',
          $JsonDecoderErrors.dictionaryError(
            'Dict<User>',
            'KJH764',
            $JsonDecoderErrors.objectError(
              'User',
              'lastname',
              $JsonDecoderErrors.primitiveError(undefined, 'string')
            )
          )
        )
      );
    });
  });

  // array
  describe('array', () => {
    it('should decode a filled array', () => {
      expectOkWithValue(
        JsonDecoder.array<number>(JsonDecoder.number, 'number[]').decode([
          1, 2, 3
        ]),
        [1, 2, 3]
      );
    });
    it('should decode an object array', () => {
      type User = {
        firstname: string;
        lastname: string;
      };
      const userDecoder = JsonDecoder.object<User>(
        {
          firstname: JsonDecoder.string,
          lastname: JsonDecoder.string
        },
        'User'
      );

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

      expectOkWithValue(
        JsonDecoder.array<User>(userDecoder, 'User[]').decode(users),
        users.slice()
      );
    });
    it('should decode an empty array', () => {
      expectOkWithValue(
        JsonDecoder.array<number>(JsonDecoder.number, 'number[]').decode([]),
        []
      );
    });
    it('should fail to decode something other than an array', () => {
      expectErrWithMsg(
        JsonDecoder.array<number>(JsonDecoder.number, 'number[]').decode(
          'hola'
        ),
        $JsonDecoderErrors.primitiveError('hola', 'array')
      );
    });
    it('should fail to decode null or undefined', () => {
      expectErrWithMsg(
        JsonDecoder.array<number>(JsonDecoder.number, 'number[]').decode(null),
        $JsonDecoderErrors.primitiveError(null, 'array')
      );
      expectErrWithMsg(
        JsonDecoder.array<number>(JsonDecoder.number, 'number[]').decode(
          undefined
        ),
        $JsonDecoderErrors.primitiveError(undefined, 'array')
      );
    });
    it('should fail to decode a mixed array', () => {
      expectErrWithMsg(
        JsonDecoder.array<number>(JsonDecoder.number, 'number[]').decode([
          1,
          '2'
        ]),
        $JsonDecoderErrors.arrayError(
          'number[]',
          1,
          $JsonDecoderErrors.primitiveError('2', 'number')
        )
      );
      expectErrWithMsg(
        JsonDecoder.array<number>(JsonDecoder.number, 'number[]').decode(
          undefined
        ),
        $JsonDecoderErrors.primitiveError(undefined, 'array')
      );
    });
  });

  // tuple
  describe('tuple', () => {
    it('no decoders returns empty tuple', () => {
      expectOkWithValue(JsonDecoder.tuple([], '[]').decode([]), []);
    });
    it('should decode a [number, number] tuple', () => {
      const decoder: JsonDecoder.Decoder<[number, number]> = JsonDecoder.tuple(
        [JsonDecoder.number, JsonDecoder.number],
        '[number, number]'
      );
      expectOkWithValue(decoder.decode([2, 3]), [2, 3]);
    });
    it('should decode a [number, string, number[]] tuple', () => {
      const decoder: JsonDecoder.Decoder<[number, string, number[]]> =
        JsonDecoder.tuple(
          [
            JsonDecoder.number,
            JsonDecoder.string,
            JsonDecoder.array<number>(JsonDecoder.number, 'number[]')
          ],
          '[number, string, number[]]'
        );
      expectOkWithValue(decoder.decode([2, 'foo', [3, 4, 5]]), [
        2,
        'foo',
        [3, 4, 5]
      ]);
    });
    it('should decode throw a length mismatch error', () => {
      const decoder: JsonDecoder.Decoder<[number, number[]]> =
        JsonDecoder.tuple(
          [
            JsonDecoder.number,
            JsonDecoder.array<number>(JsonDecoder.number, 'number[]')
          ],
          '[number, number[]]'
        );
      expectErrWithMsg(
        decoder.decode([2, 'foo', [3, 4, 5]]),
        $JsonDecoderErrors.tupleLengthMismatchError(
          '[number, number[]]',
          [0, 1, 2],
          [0, 1]
        )
      );
    });
  });

  // lazy
  describe('lazy (recursive decoders)', () => {
    type Node<a> = {
      value: a;
      children?: Node<a>[];
    };
    const treeDecoder: JsonDecoder.Decoder<Node<string>> = JsonDecoder.object<
      Node<string>
    >(
      {
        value: JsonDecoder.string,
        children: JsonDecoder.oneOf<Node<string>[]>(
          [
            JsonDecoder.lazy(() => JsonDecoder.array(treeDecoder, 'Node<a>[]')),
            JsonDecoder.isUndefined([])
          ],
          'Node<string>[] | isUndefined'
        )
      },
      'Node<string>'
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
      expectOkWithValue(treeDecoder.decode(json), {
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
      expectErrWithMsg(
        treeDecoder.decode(null),
        $JsonDecoderErrors.primitiveError(null, 'Node<string>')
      );
      expectErrWithMsg(
        treeDecoder.decode(undefined),
        $JsonDecoderErrors.primitiveError(undefined, 'Node<string>')
      );
    });
  });

  // isNull
  describe('isNull (only allow null values to succeed decoding)', () => {
    it('should decode a null value into a default value', () => {
      expectOkWithValue(
        JsonDecoder.isNull('default value').decode(null),
        'default value'
      );
    });
    it('should fail to decode a non null value', () => {
      expectErrWithMsg(
        JsonDecoder.isNull('default value').decode('hola'),
        $JsonDecoderErrors.nullError('hola')
      );
    });
  });

  // isUndefined
  describe('isUndefined (only allow undefined values to succeed decoding)', () => {
    it('should decode an undefined value into a default value', () => {
      expectOkWithValue(
        JsonDecoder.isUndefined('default value').decode(undefined),
        'default value'
      );
    });
    it('should fail to decode a non undefined value', () => {
      expectErrWithMsg(
        JsonDecoder.isUndefined('default value').decode('hola'),
        $JsonDecoderErrors.undefinedError('hola')
      );
    });
  });

  // constant
  describe('constant (always return the provided value)', () => {
    it('should decode always to a constant value', () => {
      expectOkWithValue(
        JsonDecoder.constant('constant value').decode(999),
        'constant value'
      );
    });
    it('should decode undefined to a constant value', () => {
      expectOkWithValue(
        JsonDecoder.constant('constant value').decode(undefined),
        'constant value'
      );
    });
    it('should decode null to a constant value', () => {
      expectOkWithValue(
        JsonDecoder.constant('constant value').decode(null),
        'constant value'
      );
    });
  });

  // isExactly
  describe('isExactly (only succeed decoding when json is exactly like the provided value)', () => {
    it('should decode only if json is exactly some given value', () => {
      expectOkWithValue(JsonDecoder.isExactly(3.1).decode(3.1), 3.1);
      expectOkWithValue(JsonDecoder.isExactly(null).decode(null), null);
      expectOkWithValue(
        JsonDecoder.isExactly(undefined).decode(undefined),
        undefined
      );
    });
    it('should fail to decode when json is not exactly the given value', () => {
      expectErrWithMsg(
        JsonDecoder.isExactly(3.1).decode(3),
        $JsonDecoderErrors.exactlyError(3, 3.1)
      );
    });
  });

  // combine
  describe('combine', () => {
    type WithName = { name: string };
    type WithAge = { age: number };

    const nameDecoder = JsonDecoder.object<WithName>(
      { name: JsonDecoder.string },
      'WithName'
    );

    const ageDecoder = JsonDecoder.object<WithAge>(
      { age: JsonDecoder.number },
      'WithAge'
    );

    const combinedDecoder = JsonDecoder.combine(nameDecoder, ageDecoder);

    it('creates decoder that succeeds when both decoders succeed', () => {
      const data = { name: 'Alice', age: 30 };
      expectOkWithValue(combinedDecoder.decode(data), data);
    });

    it('creates decoder that fails when at least of of the decoders failed', () => {
      expectErrWithMsg(
        combinedDecoder.decode({ age: 30 }),
        `<WithName> decoder failed at key "name" with error: undefined is not a valid string`
      );

      expectErrWithMsg(
        combinedDecoder.decode({ name: 'Alice' }),
        `<WithAge> decoder failed at key "age" with error: undefined is not a valid number`
      );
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
    const userDecoder = JsonDecoder.object<User>(
      {
        firstname: JsonDecoder.string,
        lastname: JsonDecoder.string
      },
      'User'
    );
    const decodeSession: JsonDecoder.Decoder<Session> =
      JsonDecoder.object<Session>(
        {
          id: JsonDecoder.string,
          name: userDecoder,
          payment: JsonDecoder.object<Payment>(
            {
              iban: JsonDecoder.string,
              valid: JsonDecoder.boolean,
              account_holder: JsonDecoder.failover<undefined | User>(
                undefined,
                JsonDecoder.object<User>(
                  {
                    firstname: JsonDecoder.string,
                    lastname: JsonDecoder.string
                  },
                  'User'
                )
              )
            },
            'Payment'
          ),
          tracking: JsonDecoder.object<Tracking>(
            {
              uid: JsonDecoder.string,
              ga: JsonDecoder.string
            },
            'Tracking'
          ),
          addons: JsonDecoder.array(JsonDecoder.string, 'string[]')
        },
        'Session'
      );

    it('should work', () => {
      expect(decodeSession.decode(session_json)).toBeInstanceOf(Ok);
    });

    it('should work', () => {
      expect(decodeSession.decode(session_json2)).toBeInstanceOf(Ok);
    });

    it('should not work', () => {
      expect(decodeSession.decode(session_json_invalid)).toBeInstanceOf(Err);
    });
  });

  describe('Decoder<a>', () => {
    describe('fold', () => {
      it('should take the onErr() route when the decoder fails', () => {
        const numberToStringWithDefault = JsonDecoder.number.fold(
          (value: number) => value.toString(16),
          () => '0',
          false
        );
        expect(numberToStringWithDefault).toEqual('0');
      });
      it('should take the onOk() route when the decoder succeeds', () => {
        const stringToNumber = JsonDecoder.string.fold(
          (value: string) => parseInt(value, 10),
          () => 0,
          '000000000001'
        );
        expect(stringToNumber).toEqual(1);
      });
    });

    describe('decodeToPromise', () => {
      it('should resolve when decoding succeeds', async () => {
        expect(await JsonDecoder.string.decodeToPromise('hola')).toEqual(
          'hola'
        );
      });
      it('should reject when decoding fails', () => {
        JsonDecoder.string.decodeToPromise(2).catch(error => {
          expect(error).toEqual($JsonDecoderErrors.primitiveError(2, 'string'));
        });
      });
    });

    describe('map', () => {
      it('should transform a string date into a Date', () => {
        const stringToDateDecoder = JsonDecoder.string.map(
          stringDate => new Date(stringDate)
        );
        expect(
          (stringToDateDecoder.decode('2018-12-21T18:22:25.490Z') as Ok<Date>)
            .value
        ).toBeInstanceOf(Date);
      });
      it('should keep transforming based on the previous transformation value', () => {
        const decoder = JsonDecoder.array(JsonDecoder.number, 'latLang')
          .map(arr => arr.slice(2))
          .map(arr => arr.slice(2))
          .map(arr => arr.slice(2));
        expectOkWithValue(
          decoder.decode([1, 2, 3, 4, 5, 6, 7, 8, 9]),
          [7, 8, 9]
        );
      });
    });

    describe('chain', () => {
      type SquareProps = { side: number };
      type RectangleProps = { width: number; height: number };
      type Shape<T> = {
        type: string;
        properties: T;
      };

      const squareDecoder = JsonDecoder.object<Shape<SquareProps>>(
        {
          type: JsonDecoder.string,
          properties: JsonDecoder.object(
            {
              side: JsonDecoder.number
            },
            'SquareProps'
          )
        },
        'Square'
      );

      const rectangleDecoder = JsonDecoder.object<Shape<RectangleProps>>(
        {
          type: JsonDecoder.string,
          properties: JsonDecoder.object(
            {
              width: JsonDecoder.number,
              height: JsonDecoder.number
            },
            'RectangleProps'
          )
        },
        'Square'
      );

      const shapeDecoder = JsonDecoder.object<
        Shape<SquareProps | RectangleProps>
      >(
        {
          type: JsonDecoder.string,
          properties: JsonDecoder.succeed
        },
        'Shape'
      ).chain(value => {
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

        expectOkWithValue(shapeDecoder.decode(square), {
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

        expectOkWithValue(shapeDecoder.decode(rect), {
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

        expectErrWithMsg(
          shapeDecoder.decode(circle),
          `<Shape> does not support type "circle"`
        );
      });

      it('should chain decoders based on previous value', () => {
        const hasLength = (len: number) => (json: any[]) =>
          new JsonDecoder.Decoder(_ => {
            if ((json as any[]).length === len) {
              return ok<any[]>(json);
            } else {
              return err<any[]>(
                `Array length is not ${len}, is ${json.length}`
              );
            }
          });
        const decoder = JsonDecoder.array(JsonDecoder.number, 'latLang')
          .map(arr => arr.slice(2))
          .chain(hasLength(8))
          .map(arr => arr.slice(2))
          .chain(hasLength(6))
          .map(arr => arr.slice(2))
          .chain(hasLength(4));
        expectOkWithValue(
          decoder.decode([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
          [7, 8, 9, 10]
        );
      });

      it('should chain age decoder', () => {
        const adultDecoder = JsonDecoder.number.chain(age =>
          age >= 18
            ? JsonDecoder.succeed
            : JsonDecoder.fail(`Age ${age} is less than 18`)
        );
        expectOkWithValue(adultDecoder.decode(18), 18);
        expectErrWithMsg(adultDecoder.decode(17), 'Age 17 is less than 18');
      });
    });

    describe('mapError', () => {
      const numberWithMapErrorToNull = JsonDecoder.number.mapError(() => null);
      const numberWithMapErrorToErrorMessage = JsonDecoder.number.mapError(
        error => error
      );

      it('should decode successfully', () => {
        expectOkWithValue(numberWithMapErrorToNull.decode(9), 9);
      });

      it('should transform the value when decoding fails', () => {
        expectOkWithValue(
          numberWithMapErrorToNull.decode('not a number'),
          null
        );
      });

      it('should provide the callback function with the error message', () => {
        expectOkWithValue(
          numberWithMapErrorToErrorMessage.decode('not a number'),
          '"not a number" is not a valid number'
        );
      });
    });
  });

  // error rendering
  describe('values that cannot be rendered in the error', () => {
    enum Color {
      Red = 'red'
    }
    const colorDecoder = JsonDecoder.enumeration<Color>(Color, 'Color');
    const colorError =
      '<Color> decoder failed at value "object" which is not in the enum';
    const noStringConversion = JSON.parse('{ "toString": null }');

    const nestedArray = JSON.parse('['.repeat(100_000) + ']'.repeat(100_000));
    const circular: any = {};
    circular.self = circular;

    it('should fail when enumeration cannot convert the value to a string', () => {
      const inputs = [
        '{ "toString": null }',
        '{ "toString": null, "valueOf": null }',
        '{ "toString": 1, "valueOf": {} }',
        '[{ "toString": null }]',
        '[1, [{ "toString": null }]]'
      ];
      for (const input of inputs) {
        expectErrWithMsg(colorDecoder.decode(JSON.parse(input)), colorError);
      }
      expectErrWithMsg(colorDecoder.decode(nestedArray), colorError);
    });

    it('should keep the error of enumeration for other objects and arrays', () => {
      const texts: Array<[string, string]> = [
        ['{}', '[object Object]'],
        ['{ "valueOf": null }', '[object Object]'],
        ['["green", [1, null]]', 'green,1,'],
        ['null', 'null']
      ];
      for (const [input, text] of texts) {
        expectErrWithMsg(
          colorDecoder.decode(JSON.parse(input)),
          `<Color> decoder failed at value "${text}" which is not in the enum`
        );
      }
    });

    it('should fail when the value is nested too deeply for JSON.stringify', () => {
      const result = JsonDecoder.string.decode(nestedArray);
      // `JSON.stringify` throws for this input in Node.js 24, but not in Node.js 26.
      expect(result.isOk() ? '' : result.error).toMatch(
        /^(object|\[+\]+) is not a valid string$/
      );
    });

    it('should fail in every decoder when JSON.stringify throws', () => {
      const { succeed } = JsonDecoder;
      const decoders: Array<[JsonDecoder.Decoder<any>, string]> = [
        [JsonDecoder.string, 'object is not a valid string'],
        [JsonDecoder.number, 'object is not a valid number'],
        [JsonDecoder.boolean, 'object is not a valid boolean'],
        [JsonDecoder.emptyObject, 'object is not a valid empty object'],
        [JsonDecoder.array(succeed, 'A'), 'object is not a valid array'],
        [JsonDecoder.tuple([succeed], 'T'), 'object is not a valid array'],
        [JsonDecoder.isNull(0), 'object is not null'],
        [JsonDecoder.isUndefined(0), 'object is not undefined'],
        [JsonDecoder.isExactly(1), 'object is not exactly 1'],
        [
          JsonDecoder.oneOf<any>([JsonDecoder.string], 'O'),
          "<O> decoder failed because object can't be decoded with any of the provided oneOf decoders"
        ]
      ];
      for (const [decoder, message] of decoders) {
        expectErrWithMsg(decoder.decode(circular), message);
      }
      expectErrWithMsg(
        JsonDecoder.isExactly(circular).decode(1),
        '1 is not exactly object'
      );
    });

    it('should recover from the error in decoders that wrap another decoder', () => {
      expectOkWithValue(
        JsonDecoder.failover(Color.Red, colorDecoder).decode(
          noStringConversion
        ),
        Color.Red
      );
      expectOkWithValue(
        JsonDecoder.oneOf<any>(
          [colorDecoder, JsonDecoder.succeed],
          'Color | any'
        ).decode(noStringConversion),
        noStringConversion
      );
      expectOkWithValue(
        colorDecoder.mapError(error => error).decode(noStringConversion) as any,
        colorError
      );
      expectOkWithValue(
        JsonDecoder.failover('', JsonDecoder.string).decode(nestedArray),
        ''
      );
    });

    it('should report the error in decoders that contain another decoder', () => {
      const json = JSON.parse('{ "color": { "toString": null } }');
      const fields = { color: colorDecoder };
      expectErrWithMsg(
        JsonDecoder.object(fields, 'Car').decode(json),
        `<Car> decoder failed at key "color" with error: ${colorError}`
      );
      expectErrWithMsg(
        JsonDecoder.objectStrict(fields, 'Car').decode(json),
        `<Car> decoder failed at key "color" with error: ${colorError}`
      );
      expectErrWithMsg(
        JsonDecoder.dictionary(colorDecoder, 'Colors').decode(json),
        `<Colors> dictionary decoder failed at key "color" with error: ${colorError}`
      );
      expectErrWithMsg(
        JsonDecoder.array(colorDecoder, 'Colors').decode([json.color]),
        `<Colors> decoder failed at index "0" with error: ${colorError}`
      );
      expectErrWithMsg(
        JsonDecoder.combine(JsonDecoder.object(fields, 'Car')).decode(json),
        `<Car> decoder failed at key "color" with error: ${colorError}`
      );
    });

    it('should report the error in fold, decodeToPromise and validate', async () => {
      expect(
        colorDecoder.fold<string>(
          color => color,
          error => error,
          noStringConversion
        )
      ).toBe(colorError);
      await expect(
        colorDecoder.decodeToPromise(noStringConversion)
      ).rejects.toBe(colorError);
      expectStandardErrWithMsg(
        colorDecoder['~standard'].validate(noStringConversion),
        colorError
      );
      expectStandardErrWithMsg(
        colorDecoder['~standard'].validate(nestedArray),
        colorError
      );
    });
  });

  // error texts that no code reads
  describe('the error text of a decoder inside another decoder', () => {
    const { array, combine, dictionary, failover, lazy } = JsonDecoder;
    const { number, object, oneOf, string, succeed } = JsonDecoder;
    type AnyDecoder = JsonDecoder.Decoder<any>;

    const countTexts = (decode: () => unknown): number => {
      const stringify = vi.spyOn(JSON, 'stringify');
      try {
        decode();
        return stringify.mock.calls.length;
      } finally {
        stringify.mockRestore();
      }
    };

    // The JSON text of one level is `open`, the text of the next level, and `close`.
    type Level = {
      open: string;
      close: string;
      decoder: (self: AnyDecoder) => AnyDecoder;
    };
    const arrayLevel = (decoder: Level['decoder']): Level => ({
      open: '[',
      close: ']',
      decoder
    });
    const objectLevel = (decoder: Level['decoder']): Level => ({
      open: '{"a":',
      close: '}',
      decoder
    });
    const recursiveLevels: Array<[string, Level]> = [
      ['array', arrayLevel(self => array(self, 'A'))],
      ['tuple', arrayLevel(self => JsonDecoder.tuple([self], 'T'))],
      ['dictionary', objectLevel(self => dictionary(self, 'D'))],
      ['object', objectLevel(self => object({ a: self }, 'X'))],
      [
        'object with a key map',
        objectLevel(self => object<any>({ b: self }, 'X', { b: 'a' }))
      ],
      [
        'objectStrict',
        objectLevel(self => JsonDecoder.objectStrict({ a: self }, 'X'))
      ],
      ['optional', arrayLevel(self => array(JsonDecoder.optional(self), 'A'))],
      ['nullable', arrayLevel(self => array(JsonDecoder.nullable(self), 'A'))],
      ['map', arrayLevel(self => array(self, 'A').map(value => value))],
      ['chain', arrayLevel(self => array(self, 'A').chain(() => succeed))],
      [
        'the decoder that chain returns',
        arrayLevel(self => succeed.chain(() => array(self, 'A')))
      ],
      [
        'allOf',
        arrayLevel(self => JsonDecoder.allOf(succeed, array(self, 'A')))
      ],
      ['combine', objectLevel(self => combine(object({ a: self }, 'X')))]
    ];

    for (const [name, level] of recursiveLevels) {
      const decoder: AnyDecoder = lazy(() =>
        oneOf<any>([string, level.decoder(decoder)], 'O')
      );
      const nest = (value: string) =>
        JSON.parse(level.open.repeat(100) + value + level.close.repeat(100));

      it(`should not be created for valid data in a recursive oneOf with ${name}`, () => {
        const json = nest('"x"');
        expect(countTexts(() => decoder.decode(json))).toBe(0);
        expect(decoder.decode(json).isOk()).toBe(true);
      });

      it(`should be created once for rejected data in a recursive oneOf with ${name}`, () => {
        const json = nest('1');
        expect(countTexts(() => decoder.decode(json))).toBe(1);
        expectErrWithMsg(
          decoder.decode(json),
          $JsonDecoderErrors.oneOfError('O', json)
        );
      });
    }

    it('should not be created when failover returns the default value', () => {
      const decoder: AnyDecoder = lazy(() =>
        array(failover<any>('default', oneOf<any>([string, decoder], 'O')), 'A')
      );
      const json = JSON.parse('['.repeat(100) + '1' + ']'.repeat(100));
      expect(countTexts(() => decoder.decode(json))).toBe(0);
      expect(JSON.stringify(decoder.decode(json))).toBe(
        `{"value":${'['.repeat(100)}"default"${']'.repeat(100)}}`
      );
    });

    it('should not be created when oneOf rejects an enumeration', () => {
      const toString = vi.fn(() => 'x');
      const color = JsonDecoder.enumeration<string>({ Red: 'red' }, 'Color');
      oneOf<any>([color, succeed], 'O').decode({ toString });
      expect(toString).not.toHaveBeenCalled();
    });

    it('should be created once for rejected data when each level contains a decoder of the user', () => {
      const custom = new JsonDecoder.Decoder(json => {
        const result = string.decode(json);
        return result.isOk() ? ok(result.value) : err('not used');
      });
      for (const id of [custom, string.mapError(() => 'not used')]) {
        const decoder: AnyDecoder = lazy(() =>
          oneOf<any>([string, object({ id, a: decoder }, 'Node')], 'Tree')
        );
        const json = JSON.parse(
          '{"id":"x","a":'.repeat(100) + '1' + '}'.repeat(100)
        );
        expect(countTexts(() => decoder.decode(json))).toBe(1);
      }
    });

    it('should contain every position when only the innermost decoder fails', () => {
      const fields = { a: array(dictionary(number, 'D'), 'A') };
      const json = JSON.parse('{ "a": [{}, { "b": [2] }] }');
      const inner =
        '<A> decoder failed at index "1" with error: ' +
        '<D> dictionary decoder failed at key "b" with error: [2] is not a valid number';
      const message = `<X> decoder failed at key "a" with error: ${inner}`;
      expectErrWithMsg(object(fields, 'X').decode(json), message);
      expectErrWithMsg(
        JsonDecoder.objectStrict(fields, 'X').decode(json),
        message
      );
      expectErrWithMsg(combine(object(fields, 'X')).decode(json), message);
      expectErrWithMsg(
        object({ b: fields.a }, 'X', { b: 'a' }).decode(json),
        `<X> decoder failed at key "b" (mapped from the JSON key "a") with error: ${inner}`
      );
    });

    it('should not change when the input changes after decode', () => {
      const json = JSON.parse('[1]');
      const result = string.decode(json);
      json.push(2);
      expectErrWithMsg(result, '[1] is not a valid string');
    });

    describe('when code of the user reads it in an alternative of oneOf', () => {
      const json = JSON.parse('[{ "a": 1 }]');
      const decoder = array(dictionary(string, 'D'), 'A');
      const message =
        '<A> decoder failed at index "0" with error: ' +
        '<D> dictionary decoder failed at key "a" with error: 1 is not a valid string';
      const decodeInOneOf = (alternative: AnyDecoder) =>
        oneOf<any>([string, alternative], 'O').decode(json);

      it('should be complete in mapError', () => {
        expectOkWithValue(
          decodeInOneOf(decoder.mapError(error => error)),
          message
        );
        expectOkWithValue(
          decodeInOneOf(
            decoder
              .map(value => value)
              .chain(() => succeed)
              .mapError(error => error)
          ),
          message
        );
      });

      it('should be complete in fold', () => {
        const custom = new JsonDecoder.Decoder(value =>
          decoder.fold<Result<any>>(
            () => err('not used'),
            error => ok(error),
            value
          )
        );
        expectOkWithValue(decodeInOneOf(custom), message);
      });

      it('should be complete in the function of chain', () => {
        const chained = succeed.chain(value =>
          JsonDecoder.constant(decoder.decode(value))
        );
        expectOkWithValue(decodeInOneOf(chained), err(message));
      });

      it('should be complete in validate', () => {
        const custom = new JsonDecoder.Decoder(value =>
          ok(decoder['~standard'].validate(value))
        );
        expectOkWithValue(decodeInOneOf(custom), {
          issues: [{ message }]
        });
      });

      it('should be complete when a custom decoder reads the error of a decode call', () => {
        const custom = new JsonDecoder.Decoder(value => {
          const result = decoder.decode(value);
          return ok(result.isOk() ? 'not used' : result.error);
        });
        expectOkWithValue(decodeInOneOf(custom), message);
      });

      it('should be complete when it is read after oneOf has found a match', () => {
        const results: Result<any>[] = [];
        const errors: string[] = [];
        const custom = new JsonDecoder.Decoder<any>(value => {
          results.push(decoder.decode(value));
          return results[0];
        });
        const result = oneOf<any>(
          [custom, decoder.mapError(error => errors.push(error))],
          'O'
        ).decode(json);
        expectOkWithValue(result, 1);
        expectErrWithMsg(results[0], message);
        expect(errors).toEqual([message]);
      });

      it('should be a plain string property in the result of a direct decode call', () => {
        const results: Result<any>[] = [decoder.decode(json)];
        const custom = new JsonDecoder.Decoder(value => {
          results.push(decoder.decode(value));
          return results[1];
        });
        decodeInOneOf(custom);
        expect(results.length).toBe(2);
        for (const result of results) {
          expect(result).toStrictEqual(new Err(message));
          expect(Object.getOwnPropertyDescriptors(result)).toEqual(
            Object.getOwnPropertyDescriptors(new Err(message))
          );
          expect(Object.keys(result)).toEqual(['error']);
          expect(JSON.stringify(result)).toBe(
            JSON.stringify({ error: message })
          );
          expect({ ...result }).toEqual({ error: message });
          expect(structuredClone(result)).toEqual({ error: message });
          expect(inspect(result)).toBe(inspect(new Err(message)));
        }
      });
    });

    it('should be complete after a decoder in oneOf has thrown an exception', () => {
      const throws = succeed.map(() => {
        throw new Error('failure');
      });
      const decoder = oneOf<any>([string, array(throws, 'A')], 'O');
      expect(() => decoder.decode([1])).toThrow('failure');
      expectErrWithMsg(string.decode([1]), '[1] is not a valid string');

      // The user can also catch the exception while `oneOf` still runs.
      const errors: string[] = [];
      const custom = new JsonDecoder.Decoder<any>(json => {
        try {
          return decoder.decode(json);
        } catch (error) {
          return number.mapError(text => errors.push(text)).decode(json);
        }
      });
      const outer = array(oneOf<any>([number, custom], 'Outer'), 'B');
      expectOkWithValue(outer.decode([[1], [2]]), [1, 2]);
      expect(errors).toEqual([
        '[1] is not a valid number',
        '[2] is not a valid number'
      ]);
      expectErrWithMsg(
        array(combine(throws), 'C').decode([1]),
        '<C> decoder failed at index "0" with error: Error: failure'
      );
    });

    it('should not prevent the call of a decode method that the user replaced', () => {
      class UpperCaseError extends JsonDecoder.Decoder<string> {
        decode(json: any): Result<string> {
          const result = super.decode(json);
          return result.isOk() ? result : err(result.error.toUpperCase());
        }
      }
      const decoder = new UpperCaseError(json => string.decode(json));
      expectErrWithMsg(
        array(decoder, 'A').decode([1]),
        '<A> decoder failed at index "0" with error: 1 IS NOT A VALID STRING'
      );
    });

    it('should not change an error that is not created by the library', () => {
      const failure = new Error('failure');
      const throws = succeed.map(() => {
        throw failure;
      });
      expect(combine(throws).decode(1)).toEqual(err(failure as any));
      expect(combine(JsonDecoder.fail('text')).decode(1)).toEqual(err('text'));
      expect(
        JsonDecoder.fail(failure as any)
          .map(value => value)
          .decode(1)
      ).toEqual(err(failure as any));
    });
  });

  // `__proto__` keys
  describe('a "__proto__" key', () => {
    // `JSON.parse` creates an own key. An object literal would set the prototype.
    const json = JSON.parse('{ "a": {}, "__proto__": { "isAdmin": true } }');
    const anyDictionary = JsonDecoder.dictionary(JsonDecoder.succeed, 'Dict');
    const fields = {
      a: JsonDecoder.succeed,
      ['__proto__']: JsonDecoder.succeed
    };
    const objectDecoders: Array<[string, JsonDecoder.Decoder<any>]> = [
      ['object', JsonDecoder.object(fields, 'Obj')],
      [
        'object with a key map',
        JsonDecoder.object<any>(fields, 'Obj', { ['__proto__']: '__proto__' })
      ],
      ['objectStrict', JsonDecoder.objectStrict(fields, 'Obj')]
    ];
    const dictionaryDecoders: Array<[string, JsonDecoder.Decoder<any>]> = [
      ['dictionary', anyDictionary],
      [
        'combine with dictionaries',
        JsonDecoder.combine(anyDictionary, anyDictionary)
      ],
      [
        'allOf with dictionaries',
        JsonDecoder.allOf(anyDictionary, anyDictionary)
      ]
    ];

    const expectValue = (value: any, keys: string[], text: string) => {
      expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
      expect(value.isAdmin).toBe(undefined);
      expect(Object.keys(value)).toEqual(keys);
      expect(JSON.stringify(value)).toBe(text);
    };

    const expectEveryResult = async (
      decoder: JsonDecoder.Decoder<any>,
      keys: string[],
      text: string
    ) => {
      const result = decoder.decode(json);
      expectValue(result.isOk() && result.value, keys, text);
      expectValue(await decoder.decodeToPromise(json), keys, text);
      expectValue(
        decoder.fold(
          value => value,
          error => error,
          json
        ),
        keys,
        text
      );
      const standardResult = await decoder['~standard'].validate(json);
      expectValue(
        'value' in standardResult && standardResult.value,
        keys,
        text
      );
    };

    for (const [name, decoder] of objectDecoders) {
      it(`should be a normal key in the result of ${name} when the decoder declares it`, async () => {
        await expectEveryResult(
          decoder,
          ['a', '__proto__'],
          '{"a":{},"__proto__":{"isAdmin":true}}'
        );
      });
    }

    for (const [name, decoder] of dictionaryDecoders) {
      it(`should not be in the result of ${name}`, async () => {
        await expectEveryResult(decoder, ['a'], '{"a":{}}');
      });
    }

    it('should not be in the result of dictionary when its value is a primitive', () => {
      for (const value of ['2', '"x"', 'true', 'null']) {
        const result = anyDictionary.decode(
          JSON.parse(`{ "a": 1, "__proto__": ${value} }`)
        );
        expectValue(result.isOk() && result.value, ['a'], '{"a":1}');
      }
    });

    it('should make dictionary fail when its value is not valid', () => {
      expectErrWithMsg(
        JsonDecoder.dictionary(JsonDecoder.number, 'Dict').decode(
          JSON.parse('{ "a": 1, "__proto__": "x" }')
        ),
        '<Dict> dictionary decoder failed at key "__proto__" with error: "x" is not a valid number'
      );
    });

    it('should not change Object.prototype in a deep merge of a dictionary result', () => {
      const mergeWithoutCheck = (target: any, source: any) => {
        for (const key in source) {
          if (source[key] !== null && typeof source[key] === 'object') {
            target[key] = mergeWithoutCheck(target[key] || {}, source[key]);
          } else {
            target[key] = source[key];
          }
        }
        return target;
      };
      const result = anyDictionary.decode(json);
      try {
        const merged = mergeWithoutCheck({}, result.isOk() && result.value);
        expect(Object.keys(merged)).toEqual(['a']);
        expect(({} as any).isAdmin).toBe(undefined);
      } finally {
        delete (Object.prototype as any).isAdmin;
      }
    });
  });

  // type checker tests
  describe('FromDecoder<D>', () => {
    it('should infer the primitive types', () => {
      type Str = FromDecoder<typeof JsonDecoder.string>;
      type StrTest = Expect<Equal<Str, string>>;

      type Num = FromDecoder<typeof JsonDecoder.number>;
      type NumTest = Expect<Equal<Num, number>>;

      type Bool = FromDecoder<typeof JsonDecoder.boolean>;
      type BoolTest = Expect<Equal<Bool, boolean>>;

      expect(true).eql(true);
    });

    it('should infer object', () => {
      const userDecoder = JsonDecoder.object(
        {
          name: JsonDecoder.string,
          age: JsonDecoder.number
        },
        'User'
      );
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
      const res = await standardValidate(JsonDecoder.string, 'hello');
      type TestType = Expect<Equal<typeof res, string>>;
      expect(res).equal('hello');
    });
  });

  describe('readme examples', () => {
    type User = {
      firstname: string;
      lastname: string;
    };

    const userDecoder = JsonDecoder.object<User>(
      {
        firstname: JsonDecoder.string,
        lastname: JsonDecoder.string
      },
      'User'
    );

    it('should succeed', async () => {
      const jsonObjectOk = {
        firstname: 'Damien',
        lastname: 'Jurado'
      };
      await expect(userDecoder.decodeToPromise(jsonObjectOk)).resolves.toEqual({
        firstname: 'Damien',
        lastname: 'Jurado'
      });
    });

    it('should fail', async () => {
      const jsonObjectKo = {
        firstname: 'Erik',
        lastname: null
      };
      await expect(userDecoder.decodeToPromise(jsonObjectKo)).rejects.toThrow();
    });
  });
});

// -- Type-level testing

export type Expect<T extends true> = T;
export type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2
    ? true
    : false;
