import { describe, expect, it } from 'vitest';
import * as JsonDecoder from './index';
import * as Mini from './mini';
import {
  expectErrWithIssues,
  expectIssues,
  expectOk
} from '../test/assert-result';

// Mirrors assets/documents/v5-migration.md. Each `describe` is one section of the guide.

describe('v5-migration -- decode() no longer throws on unusual input', () => {
  it('returns an Err for a BigInt', () => {
    expectErrWithIssues(JsonDecoder.string().decode(10n), [
      { message: '10n is not a valid string', path: [] }
    ]);
  });

  it('lets an exception from a map callback reach the caller', () => {
    const decoder = JsonDecoder.string().map(text => JSON.parse(text));
    expect(() => decoder.decode('{')).toThrow(SyntaxError);
  });
});

describe('v5-migration -- rejected values are rendered differently', () => {
  const renderedValueOf = (value: unknown) => {
    const result = JsonDecoder.boolean().decode(value);
    return result.ok
      ? undefined
      : result.issues[0].message.replace(' is not a valid boolean', '');
  };

  it('renders the values of the table in the guide', () => {
    expect(renderedValueOf(NaN)).toBe('NaN');
    expect(renderedValueOf(Infinity)).toBe('Infinity');
    expect(renderedValueOf(Symbol('id'))).toBe('Symbol(id)');
    expect(renderedValueOf(() => 1)).toBe('function');
  });

  it('cuts a rendered value at 100 characters', () => {
    expect(renderedValueOf('a'.repeat(500))).toBe(`"${'a'.repeat(99)}...`);
  });

  it('escapes an unknown key in objectStrict', () => {
    expectErrWithIssues(JsonDecoder.objectStrict({}).decode({ 'a"b': 1 }), [
      { message: 'Unknown key "a\\"b" found in strict object', path: ['a"b'] }
    ]);
  });

  it('has a new text for an absent key, an enum value and a oneOf', () => {
    const decoder = JsonDecoder.object({
      name: JsonDecoder.string(),
      color: JsonDecoder.enumeration({ Red: 'red', Blue: 'blue' }),
      product: JsonDecoder.oneOf([JsonDecoder.string(), JsonDecoder.object({})])
    });
    expectErrWithIssues(decoder.decode({ color: 'green', product: 5 }), [
      { message: 'missing key, expected string', path: ['name'] },
      {
        message: 'must be one of "red", "blue", but got "green"',
        path: ['color']
      },
      {
        message:
          'no alternative matched (5 is not a valid string or 5 is not a valid object)',
        path: ['product']
      }
    ]);
  });
});

describe('v5-migration -- discriminatedUnion rejects an object or array tag', () => {
  it('rejects an array that contains a valid tag', () => {
    const shapeDecoder = JsonDecoder.discriminatedUnion('kind', {
      circle: JsonDecoder.object({ radius: JsonDecoder.number() })
    });
    expectErrWithIssues(shapeDecoder.decode({ kind: ['circle'], radius: 5 }), [
      {
        message: '"kind" must be one of "circle", but got ["circle"]',
        path: ['kind']
      }
    ]);
  });
});

describe('v5-migration -- issues have a code', () => {
  it('reports code, expected and received', () => {
    const result = JsonDecoder.string().decode(5);
    expect(result.ok ? [] : result.issues).toStrictEqual([
      {
        code: 'invalid_type',
        message: '5 is not a valid string',
        path: [],
        expected: 'string',
        received: 5
      }
    ]);
  });

  it('customIssue() creates an issue for err()', () => {
    const nameDecoder = new JsonDecoder.Decoder<string>(() =>
      JsonDecoder.err([
        JsonDecoder.customIssue('Expected a string', ['user', 'name'])
      ])
    );
    expectErrWithIssues(nameDecoder.decode(1), [
      { code: 'custom', message: 'Expected a string', path: ['user', 'name'] }
    ]);
  });

  it('selected fields can be serialized when received cannot', () => {
    const result = JsonDecoder.string().decode(10n);
    const issues = result.ok ? [] : result.issues;
    expect(() => JSON.stringify(issues)).toThrow(TypeError);
    const safeIssues = issues.map(({ code, path, expected }) => ({
      code,
      path,
      expected
    }));
    expect(JSON.parse(JSON.stringify(safeIssues))).toEqual(safeIssues);
  });

  it('oneOf() reports one issue with the failures in alternatives', () => {
    const idDecoder = JsonDecoder.oneOf([
      JsonDecoder.string(),
      JsonDecoder.object({ id: JsonDecoder.string() })
    ]);
    const orderDecoder = JsonDecoder.object({ product: idDecoder });
    expectErrWithIssues(orderDecoder.decode({ product: { id: 5 } }), [
      {
        code: 'no_match',
        message:
          'no alternative matched ({"id":5} is not a valid string; id: 5 is not a valid string)',
        path: ['product'],
        alternatives: [
          expect.objectContaining({
            message: '{"id":5} is not a valid string',
            path: []
          }),
          expect.objectContaining({
            message: '5 is not a valid string',
            path: ['id']
          })
        ]
      }
    ]);
  });
});

