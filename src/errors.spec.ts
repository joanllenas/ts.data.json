import { describe, expect, it } from 'vitest';
// The published entry point, so a dropped or renamed export fails this suite.
import * as jd from './index';
import { formatIssue, formatIssuePath, formatIssues } from './index';
import {
  expectErrWithIssues,
  expectIssues,
  expectOk
} from '../test/assert-result';

// ---------------------------------------------------------------------------
// Section 1 - one simple failure test per decoder
// ---------------------------------------------------------------------------
describe('error handling', () => {
  describe('string', () => {
    it('fails when not a string', () => {
      expectErrWithIssues(jd.string().decode(123), [
        { message: '123 is not a valid string', path: [] }
      ]);
    });
  });

  describe('number', () => {
    it('fails when not a number', () => {
      expectErrWithIssues(jd.number().decode('x'), [
        { message: '"x" is not a valid number', path: [] }
      ]);
    });
  });

  describe('boolean', () => {
    it('fails when not a boolean', () => {
      expectErrWithIssues(jd.boolean().decode(1), [
        { message: '1 is not a valid boolean', path: [] }
      ]);
    });
  });

  describe('nullValue', () => {
    it('fails when not null', () => {
      expectErrWithIssues(jd.nullValue().decode(1), [
        { message: '1 is not null', path: [] }
      ]);
    });
  });

  describe('undefinedValue', () => {
    it('fails when not undefined', () => {
      expectErrWithIssues(jd.undefinedValue().decode(1), [
        { message: '1 is not undefined', path: [] }
      ]);
    });
  });

  describe('object', () => {
    it('fails with the field path when a field is invalid', () => {
      const decoder = jd.object({ a: jd.string() });
      expectErrWithIssues(decoder.decode({ a: 1 }), [
        { message: '1 is not a valid string', path: ['a'] }
      ]);
    });
  });

  describe('objectStrict', () => {
    it('fails when an unknown key is present', () => {
      const decoder = jd.objectStrict<{ a: string }>({
        a: jd.string()
      });
      expectErrWithIssues(decoder.decode({ a: 'x', extra: 1 }), [
        {
          message: 'Unknown key "extra" found in strict object',
          path: ['extra']
        }
      ]);
    });
  });

  describe('emptyObject', () => {
    it('fails when the object is not empty', () => {
      expectErrWithIssues(jd.emptyObject().decode({ a: 1 }), [
        { message: '{"a":1} is not a valid empty object', path: [] }
      ]);
    });
  });

  describe('array', () => {
    it('fails with the element index path', () => {
      const decoder = jd.array(jd.number());
      expectErrWithIssues(decoder.decode(['x']), [
        { message: '"x" is not a valid number', path: [0] }
      ]);
    });
  });

  describe('tuple', () => {
    it('fails when the length does not match', () => {
      const decoder = jd.tuple([jd.number(), jd.number()]);
      expectErrWithIssues(decoder.decode([1, 2, 3]), [
        { message: 'tuple received 3 items but expected 2', path: [] }
      ]);
    });
  });

  describe('record', () => {
    it('fails with the value key path', () => {
      const decoder = jd.record(jd.number());
      expectErrWithIssues(decoder.decode({ a: 'x' }), [
        { message: '"x" is not a valid number', path: ['a'] }
      ]);
    });
  });

  describe('enumeration', () => {
    it('fails when the value is not a member', () => {
      enum Color {
        Red = 'red'
      }
      expectErrWithIssues(jd.enumeration<Color>(Color).decode('green'), [
        { message: 'must be one of "red", but got "green"', path: [] }
      ]);
    });

    it('renders the rejected value with JSON.stringify, like the other primitives', () => {
      enum Color {
        Red = 'red'
      }
      // A string value keeps its quotes...
      expectErrWithIssues(jd.enumeration<Color>(Color).decode('green'), [
        { message: 'must be one of "red", but got "green"', path: [] }
      ]);
      // ...while `null` renders WITHOUT quotes, exactly like string().decode(null).
      expectErrWithIssues(jd.enumeration<Color>(Color).decode(null), [
        { message: 'must be one of "red", but got null', path: [] }
      ]);
      expectErrWithIssues(jd.string().decode(null), [
        { message: 'null is not a valid string', path: [] }
      ]);
    });
  });

  describe('oneOf', () => {
    it('reports that none of zero alternatives matched for an empty list', () => {
      expectErrWithIssues(jd.oneOf<never>([]).decode(true), [
        { message: 'no alternative matched', path: [], alternatives: [] }
      ]);
    });

    it('fails with one issue that contains the rejected alternatives', () => {
      const decoder = jd.oneOf<string | number>([jd.string(), jd.number()]);
      expectErrWithIssues(decoder.decode(true), [
        {
          message:
            'no alternative matched (true is not a valid string or true is not a valid number)',
          path: []
        }
      ]);
    });
  });

  describe('allOf', () => {
    it('accumulates issues from every failing sub-decoder', () => {
      const decoder = jd.allOf([
        jd.object({ firstname: jd.string() }),
        jd.object({ lastname: jd.string() })
      ]);
      expectErrWithIssues(decoder.decode({ firstname: 'a' }), [
        { message: 'missing key, expected string', path: ['lastname'] }
      ]);
    });
  });

  describe('literal', () => {
    it('fails when the value is not exact', () => {
      expectErrWithIssues(jd.literal(1).decode(2), [
        { message: '2 is not exactly 1', path: [] }
      ]);
    });
  });

  describe('fail', () => {
    it('always fails with the provided message', () => {
      expectErrWithIssues(jd.fail<string>('boom').decode('anything'), [
        { message: 'boom', path: [] }
      ]);
    });
  });

  describe('nullable', () => {
    it('delegates the failure to the inner decoder', () => {
      expectErrWithIssues(jd.nullable(jd.number()).decode('x'), [
        { message: '"x" is not a valid number', path: [] }
      ]);
    });
  });

  describe('optional', () => {
    it('delegates the failure to the inner decoder', () => {
      expectErrWithIssues(jd.optional(jd.number()).decode('x'), [
        { message: '"x" is not a valid number', path: [] }
      ]);
    });
  });

  describe('lazy', () => {
    it('delegates the failure to the produced decoder', () => {
      const decoder = jd.lazy(() => jd.number());
      expectErrWithIssues(decoder.decode('x'), [
        { message: '"x" is not a valid number', path: [] }
      ]);
    });
  });
});

