import { describe, expect, it, vi } from 'vitest';
// The published entry point, so a dropped or renamed export fails this suite.
import * as JsonDecoder from './index';
import type { FromDecoder } from './index';
import {
  expectErrWithIssues,
  expectIssues,
  expectOk
} from '../test/assert-result';

// ---------------------------------------------------------------------------
// Simple Types
// ---------------------------------------------------------------------------

describe('basic-usage -- simple types', () => {
  describe('string', () => {
    it('decodes a string value', () => {
      expectOk(JsonDecoder.string().decode('John'), 'John');
    });

    it('fails with an issue when the value is not a string', () => {
      expectErrWithIssues(JsonDecoder.string().decode(123), [
        { message: '123 is not a valid string', path: [] }
      ]);
    });
  });

  describe('number', () => {
    it('decodes a number value', () => {
      expectOk(JsonDecoder.number().decode(25), 25);
    });

    it('fails with an issue when the value is not a number', () => {
      expectErrWithIssues(JsonDecoder.number().decode('25'), [
        { message: '"25" is not a valid number', path: [] }
      ]);
    });
  });

  describe('boolean', () => {
    it('decodes a boolean value', () => {
      expectOk(JsonDecoder.boolean().decode(true), true);
    });

    it('fails with an issue when the value is not a boolean', () => {
      expectErrWithIssues(JsonDecoder.boolean().decode('true'), [
        { message: '"true" is not a valid boolean', path: [] }
      ]);
    });
  });
});

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

describe('basic-usage -- enums', () => {
  enum Color {
    Red = 'red',
    Blue = 'blue'
  }

  enum Priority {
    Low = 1,
    High = 2
  }

  it('decodes a value of a string enum', () => {
    const colorDecoder = JsonDecoder.enumeration(Color);

    expectOk(colorDecoder.decode('red'), Color.Red);
    expectErrWithIssues(colorDecoder.decode('green'), [
      { message: 'must be one of "red", "blue", but got "green"', path: [] }
    ]);
  });

  it('rejects an unknown value and a member name of a numeric enum', () => {
    const priorityDecoder = JsonDecoder.enumeration(Priority);

    expectErrWithIssues(priorityDecoder.decode(3), [
      { message: 'must be one of 1, 2, but got 3', path: [] }
    ]);
    expectErrWithIssues(priorityDecoder.decode('Low'), [
      { message: 'must be one of 1, 2, but got "Low"', path: [] }
    ]);
  });
});

// ---------------------------------------------------------------------------
// Unions of Literals
// ---------------------------------------------------------------------------

describe('basic-usage -- unions of literals', () => {
  it('accepts only the values of the list', () => {
    const severityDecoder = JsonDecoder.literals(['error', 'warning']);
    expectOk(severityDecoder.decode('error'), 'error');
    expectErrWithIssues(severityDecoder.decode('info'), [
      {
        message: 'must be one of "error", "warning", but got "info"',
        path: []
      }
    ]);
  });

  it('accepts an array declared with as const', () => {
    const THEMES = ['dark', 'light'] as const;
    type Theme = (typeof THEMES)[number];
    const themeDecoder: JsonDecoder.Decoder<Theme> =
      JsonDecoder.literals(THEMES);
    expectOk(themeDecoder.decode('dark'), 'dark');
  });
});

// ---------------------------------------------------------------------------
// Object Decoding
// ---------------------------------------------------------------------------

describe('basic-usage -- object decoding', () => {
  interface User {
    id: number;
    name: string;
    email: string;
    age?: number;
  }

  const userDecoder = JsonDecoder.object<User>({
    id: JsonDecoder.number(),
    name: JsonDecoder.string(),
    email: JsonDecoder.string(),
    age: JsonDecoder.optional(JsonDecoder.number())
  });

  it('decodes a valid user object', () => {
    expectOk(
      userDecoder.decode({
        id: 1,
        name: 'John Doe',
        email: 'john@example.com',
        age: 30
      }),
      { id: 1, name: 'John Doe', email: 'john@example.com', age: 30 }
    );
  });

  it('decodes a user without the optional age field', () => {
    expectOk(
      userDecoder.decode({
        id: 1,
        name: 'John Doe',
        email: 'john@example.com'
      }),
      { id: 1, name: 'John Doe', email: 'john@example.com' }
    );
  });

  it('drops the keys that have no decoder', () => {
    const user = { id: 1, name: 'John Doe', email: 'john@example.com' };
    expectOk(userDecoder.decode({ ...user, theme: 'dark' }), user);
  });

  it('accumulates all field errors and reports them together', () => {
    expectErrWithIssues(
      userDecoder.decode({
        id: 'not-a-number',
        name: 42,
        email: 'john@example.com'
      }),
      [
        { message: '"not-a-number" is not a valid number', path: ['id'] },
        { message: '42 is not a valid string', path: ['name'] }
      ]
    );
  });

  it('decodePromise rejects with a formatted error message', async () => {
    await expect(
      userDecoder.decodePromise({
        id: 'not-a-number',
        name: 'John Doe',
        email: 'john@example.com'
      })
    ).rejects.toThrow('id: "not-a-number" is not a valid number');
  });
});