describe('v5-migration -- objectStrict adds the unknown key to the path', () => {
  it('reports the key as the last segment', () => {
    const decoder = JsonDecoder.objectStrict({ id: JsonDecoder.number() });
    expectErrWithIssues(decoder.decode({ id: 1, extra: true }), [
      {
        code: 'unknown_key',
        message: 'Unknown key "extra" found in strict object',
        path: ['extra']
      }
    ]);
  });
});

describe('v5-migration -- a Result is a plain object, not a class', () => {
  const { err, mapOk, ok } = JsonDecoder;
  const userDecoder = JsonDecoder.object({ email: JsonDecoder.string() });

  it('decode() returns a plain object with ok', () => {
    expect(userDecoder.decode({ email: 'a@b.c' })).toStrictEqual({
      ok: true,
      value: { email: 'a@b.c' }
    });
    expect(userDecoder.decode({ email: 1 })).toStrictEqual({
      ok: false,
      issues: [
        {
          code: 'invalid_type',
          message: '1 is not a valid string',
          path: ['email'],
          expected: 'string',
          received: 1
        }
      ]
    });
  });

  it('mapOk() replaces the map() method of a result', () => {
    const email = mapOk(
      userDecoder.decode({ email: 'a@b.c' }),
      user => user.email
    );
    expect(email).toEqual(ok('a@b.c'));
  });

  // The v5 helpers of the guide, unchanged.
  const expectOk = <T>(result: JsonDecoder.Result<T>, expected: T) => {
    expect(result).toEqual(ok(expected));
  };
  const expectErr = <T>(
    result: JsonDecoder.Result<T>,
    issues: Partial<JsonDecoder.DecodingIssue>[]
  ) => {
    expect(result).toMatchObject({ ok: false, issues });
  };

  it('the test helpers accept the expected result', () => {
    expectOk(JsonDecoder.string().decode('a'), 'a');
    expectErr(JsonDecoder.string().decode(1), [{ code: 'invalid_type' }]);
  });

  it('the test helpers reject the other case', () => {
    const failed = err<undefined>([JsonDecoder.customIssue('Wrong')]);
    expect(() => expectOk(failed, undefined)).toThrow();
    expect(() => expectErr(ok(undefined), [])).toThrow();
    expect(() => expectErr(failed, [])).toThrow();
  });
});

describe('v5-migration -- parse() and decodePromise() produce a DecodingError', () => {
  const userDecoder = JsonDecoder.object({ email: JsonDecoder.string() });
  const json = { email: 1 };

  const errorOf = (run: () => unknown): unknown => {
    try {
      run();
    } catch (error) {
      return error;
    }
    return undefined;
  };

  it('parse() throws it, and decodePromise() rejects with it', async () => {
    expect(() => userDecoder.parse(json)).toThrow(JsonDecoder.DecodingError);
    await expect(userDecoder.decodePromise(json)).rejects.toBeInstanceOf(
      JsonDecoder.DecodingError
    );
  });

  it('code that reads the v4 error still works', () => {
    const error = errorOf(() => userDecoder.parse(json)) as Error;
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('email: 1 is not a valid string');
    expectIssues(error.cause, [
      { message: '1 is not a valid string', path: ['email'] }
    ]);
  });

  it('the name, the text and the stack start with DecodingError', () => {
    const error = errorOf(() => userDecoder.parse(json)) as Error;
    const text = 'DecodingError: email: 1 is not a valid string';
    expect(error.name).toBe('DecodingError');
    expect(String(error)).toBe(text);
    expect(error.stack?.split('\n')[0]).toBe(text);
  });

  it('formatIssues() returns the message of the error', () => {
    const result = userDecoder.decode(json);
    const error = errorOf(() => userDecoder.parse(json)) as Error;
    expect(result.ok ? '' : JsonDecoder.formatIssues(result.issues)).toBe(
      error.message
    );
  });
});