// ---------------------------------------------------------------------------
// Section 2 - decoders that never fail (document the behavior)
// ---------------------------------------------------------------------------
describe('decoders that never fail', () => {
  it('fail() with a list of issues reports them unchanged', () => {
    const issues: jd.DecodingIssue[] = [
      jd.customIssue('first', ['b', 0]),
      { code: 'invalid_type', message: 'second', path: [], received: 1 }
    ];
    expect(jd.fail(issues).decode('anything')).toStrictEqual({
      ok: false,
      issues
    });
  });

  it('unknown() returns Ok on any input', () => {
    const input = Symbol('nope');
    expectOk(jd.unknown().decode(input), input);
  });

  it('constant() returns Ok even on mismatching input', () => {
    expectOk(jd.constant(true).decode('hello'), true);
  });

  it('fallback() swallows the failure and returns the default', () => {
    expectOk(jd.fallback(jd.number(), 0).decode('not a number'), 0);
  });
});

// ---------------------------------------------------------------------------
// Section 2b - path formatting (parse() / decodePromise() message location)
//
// The structured `path` array is rendered into the thrown Error message with
// object keys dot-joined and array indices in bracket notation.
// ---------------------------------------------------------------------------
describe('issue path formatting', () => {
  it('formatIssuePath joins object keys with dots and array indices with brackets', () => {
    expect(formatIssuePath([])).toBe('');
    expect(formatIssuePath(['user', 'name'])).toBe('user.name');
    expect(formatIssuePath(['items', 0])).toBe('items[0]');
    expect(formatIssuePath(['user', 'roles', 1])).toBe('user.roles[1]');
    // A leading array index has no object key in front of it.
    expect(formatIssuePath([0, 'email'])).toBe('[0].email');
  });

  it('formatIssue puts the location in front, except for a root issue', () => {
    expect(formatIssue(jd.customIssue('Wrong', ['items', 0]))).toBe(
      'items[0]: Wrong'
    );
    expect(formatIssue(jd.customIssue('Wrong'))).toBe('Wrong');
  });

  it('formatIssues returns the message that parse() throws', () => {
    const decoder = jd.object({ id: jd.number(), name: jd.string() });
    const json = { id: 'x', name: 1 };
    const result = decoder.decode(json);
    const text = result.ok ? '' : formatIssues(result.issues);
    expect(text).toBe(
      'id: "x" is not a valid number; name: 1 is not a valid string'
    );
    expect(() => decoder.parse(json)).toThrow(
      expect.objectContaining({ message: text })
    );
    expect(formatIssues([])).toBe('');
  });

  it('formatIssues cuts a text that is longer than 10,000 characters', () => {
    const issuesOfLength = (length: number) => [
      jd.customIssue('a'.repeat(length - '; b'.length)),
      jd.customIssue('b')
    ];
    expect(formatIssues(issuesOfLength(10_000))).toBe(
      `${'a'.repeat(9_997)}; b`
    );
    expect(formatIssues(issuesOfLength(10_001))).toBe(
      `${'a'.repeat(9_998)}; ...`
    );
  });

  it('parse() formats array-index paths with bracket notation (items[0])', () => {
    const decoder = jd.object({
      items: jd.array(jd.number())
    });
    let thrown: unknown;
    try {
      decoder.parse({ items: ['x'] });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    const error = thrown as Error;
    expect(error.message).toBe('items[0]: "x" is not a valid number');
    // The structured issues remain available on `cause`, unchanged.
    expectIssues(error.cause, [
      { message: '"x" is not a valid number', path: ['items', 0] }
    ]);
  });

  it('parse() composes object and array segments (users[0].email)', () => {
    const decoder = jd.object({
      users: jd.array(jd.object({ email: jd.string() }))
    });
    let thrown: unknown;
    try {
      decoder.parse({ users: [{ email: 42 }] });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Error);
    const error = thrown as Error;
    expect(error.message).toBe('users[0].email: 42 is not a valid string');
    expectIssues(error.cause, [
      { message: '42 is not a valid string', path: ['users', 0, 'email'] }
    ]);
  });
});

// ---------------------------------------------------------------------------
// oneOf - primitive unions and nesting
//
// oneOf is the general union for "alternatives tried in order"; its recommended
// home is primitive unions. Object/tagged unions belong to discriminatedUnion,
// and object | null / undefined belong to nullable / optional (see those
// blocks). These tests assert the EXACT current output (order included).
// ---------------------------------------------------------------------------
describe('oneOf - primitive unions and nesting', () => {
  it('1. flat primitive union joins the alternatives into one issue', () => {
    const decoder = jd.oneOf<string | number>([jd.string(), jd.number()]);
    expectErrWithIssues(decoder.decode(true), [
      {
        message:
          'no alternative matched (true is not a valid string or true is not a valid number)',
        path: []
      }
    ]);
  });

  it('2. nested in an array inside an object, the parent path is prepended', () => {
    const decoder = jd.object({
      items: jd.array(jd.oneOf<string | number>([jd.string(), jd.number()]))
    });
    expectErrWithIssues(decoder.decode({ items: [true] }), [
      {
        message:
          'no alternative matched (true is not a valid string or true is not a valid number)',
        path: ['items', 0]
      }
    ]);
  });

  it('3. the first matching branch wins (sanity anchor)', () => {
    const decoder = jd.oneOf<string | number>([jd.string(), jd.number()]);
    expectOk(decoder.decode(42), 42);
  });
});

// ---------------------------------------------------------------------------
// allOf - complex combinations and nesting
// ---------------------------------------------------------------------------
describe('allOf - complex combinations and nesting', () => {
  it('1. accumulates issues from every failing object decoder', () => {
    const decoder = jd.allOf([
      jd.object({ firstname: jd.string() }),
      jd.object({ lastname: jd.string() })
    ]);
    expectErrWithIssues(decoder.decode({ firstname: 1, lastname: 2 }), [
      { message: '1 is not a valid string', path: ['firstname'] },
      { message: '2 is not a valid string', path: ['lastname'] }
    ]);
  });

  it('2. a failing oneOf sub-decoder contributes one issue', () => {
    const decoder = jd.allOf([
      jd.object({ firstname: jd.string() }),
      jd.object({
        role: jd.oneOf([jd.literal('admin'), jd.literal('user')])
      })
    ]);
    expectErrWithIssues(decoder.decode({ firstname: 'John', role: 'guest' }), [
      {
        message:
          'no alternative matched ("guest" is not exactly "admin" or "guest" is not exactly "user")',
        path: ['role']
      }
    ]);
  });

  it('3. nested inside an object, the parent path is prepended to every issue', () => {
    const decoder = jd.object({
      user: jd.allOf([
        jd.object({ firstname: jd.string() }),
        jd.object({ lastname: jd.string() })
      ])
    });
    expectErrWithIssues(
      decoder.decode({ user: { firstname: 1, lastname: 2 } }),
      [
        { message: '1 is not a valid string', path: ['user', 'firstname'] },
        { message: '2 is not a valid string', path: ['user', 'lastname'] }
      ]
    );
  });

  it('4. does not short-circuit: a passing middle decoder adds nothing, failures keep their order', () => {
    const decoder = jd.allOf([
      jd.object({ a: jd.string() }),
      jd.object({ b: jd.number() }),
      jd.object({ c: jd.boolean() })
    ]);
    expectErrWithIssues(decoder.decode({ a: 1, b: 2, c: 3 }), [
      { message: '1 is not a valid string', path: ['a'] },
      { message: '3 is not a valid boolean', path: ['c'] }
    ]);
  });

  it('5. deep-merges successful branches, and reports the merged-shape failure', () => {
    const decoder = jd.allOf([
      jd.object({ a: jd.object({ x: jd.number() }) }),
      jd.object({ a: jd.object({ y: jd.number() }) })
    ]);
    // Ok: both branches succeed and their results deep-merge.
    expectOk(decoder.decode({ a: { x: 1, y: 2 } }), { a: { x: 1, y: 2 } });
    // Err: the second branch fails on the merged value.
    expectErrWithIssues(decoder.decode({ a: { x: 1 } }), [
      { message: 'missing key, expected number', path: ['a', 'y'] }
    ]);
  });
});

// ---------------------------------------------------------------------------
// discriminatedUnion - precise tagged-union errors (no heuristic)
//
// Contrast with the oneOf scenarios above: knowing the tag key, this isolates
// the intended variant and reports only its failure.
// ---------------------------------------------------------------------------
describe('discriminatedUnion - complex combinations and nesting', () => {
  type Circle = { kind: 'circle'; radius: number };
  type Square = { kind: 'square'; side: number };

  const shape = jd.discriminatedUnion('kind', {
    circle: jd.object<Circle>({
      kind: jd.literal('circle'),
      radius: jd.number()
    }),
    square: jd.object<Square>({
      kind: jd.literal('square'),
      side: jd.number()
    })
  });

  it('1. isolates the matched variant and reports only its failure', () => {
    // Unlike oneOf, no square kind/side noise: only the circle radius error.
    expectErrWithIssues(shape.decode({ kind: 'circle', radius: 'big' }), [
      { message: '"big" is not a valid number', path: ['radius'] }
    ]);
  });

  it('2. reports the expected tags when the discriminant is unknown', () => {
    expectErrWithIssues(shape.decode({ kind: 'triangle' }), [
      {
        message: '"kind" must be one of "circle", "square", but got "triangle"',
        path: ['kind']
      }
    ]);
  });

  it('3. reports the expected tags when the discriminant is missing', () => {
    expectErrWithIssues(shape.decode({ radius: 5 }), [
      {
        message: 'missing key, expected one of "circle", "square"',
        path: ['kind']
      }
    ]);
  });

  it('4. fails with an object error on non-object input', () => {
    expectErrWithIssues(shape.decode('nope'), [
      { message: '"nope" is not a valid object', path: [] }
    ]);
  });

  it('5. nested in an object, the parent path is prepended to the failure', () => {
    const decoder = jd.object({ shape });
    expectErrWithIssues(
      decoder.decode({ shape: { kind: 'square', side: 'wide' } }),
      [{ message: '"wide" is not a valid number', path: ['shape', 'side'] }]
    );
    expectErrWithIssues(decoder.decode({ shape: { kind: 'hexagon' } }), [
      {
        message: '"kind" must be one of "circle", "square", but got "hexagon"',
        path: ['shape', 'kind']
      }
    ]);
  });

  it('6. decodes the matching variant successfully', () => {
    expectOk(shape.decode({ kind: 'square', side: 4 }), {
      kind: 'square',
      side: 4
    });
  });
});