describe('basic-usage -- fields that can be null or absent', () => {
  const nullish = <T>(decoder: JsonDecoder.Decoder<T>) =>
    JsonDecoder.optional(
      JsonDecoder.nullable(decoder).map(value => value ?? undefined)
    );
  const profileDecoder = JsonDecoder.object({
    nickname: nullish(JsonDecoder.string())
  });

  it('accepts null and an absent key, and makes the property optional', () => {
    const empty: FromDecoder<typeof profileDecoder> = {};
    expectOk(profileDecoder.decode({}), empty);
    expectOk(profileDecoder.decode({ nickname: null }), {
      nickname: undefined
    });
    expectOk(profileDecoder.decode({ nickname: 'Doc' }), { nickname: 'Doc' });
  });

  it('rejects a value of the wrong type', () => {
    expectErrWithIssues(profileDecoder.decode({ nickname: 5 }), [
      { message: '5 is not a valid string', path: ['nickname'] }
    ]);
  });

  it('optional and nullable alone accept only one of the two', () => {
    const onlyOptional = JsonDecoder.object({
      nickname: JsonDecoder.optional(JsonDecoder.string())
    });
    const onlyNullable = JsonDecoder.object({
      nickname: JsonDecoder.nullable(JsonDecoder.string())
    });
    expect(onlyOptional.decode({}).ok).toBe(true);
    expect(onlyOptional.decode({ nickname: null }).ok).toBe(false);
    expect(onlyNullable.decode({}).ok).toBe(false);
    expect(onlyNullable.decode({ nickname: null }).ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Nested Objects
// ---------------------------------------------------------------------------

describe('basic-usage -- nested objects', () => {
  interface Address {
    street: string;
    city: string;
    country: string;
  }

  interface User {
    id: number;
    name: string;
    address: Address;
  }

  const addressDecoder = JsonDecoder.object<Address>({
    street: JsonDecoder.string(),
    city: JsonDecoder.string(),
    country: JsonDecoder.string()
  });

  const userDecoder = JsonDecoder.object<User>({
    id: JsonDecoder.number(),
    name: JsonDecoder.string(),
    address: addressDecoder
  });

  it('decodes a user with a nested address', () => {
    const json = {
      id: 1,
      name: 'John Doe',
      address: { street: '123 Main St', city: 'Boston', country: 'USA' }
    };
    expectOk(userDecoder.decode(json), {
      id: 1,
      name: 'John Doe',
      address: { street: '123 Main St', city: 'Boston', country: 'USA' }
    });
  });

  it('reports a nested field failure with its full path', () => {
    const json = {
      id: 1,
      name: 'John Doe',
      address: { street: '123 Main St', city: 42, country: 'USA' }
    };
    expectErrWithIssues(userDecoder.decode(json), [
      { message: '42 is not a valid string', path: ['address', 'city'] }
    ]);
  });

  it('resolves to "user lives in city" via decodePromise and map', async () => {
    const json = {
      id: 1,
      name: 'John Doe',
      address: { street: '123 Main St', city: 'Boston', country: 'USA' }
    };
    const result = await userDecoder
      .decodePromise(json)
      .then(user => `${user.name} lives in ${user.address.city}`);
    expect(result).toBe('John Doe lives in Boston');
  });
});

// ---------------------------------------------------------------------------
// Arrays
// ---------------------------------------------------------------------------

describe('basic-usage -- arrays', () => {
  it('decodes an array of strings', () => {
    expectOk(
      JsonDecoder.array(JsonDecoder.string()).decode([
        'typescript',
        'json',
        'decoder'
      ]),
      ['typescript', 'json', 'decoder']
    );
  });

  it('reports an element failure with its index in the path', () => {
    expectErrWithIssues(
      JsonDecoder.array(JsonDecoder.string()).decode([
        'typescript',
        123,
        'decoder'
      ]),
      [{ message: '123 is not a valid string', path: [1] }]
    );
  });

  describe('array of objects', () => {
    interface User {
      id: number;
      name: string;
      email: string;
      age?: number;
    }

    const userDecoder = JsonDecoder.object<User>({
      id: JsonDecoder.number(),
      name: JsonDecoder.string(),
      email: JsonDecoder.string(),
      age: JsonDecoder.optional(JsonDecoder.number())
    });

    const usersDecoder = JsonDecoder.array(userDecoder);

    it('decodes an array of valid user objects', async () => {
      const users = await usersDecoder.decodePromise([
        { id: 1, name: 'John', email: 'john@example.com' },
        { id: 2, name: 'Jane', email: 'jane@example.com' }
      ]);
      expect(users.map(user => user.id)).toEqual([1, 2]);
    });

    it('reports a nested field failure with its index and field path', () => {
      expectErrWithIssues(
        usersDecoder.decode([
          { id: 1, name: 'John' },
          { id: 2, name: 'Jane', email: 'jane@example.com' }
        ]),
        [{ message: 'missing key, expected string', path: [0, 'email'] }]
      );
    });
  });
});

// ---------------------------------------------------------------------------
// Error Recovery
// ---------------------------------------------------------------------------

describe('basic-usage -- error recovery', () => {
  it('fallback returns the default value when decoding fails', () => {
    const numberOrZero = JsonDecoder.fallback(JsonDecoder.number(), 0);
    expectOk(numberOrZero.decode('not a number'), 0);
  });

  it('fallback accepts a function that receives the issues', () => {
    const warnings: string[] = [];
    const tagsDecoder = JsonDecoder.fallback(
      JsonDecoder.array(JsonDecoder.string()),
      issues => {
        warnings.push(`Used the default tags: ${issues.length} issues`);
        return [];
      }
    );
    expectOk(tagsDecoder.decode([1, 2]), []);
    expect(warnings).toEqual(['Used the default tags: 2 issues']);
  });

  it('without a function, every failure returns the same array', () => {
    const tagsDecoder = JsonDecoder.fallback(
      JsonDecoder.array(JsonDecoder.string()),
      []
    );
    expect(tagsDecoder.parse(1)).toBe(tagsDecoder.parse(2));
  });

  it('the issues of the function do not name the field, and never have the code missing_key', () => {
    const received: JsonDecoder.DecodingIssue[] = [];
    const decoder = JsonDecoder.object({
      theme: JsonDecoder.fallback(JsonDecoder.string(), issues => {
        received.push(...issues);
        return 'dark';
      })
    });
    expectOk(decoder.decode({ theme: 5 }), { theme: 'dark' });
    expectOk(decoder.decode({}), { theme: 'dark' });
    expectIssues(received, [
      { code: 'invalid_type', message: '5 is not a valid string', path: [] },
      {
        code: 'invalid_type',
        message: 'undefined is not a valid string',
        path: []
      }
    ]);
  });

  it('optional outside a fallback to undefined makes the property optional', () => {
    const lenient = <T>(decoder: JsonDecoder.Decoder<T>) =>
      JsonDecoder.optional(JsonDecoder.fallback(decoder, undefined));
    const settingsDecoder = JsonDecoder.object({
      theme: lenient(JsonDecoder.string())
    });
    const empty: FromDecoder<typeof settingsDecoder> = {};
    expectOk(settingsDecoder.decode({}), empty);
    expectOk(settingsDecoder.decode({ theme: 5 }), { theme: undefined });

    const requiredDecoder = JsonDecoder.object({
      theme: JsonDecoder.fallback(JsonDecoder.string(), undefined)
    });
    // @ts-expect-error without `optional`, the property is required
    const missingTheme: FromDecoder<typeof requiredDecoder> = {};
    expectOk(requiredDecoder.decode({}), missingTheme);
  });

  it('keeps the valid items of an array and logs the others', () => {
    function validItemsOf<T>(
      decoder: JsonDecoder.Decoder<T>
    ): JsonDecoder.Decoder<T[]> {
      return JsonDecoder.array(JsonDecoder.unknown()).map(items =>
        items.flatMap((item, index) => {
          const result = decoder.decode(item);
          if (result.ok) {
            return [result.value];
          }
          console.warn(
            `Item ${index} is not valid: ${JsonDecoder.formatIssues(result.issues)}`
          );
          return [];
        })
      );
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expectOk(validItemsOf(JsonDecoder.number()).decode([1, 'x', 2]), [1, 2]);
      expect(warn.mock.calls).toEqual([
        ['Item 1 is not valid: "x" is not a valid number']
      ]);
      // `flatMap` must not flatten an item that is an array.
      const pairs = validItemsOf(JsonDecoder.array(JsonDecoder.number()));
      expectOk(pairs.decode([[1, 2], [3]]), [[1, 2], [3]]);
    } finally {
      warn.mockRestore();
    }
  });

  describe('oneOf with literal and constant fallback', () => {
    const statusDecoder = JsonDecoder.oneOf([
      JsonDecoder.literal('active'),
      JsonDecoder.literal('inactive'),
      JsonDecoder.constant('unknown')
    ]);

    it('decodes a known status value', () => {
      expectOk(statusDecoder.decode('inactive'), 'inactive');
      expectOk(statusDecoder.decode('active'), 'active');
    });

    it('falls back to "unknown" for unrecognised values', () => {
      expectOk(statusDecoder.decode('zxytwqgtyb'), 'unknown');
    });
  });
});

// ---------------------------------------------------------------------------
// Handling Results
// ---------------------------------------------------------------------------

describe('basic-usage -- handling results', () => {
  interface User {
    id: number;
    name: string;
    email: string;
    age?: number;
  }

  const userDecoder = JsonDecoder.object<User>({
    id: JsonDecoder.number(),
    name: JsonDecoder.string(),
    email: JsonDecoder.string(),
    age: JsonDecoder.optional(JsonDecoder.number())
  });

  it('mapOk transforms the value of a successful result', () => {
    const validUser = {
      id: 1,
      name: 'John Doe',
      email: 'john@example.com',
      age: 30
    };
    const uppercasedEmail = JsonDecoder.mapOk(
      userDecoder.decode(validUser),
      user => user.email.toUpperCase()
    );

    expect(uppercasedEmail.ok).toBe(true);
    if (uppercasedEmail.ok) {
      expect(uppercasedEmail.value).toBe('JOHN@EXAMPLE.COM');
    }
  });

  it('accesses the issues array with path information on failure', () => {
    const result = userDecoder.decode({
      id: 'bad',
      name: 42,
      email: 'john@example.com'
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expectIssues(result.issues, [
        { message: '"bad" is not a valid number', path: ['id'] },
        { message: '42 is not a valid string', path: ['name'] }
      ]);
      expect(result.issues.map(JsonDecoder.formatIssue)).toEqual([
        'id: "bad" is not a valid number',
        'name: 42 is not a valid string'
      ]);
    }
  });

  it('code identifies the kind of failure', () => {
    const result = JsonDecoder.objectStrict({
      id: JsonDecoder.number()
    }).decode({ id: 'bad', extra: true });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      const unknownKeys = result.issues.filter(
        issue => issue.code === 'unknown_key'
      );
      expect(unknownKeys.map(issue => issue.path)).toEqual([['extra']]);
    }
  });

  it('withoutValues removes the rejected value and keeps the reason', () => {
    const withoutValues = ({
      code,
      path,
      expected,
      alternatives
    }: JsonDecoder.DecodingIssue): object => ({
      code,
      path,
      expected,
      alternatives: alternatives?.map(withoutValues)
    });
    const tokenDecoder = JsonDecoder.object({
      id: JsonDecoder.number(),
      token: JsonDecoder.oneOf([
        JsonDecoder.number(),
        JsonDecoder.literals([true, false]),
        JsonDecoder.array(JsonDecoder.number())
      ])
    });
    const result = tokenDecoder.decode({ id: 'secret', token: ['secret'] });
    const issues = result.ok ? [] : result.issues;
    const safeIssues = issues.map(withoutValues);
    expect(safeIssues).toMatchObject([
      { code: 'invalid_type', path: ['id'], expected: 'number' },
      {
        code: 'no_match',
        path: ['token'],
        alternatives: [
          {
            code: 'no_match',
            path: [],
            expected: 'number or one of true, false'
          },
          { code: 'invalid_type', path: [0], expected: 'number' }
        ]
      }
    ]);
    expect(JSON.stringify(safeIssues)).not.toContain('secret');
    for (const { message, received, alternatives } of issues) {
      expect(message).toContain('secret');
      expect(JSON.stringify(received)).toContain('secret');
      expect(JSON.stringify(alternatives ?? 'secret')).toContain('secret');
    }
  });

  it('parse throws a DecodingError with the issues', () => {
    expect.assertions(2);
    try {
      userDecoder.parse({ id: 'bad', name: 'John', email: 'john@example.com' });
    } catch (error) {
      if (error instanceof JsonDecoder.DecodingError) {
        expect(error.message).toBe('id: "bad" is not a valid number');
        expect(error.issues[0].code).toBe('invalid_type');
      }
    }
  });

  it('an error of your own can name the source of the JSON', () => {
    const readUser = (json: unknown) => {
      const result = userDecoder.decode(json);
      if (!result.ok) {
        throw new Error(
          `user-1.json: ${JsonDecoder.formatIssues(result.issues)}`
        );
      }
      return result.value;
    };
    const user = { name: 'John', email: 'john@example.com' };
    expect(() => readUser({ ...user, id: 'bad' })).toThrow(
      'user-1.json: id: "bad" is not a valid number'
    );
  });

  it('decodeText returns an issue for a text that is not valid JSON', () => {
    function decodeText<T>(
      decoder: JsonDecoder.Decoder<T>,
      text: string
    ): JsonDecoder.Result<T> {
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        return JsonDecoder.err([JsonDecoder.customIssue('not valid JSON')]);
      }
      return decoder.decode(json);
    }
    expectOk(decodeText(JsonDecoder.number(), '5'), 5);
    expectErrWithIssues(decodeText(JsonDecoder.number(), '{'), [
      { code: 'custom', message: 'not valid JSON', path: [] }
    ]);
    expectErrWithIssues(decodeText(JsonDecoder.number(), '"5"'), [
      { message: '"5" is not a valid number', path: [] }
    ]);
  });

  it('getOrElse, fold and unwrap read a result', () => {
    const result = userDecoder.decode({
      id: 'bad',
      name: 'John',
      email: 'john@example.com'
    });
    const guest: User = { id: 0, name: 'Guest', email: '' };

    expect(JsonDecoder.getOrElse(result, guest)).toBe(guest);
    expect(
      JsonDecoder.fold(
        result,
        user => `Hello, ${user.name}`,
        issues => `The user is not valid: ${issues[0].message}`
      )
    ).toBe('The user is not valid: "bad" is not a valid number');
    expect(() => JsonDecoder.unwrap(result)).toThrow(
      'id: "bad" is not a valid number'
    );
  });
});

// ---------------------------------------------------------------------------
// Type Inference
// ---------------------------------------------------------------------------

describe('basic-usage -- type inference', () => {
  it('FromDecoder infers the correct decoded shape at runtime', () => {
    const inlineDecoder = JsonDecoder.object({
      id: JsonDecoder.number(),
      name: JsonDecoder.string(),
      email: JsonDecoder.string(),
      age: JsonDecoder.optional(JsonDecoder.number())
    });

    type InferredUser = FromDecoder<typeof inlineDecoder>;
    const withoutAge: InferredUser = {
      id: 1,
      name: 'Alice',
      email: 'alice@example.com'
    };

    const result = inlineDecoder.decode({
      id: 1,
      name: 'Alice',
      email: 'alice@example.com'
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const user: InferredUser = result.value;
      expect(user).toStrictEqual(withoutAge);
    }
  });
});

// ---------------------------------------------------------------------------
// Best Practices
// ---------------------------------------------------------------------------

describe('basic-usage -- best practices', () => {
  it('number().map() transforms the decoded value', () => {
    const numToStringDecoder = JsonDecoder.number().map(n => n.toString(10));
    expectOk(numToStringDecoder.decode(123), '123');
  });
});