describe('v5-migration -- object decoders reject built-in types and read only own keys', () => {
  const { number, object, record, string } = JsonDecoder;

  it('rejects a Map, and accepts it after a conversion', () => {
    const map = new Map([['a', 1]]);
    expectErrWithIssues(record(number()).decode(map), [
      { message: '[object Map] is not a valid object', path: [] }
    ]);
    expectOk(record(number()).decode(Object.fromEntries(map)), { a: 1 });
  });

  it('does not read a getter that a class declares', () => {
    class Row {
      firstName = 'Marty';
      get name() {
        return this.firstName;
      }
    }
    const row = new Row();
    const nameDecoder = object({ name: string() });
    expectErrWithIssues(nameDecoder.decode(row), [
      { message: 'missing key, expected string', path: ['name'] }
    ]);
    expectOk(nameDecoder.decode({ name: row.name }), { name: 'Marty' });
  });
});

describe('v5-migration -- number() rejects NaN and Infinity', () => {
  it('rejects them, also when they come from JSON text', () => {
    expectErrWithIssues(JsonDecoder.number().decode(NaN), [
      { message: 'NaN is not a valid number', path: [] }
    ]);
    expectErrWithIssues(JsonDecoder.number().decode(JSON.parse('1e999')), [
      { message: 'Infinity is not a valid number', path: [] }
    ]);
  });

  it('the decoder of the guide accepts them', () => {
    const anyNumberDecoder = new JsonDecoder.Decoder<number>(json =>
      typeof json === 'number'
        ? JsonDecoder.ok(json)
        : JsonDecoder.err([JsonDecoder.customIssue('Expected a number')])
    );
    expectOk(anyNumberDecoder.decode(NaN), NaN);
    expectOk(anyNumberDecoder.decode(Infinity), Infinity);
    expectErrWithIssues(anyNumberDecoder.decode('1'), [
      { message: 'Expected a number', path: [] }
    ]);
  });
});

describe('v5-migration -- enumeration() rejects the names of a numeric enum', () => {
  enum Priority {
    Low = 1,
    High = 2
  }

  it('accepts a value and rejects a name', () => {
    const priorityDecoder = JsonDecoder.enumeration(Priority);
    expectOk(priorityDecoder.decode(1), Priority.Low);
    expectErrWithIssues(priorityDecoder.decode('Low'), [
      { message: 'must be one of 1, 2, but got "Low"', path: [] }
    ]);
  });

  it('the decoder of the guide converts a name to its value', () => {
    const priorityNameDecoder = JsonDecoder.enumeration({
      Low: 'Low',
      High: 'High'
    }).map(name => Priority[name]);
    expectOk(priorityNameDecoder.decode('Low'), Priority.Low);
    expectErrWithIssues(priorityNameDecoder.decode(1), [
      { message: 'must be one of "Low", "High", but got 1', path: [] }
    ]);
  });
});

// The three inputs of the table are covered in object-input.spec.ts and ts-data-json.spec.ts.
describe('v5-migration -- input that v4 decoded incorrectly', () => {
  it('a copy with spread keeps a "__proto__" key, and Object.assign does not', () => {
    const json = JSON.parse('{ "__proto__": { "isAdmin": true } }');
    const result = JsonDecoder.record(JsonDecoder.unknown()).decode(json);
    const value = result.ok ? result.value : {};
    expect(Object.keys({ ...value })).toEqual(['__proto__']);
    expect(Object.keys(Object.assign({}, value))).toEqual([]);
  });
});

describe('v5-migration -- a custom decoder receives unknown', () => {
  const issues = [{ message: 'Expected a string', path: [] }];

  it('v4 code no longer compiles, and it throws on input of another type', () => {
    const lengthDecoder = new JsonDecoder.Decoder<number>(json =>
      // @ts-expect-error `json` is unknown
      JsonDecoder.ok(json.length)
    );
    expect(() => lengthDecoder.decode(null)).toThrow(TypeError);
  });

  it('the decoder of the guide checks the type first', () => {
    const lengthDecoder = new JsonDecoder.Decoder<number>(json =>
      typeof json === 'string'
        ? JsonDecoder.ok(json.length)
        : JsonDecoder.err([JsonDecoder.customIssue('Expected a string')])
    );
    expectOk(lengthDecoder.decode('Marty'), 5);
    expectErrWithIssues(lengthDecoder.decode(null), issues);
  });

  it('the mini decoder of the guide checks the type first', () => {
    const lengthDecoder: Mini.Decoder<number> = json =>
      typeof json === 'string'
        ? Mini.ok(json.length)
        : Mini.err([Mini.customIssue('Expected a string')]);
    expectOk(Mini.decode(lengthDecoder, 'Marty'), 5);
    expectErrWithIssues(Mini.decode(lengthDecoder, null), issues);
  });

  it('map() replaces a custom decoder that only transforms a value', () => {
    const lengthDecoder = JsonDecoder.string().map(text => text.length);
    expectOk(lengthDecoder.decode('Marty'), 5);
    expectErrWithIssues(lengthDecoder.decode(null), [
      { message: 'null is not a valid string', path: [] }
    ]);
  });
});

describe('v5-migration -- an optional field is an optional property', () => {
  const userDecoder = JsonDecoder.object({
    name: JsonDecoder.string(),
    age: JsonDecoder.optional(JsonDecoder.number())
  });
  type User = JsonDecoder.FromDecoder<typeof userDecoder>;
  const json = { name: 'Marty' };

  it('the result does not contain an absent key', () => {
    const user = userDecoder.parse(json);
    expect(user).toStrictEqual({ name: 'Marty' });
    expect(user.age).toBe(undefined);
    expect(Object.keys(user)).toEqual(['name']);
    expect('age' in user).toBe(false);
    expect({ age: 17, ...user }).toStrictEqual({ name: 'Marty', age: 17 });
  });

  it('the result contains a key that is undefined in the input', () => {
    expectOk(userDecoder.decode({ ...json, age: undefined }), {
      name: 'Marty',
      age: undefined
    });
  });

  it('the decoder of the guide adds the key to every result', () => {
    const userWithAgeDecoder: JsonDecoder.Decoder<{
      name: string;
      age: number | undefined;
    }> = userDecoder.map(user => ({ ...user, age: user.age }));
    expectOk(userWithAgeDecoder.decode(json), {
      name: 'Marty',
      age: undefined
    });
  });

  it('the inferred type does not require the key', () => {
    const user: User = { name: 'Marty' };
    expectOk(userDecoder.decode(json), user);

    // @ts-expect-error the target type requires the key
    const withRequiredKey: { name: string; age: number | undefined } = user;
    expect(withRequiredKey).toBe(user);
  });

  it('a generic function passes the type argument', () => {
    const listOf = <T>(
      fields: JsonDecoder.DecoderObject<T>
    ): JsonDecoder.Decoder<T[]> =>
      JsonDecoder.array(JsonDecoder.object<T>(fields));
    const usersDecoder = listOf<User>({
      name: JsonDecoder.string(),
      age: JsonDecoder.optional(JsonDecoder.number())
    });
    expectOk(usersDecoder.decode([json]), [{ name: 'Marty' }]);
  });

  it('map() inside optional() keeps the property optional', () => {
    const eventDecoder = JsonDecoder.object({
      endsAt: JsonDecoder.optional(
        JsonDecoder.string().map(text => new Date(text))
      )
    });
    const withoutEnd: JsonDecoder.FromDecoder<typeof eventDecoder> = {};
    expectOk(eventDecoder.decode({}), withoutEnd);
    expectOk(eventDecoder.decode({ endsAt: '1985-10-26T01:21:00Z' }), {
      endsAt: new Date('1985-10-26T01:21:00Z')
    });
  });
});

describe('v5-migration -- DecoderOutput is now FromDecoder', () => {
  it('FromDecoder replaces it in both entry points', () => {
    const idDecoder = JsonDecoder.number();
    const miniIdDecoder = Mini.number();
    const id: JsonDecoder.FromDecoder<typeof idDecoder> = 1;
    const miniId: Mini.FromDecoder<typeof miniIdDecoder> = 1;
    expectOk(idDecoder.decode(1), id);
    expectOk(Mini.decode(miniIdDecoder, 1), miniId);
  });
});

describe('v5-migration -- succeed() is now unknown()', () => {
  it('accepts any input and returns it unchanged', () => {
    const eventDecoder = JsonDecoder.object({
      name: JsonDecoder.string(),
      payload: JsonDecoder.unknown()
    });
    const event = { name: 'click', payload: { x: 1 } };
    expectOk(eventDecoder.decode(event), event);
  });

  it('constant() replaces it in flatMap() and keeps the type', () => {
    const ageDecoder: JsonDecoder.Decoder<number> =
      JsonDecoder.number().flatMap(age =>
        age >= 0 ? JsonDecoder.constant(age) : JsonDecoder.fail('Invalid age')
      );
    expectOk(ageDecoder.decode(17), 17);
    expectErrWithIssues(ageDecoder.decode(-1), [
      { message: 'Invalid age', path: [] }
    ]);
  });

  it('after map(), unknown() returns the original input and constant() the changed value', () => {
    const trimmedDecoder = JsonDecoder.string().map(text => text.trim());
    expectOk(
      trimmedDecoder.flatMap(() => JsonDecoder.unknown()).decode(' Marty '),
      ' Marty '
    );
    expectOk(
      trimmedDecoder
        .flatMap(text => JsonDecoder.constant(text))
        .decode(' Marty '),
      'Marty'
    );
  });
});

describe('v5-migration -- fallback() takes the decoder first', () => {
  it('returns the default value when the decoder fails', () => {
    const numberOrZero = JsonDecoder.fallback(JsonDecoder.number(), 0);
    expectOk(numberOrZero.decode(1), 1);
    expectOk(numberOrZero.decode('x'), 0);
  });

  it('a default value that is a function is called', () => {
    const defaultFormatter = (value: number) => `${value}`;
    const formatterDecoder = JsonDecoder.fail<typeof defaultFormatter>('');
    expectOk(
      JsonDecoder.fallback(formatterDecoder, () => defaultFormatter).decode(1),
      defaultFormatter
    );
  });

  it('the v4 order throws a TypeError', () => {
    for (const defaultValue of [0, null, undefined, {}] as any[]) {
      expect(() =>
        JsonDecoder.fallback(defaultValue, JsonDecoder.number()).decode(1)
      ).toThrow(TypeError);
      expect(() =>
        Mini.decode(Mini.fallback(defaultValue, Mini.number()), 1)
      ).toThrow(TypeError);
    }
  });
});

describe('v5-migration -- oneOf(), fail() and err() have more precise types', () => {
  it('oneOf() keeps an alternative that extends another one', () => {
    const contactDecoder = JsonDecoder.oneOf([
      JsonDecoder.object({
        name: JsonDecoder.string(),
        email: JsonDecoder.string()
      }),
      JsonDecoder.object({ name: JsonDecoder.string() })
    ]);
    const contact = contactDecoder.parse({ name: 'Marty', email: 'a@b.c' });
    const email: string = 'email' in contact ? contact.email : '';
    expect(email).toBe('a@b.c');
  });

  it('fail() does not change the type of the other alternatives', () => {
    const shapeDecoder = JsonDecoder.discriminatedUnion('kind', {
      circle: JsonDecoder.object({ radius: JsonDecoder.number() }),
      square: JsonDecoder.fail('Squares are not supported')
    });
    const radius: number = shapeDecoder.parse({
      kind: 'circle',
      radius: 5
    }).radius;
    expect(radius).toBe(5);
    expectErrWithIssues(shapeDecoder.decode({ kind: 'square' }), [
      { message: 'Squares are not supported', path: [] }
    ]);
  });
});

describe('v5-migration -- null() and undefined() are removed', () => {
  it('nullValue() and undefinedValue() replace them', () => {
    expect(Object.keys(JsonDecoder)).not.toContain('null');
    expect(Object.keys(JsonDecoder)).not.toContain('undefined');
    expectOk(JsonDecoder.nullValue().decode(null), null);
    expectOk(JsonDecoder.undefinedValue().decode(undefined), undefined);
  });
});
