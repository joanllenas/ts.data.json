import { describe, expect, it } from 'vitest';
import * as J from './index';
import * as M from './mini';
import { expectErrWithIssues, expectOk } from '../test/assert-result';

// Inputs that made `decode()` throw in 4.x, and inputs that need special rendering in the message.
// Every case runs through both entry points.

type Schemas = Pick<
  typeof J,
  | 'array'
  | 'enumeration'
  | 'literal'
  | 'nullValue'
  | 'object'
  | 'objectStrict'
  | 'string'
  | 'undefinedValue'
>;

type Case = {
  name: string;
  main: () => J.Decoder<unknown>;
  mini: () => M.Decoder<unknown>;
  input: () => unknown;
  message: string;
  /** The default is the root. */
  path?: string[];
};

/** The two `Decoder` types are incompatible on purpose, so the shared schema calls need one cast. */
const both = (
  build: (schemas: Schemas) => J.Decoder<unknown>
): Pick<Case, 'main' | 'mini'> => ({
  main: () => build(J),
  mini: () => build(M as unknown as Schemas) as unknown as M.Decoder<unknown>
});

const createCircular = () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  return circular;
};

const parseNestedArray = (depth: number): unknown =>
  JSON.parse('['.repeat(depth) + ']'.repeat(depth));

const createRevokedProxy = () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
};

const string = both(schemas => schemas.string());

const cases: Case[] = [
  {
    name: 'a BigInt',
    ...string,
    input: () => 10n,
    message: '10n is not a valid string'
  },
  {
    name: 'an object that contains a BigInt',
    ...string,
    input: () => ({ id: 10n }),
    message: 'object is not a valid string'
  },
  {
    name: 'a circular object',
    ...string,
    input: createCircular,
    message: 'object is not a valid string'
  },
  {
    name: 'a toJSON that throws',
    ...string,
    input: () => ({
      toJSON() {
        throw new Error('toJSON');
      }
    }),
    message: 'object is not a valid string'
  },
  {
    name: 'a getter that throws, when no decoder reads it',
    ...string,
    input: () => ({
      get id() {
        throw new Error('getter');
      }
    }),
    message: 'object is not a valid string'
  },
  {
    name: 'a revoked proxy',
    ...string,
    input: createRevokedProxy,
    message: 'object is not a valid string'
  },
  {
    name: 'JSON nested deeper than the call stack',
    ...string,
    input: () => parseNestedArray(100_000),
    message: `${'['.repeat(34)}"..."${']'.repeat(34)} is not a valid string`
  },
  {
    name: 'a BigInt in nullValue',
    ...both(schemas => schemas.nullValue()),
    input: () => 1n,
    message: '1n is not null'
  },
  {
    name: 'a BigInt in undefinedValue',
    ...both(schemas => schemas.undefinedValue()),
    input: () => 1n,
    message: '1n is not undefined'
  },
  {
    name: 'a BigInt in enumeration',
    ...both(schemas => schemas.enumeration({ A: 'a' })),
    input: () => 1n,
    message: 'must be one of "a", but got 1n'
  },
  {
    name: 'a BigInt literal',
    ...both(schemas => schemas.literal(1n)),
    input: () => 1,
    message: '1 is not exactly 1n'
  },
  {
    name: 'NaN',
    ...string,
    input: () => NaN,
    message: 'NaN is not a valid string'
  },
  {
    name: 'Infinity',
    ...string,
    input: () => -Infinity,
    message: '-Infinity is not a valid string'
  },
  {
    name: 'a symbol',
    ...string,
    input: () => Symbol('id'),
    message: 'Symbol(id) is not a valid string'
  },
  {
    name: 'a function',
    ...string,
    input: () => () => 1,
    message: 'function is not a valid string'
  },
  {
    name: 'a Date',
    ...string,
    input: () => new Date(0),
    message: '"1970-01-01T00:00:00.000Z" is not a valid string'
  },
  {
    name: 'a string longer than the limit',
    ...both(schemas => schemas.nullValue()),
    input: () => 'a'.repeat(1_000_000),
    message: `"${'a'.repeat(99)}... is not null`
  },
  {
    name: 'an unknown key longer than the limit',
    ...both(schemas => schemas.objectStrict({})),
    input: () => ({ ['k'.repeat(1_000_000)]: 1 }),
    message: `Unknown key "${'k'.repeat(99)}... found in strict object`,
    path: ['k'.repeat(1_000_000)]
  }
];

describe('decode() returns an Err for', () => {
  for (const { name, main, mini, input, message, path = [] } of cases) {
    it(name, () => {
      const expected = [{ message, path }];
      expectErrWithIssues(main().decode(input()), expected);
      expectErrWithIssues(M.decode(mini(), input()), expected);
    });
  }

  it('more issues than a function call accepts as arguments', () => {
    const count = 200_000;
    const json = { items: new Array(count).fill(1) };
    const mainResult = J.object({ items: J.array(J.string()) }).decode(json);
    const miniResult = M.decode(M.object({ items: M.array(M.string()) }), json);
    for (const result of [mainResult, miniResult]) {
      const issues = result.ok ? [] : result.issues;
      expect(issues.length).toBe(count);
      expect(issues[count - 1].path).toEqual(['items', count - 1]);
    }
  });
});

describe('allOf', () => {
  it('returns an Err for more issues than a function call accepts as arguments', () => {
    const count = 200_000;
    const result = J.allOf([J.array(J.string()), J.array(J.string())]).decode(
      new Array(count).fill(1)
    );
    expect(result.ok ? 0 : result.issues.length).toBe(count * 2);
  });
});

describe('discriminatedUnion tags', () => {
  const mainUnion = J.discriminatedUnion('kind', {
    circle: J.object({ radius: J.number() })
  });
  const miniUnion = M.discriminatedUnion('kind', {
    circle: M.object({ radius: M.number() })
  });

  const rejectedTags: Array<[string, unknown, string]> = [
    ['an array', ['circle'], '["circle"]'],
    [
      'an object that cannot be converted to a string',
      { toString: null },
      '{"toString":null}'
    ],
    ['an object with a null prototype', Object.create(null), '{}'],
    ['a BigInt', 1n, '1n']
  ];

  for (const [name, kind, rendered] of rejectedTags) {
    it(`rejects ${name}`, () => {
      const json = { kind, radius: 1 };
      const expected = [
        {
          message: `"kind" must be one of "circle", but got ${rendered}`,
          path: ['kind']
        }
      ];
      expectErrWithIssues(mainUnion.decode(json), expected);
      expectErrWithIssues(M.decode(miniUnion, json), expected);
    });
  }

  it('still accepts boolean and number tags', () => {
    const responses = J.discriminatedUnion('tag', {
      true: J.object({ data: J.string() }),
      1: J.object({ code: J.number() })
    });
    expectOk(responses.decode({ tag: true, data: 'x' }), { data: 'x' });
    expectOk(responses.decode({ tag: 1, code: 2 }), { code: 2 });
  });
});

describe('the other entry points report the failure', () => {
  it('parse() throws the formatted issues', () => {
    expect(() => J.string().parse(10n)).toThrow('10n is not a valid string');
    expect(() => M.parse(M.string(), 10n)).toThrow('10n is not a valid string');
  });

  it('Standard Schema validate() returns issues', () => {
    const expected = {
      issues: [{ message: '10n is not a valid string', path: undefined }]
    };
    expect(J.string()['~standard'].validate(10n)).toEqual(expected);
    expect(M.toStandardSchema(M.string())['~standard'].validate(10n)).toEqual(
      expected
    );
  });
});

describe('a long key with many wrong items', () => {
  // Each issue contains the key, so the text of all issues is much longer than the input.
  const longKey = 'k'.repeat(65_000);
  const createInput = (itemCount: number): unknown =>
    JSON.parse(JSON.stringify({ [longKey]: Array(itemCount).fill(1) }));

  it('parse() throws a DecodingError with all issues and a message that is cut', () => {
    const input = createInput(32_000);
    for (const parse of [
      () => J.record(J.array(J.string())).parse(input),
      () => M.parse(M.record(M.array(M.string())), input)
    ]) {
      let thrown: unknown;
      try {
        parse();
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(J.DecodingError);
      const { issues, message } = thrown as J.DecodingError;
      expect(issues).toHaveLength(32_000);
      expect(message).toBe(`${'k'.repeat(10_000)}...`);
    }
  });

  // With the path as text in a map, this needs more time than the limit of the test runner.
  it('oneOf groups the failures by path in a short time', () => {
    const input = createInput(4_000);
    const main = J.oneOf([
      J.record(J.array(J.string())),
      J.record(J.array(J.boolean()))
    ]);
    const mini = M.oneOf([
      M.record(M.array(M.string())),
      M.record(M.array(M.boolean()))
    ]);
    for (const result of [main.decode(input), M.decode(mini, input)]) {
      const [issue] = result.ok ? [] : result.issues;
      expect(issue.alternatives).toHaveLength(4_000);
      expect(issue.alternatives?.[3_999]).toMatchObject({
        message: '1 is not a valid string or 1 is not a valid boolean',
        path: [longKey, 3_999]
      });
    }
  });
});

describe('deep input with many wrong items', () => {
  const DEPTH = 300;
  const WRONG_ITEMS = 1_500;

  type TreeNode = { value: string; children?: TreeNode[] };
  const mainTree: J.Decoder<TreeNode> = J.object<TreeNode>({
    value: J.string(),
    children: J.optional(J.array(J.lazy(() => mainTree)))
  });
  const miniTree: M.Decoder<TreeNode> = M.object<TreeNode>({
    value: M.string(),
    children: M.optional(M.array(M.lazy(() => miniTree)))
  });

  let input: unknown = {
    value: 'leaf',
    children: Array.from({ length: WRONG_ITEMS }, () => ({ value: 1 }))
  };
  for (let level = 0; level < DEPTH; level++) {
    input = { value: 'node', children: [input] };
  }

  // When each level copies the paths of all issues, this needs more time than the limit of the test runner.
  it('is decoded in a short time, with complete paths', () => {
    const pathToLeaf = Array.from({ length: DEPTH }, () => [
      'children',
      0
    ]).flat();
    for (const result of [mainTree.decode(input), M.decode(miniTree, input)]) {
      const issues = result.ok ? [] : result.issues;
      expect(issues).toHaveLength(WRONG_ITEMS);
      expect(issues[WRONG_ITEMS - 1]).toStrictEqual({
        code: 'invalid_type',
        message: '1 is not a valid string',
        path: [...pathToLeaf, 'children', WRONG_ITEMS - 1, 'value'],
        expected: 'string',
        received: 1
      });
    }
  });
});

describe('the text of a rejected value', () => {
  const textOf = (value: unknown): string => {
    const result = J.nullValue().decode(value);
    return result.ok
      ? ''
      : result.issues[0].message.replace(/ is not null$/, '');
  };
  const cut = (text: string): string =>
    text.length > 100 ? `${text.slice(0, 100)}...` : text;

  it.each<[string, unknown]>([
    ['empty values', [{}, [], '']],
    ['nested values', { a: [1, -0, 1.5, 1e21, true, null], b: { c: 'd' } }],
    ['text that needs an escape', ['"', '\\', '\n', '\u2028', '\ud800', 'é']],
    ['a key that needs an escape', { 'a"b\n': 1 }],
    [
      'values that JSON does not contain',
      [undefined, () => 1, Symbol('a'), NaN]
    ],
    ['properties that JSON leaves out', { a: undefined, b: () => 1, c: 2 }],
    ['an array with an empty position', [1, , 3]],
    ['toJSON', { date: new Date(0), own: { toJSON: () => ({ x: 1 }) } }],
    ['a property toJSON that is not a function', { toJSON: 1 }],
    [
      'a class instance',
      new (class {
        x = 1;
      })()
    ],
    [
      'a Map and an object without a prototype',
      [new Map(), Object.create(null)]
    ],
    ['a text of 98 characters', 'x'.repeat(98)],
    ['a text of 99 characters', 'x'.repeat(99)],
    ['100 characters', [Array(49).fill(1)]],
    ['101 characters', Array(50).fill(1)],
    ['a long text in an object', { a: { b: 'x'.repeat(200) }, c: 1 }],
    [
      'a small value with many keys',
      Object.fromEntries('abcdefghijklmnopqrst'.split('').map(key => [key, 1]))
    ],
    [
      'a large value with many keys',
      Object.fromEntries(
        Array.from({ length: 500 }, (_, i) => [`k${i}`, { i }])
      )
    ],
    ['a long key', { ['k'.repeat(200)]: 1 }],
    ['many values after a long one', ['x'.repeat(95), 1, 2, 3, 4, 5]],
    ['a pair of code units at the limit', ['x'.repeat(97) + '\u{1f600}']]
  ])('is the start of its JSON text: %s', (_, value) => {
    expect(textOf(value)).toBe(cut(JSON.stringify(value) ?? 'undefined'));
  });

  it('is complete for 33 nested levels, and shows a deeper value as "..."', () => {
    const nest = (depth: number): unknown =>
      JSON.parse('['.repeat(depth) + '1' + ']'.repeat(depth));
    expect(textOf(nest(33))).toBe(JSON.stringify(nest(33)));
    expect(textOf(nest(34))).toBe(`${'['.repeat(34)}"..."${']'.repeat(34)}`);
  });

  // `string()` rejects the value at each level. With the complete JSON text, this needs more time than the limit of the test runner.
  it('is created in a short time for a large value in a recursive oneOf', () => {
    const DEPTH = 1_000;
    const KEY_COUNT = 20_000;
    const main: J.Decoder<unknown> = J.oneOf<unknown>([
      J.string(),
      J.array(J.lazy(() => main)),
      J.record(J.number())
    ]);
    const mini: M.Decoder<unknown> = M.oneOf<unknown>([
      M.string(),
      M.array(M.lazy(() => mini)),
      M.record(M.number())
    ]);
    let input: unknown = Object.fromEntries([
      // Not a function, so it must not select the complete JSON text.
      ['toJSON', 0],
      ...Array.from({ length: KEY_COUNT }, (_, index) => [
        `key ${index}`,
        index
      ])
    ]);
    for (let level = 0; level < DEPTH; level++) {
      input = [input];
    }
    expect(main.decode(input).ok).toBe(true);
    expect(M.decode(mini, input).ok).toBe(true);
  });
});

describe('decode() does not catch', () => {
  it('an exception from a map callback', () => {
    const decoder = J.string().map(() => {
      throw new Error('from the callback');
    });
    expect(() => decoder.decode('x')).toThrow('from the callback');
  });

  it('an exception from a getter that a decoder reads', () => {
    const json = {
      get id() {
        throw new Error('from the getter');
      }
    };
    expect(() => J.object({ id: J.string() }).decode(json)).toThrow(
      'from the getter'
    );
  });

  it('a call stack overflow in a recursive decoder', () => {
    type Tree = { child: Tree };
    // Built once, outside the `lazy` callback. Vitest reads `J.object` through a getter,
    // and an overflow inside that getter gives a TypeError instead of a RangeError.
    const treeDecoder: J.Decoder<Tree> = J.object<Tree>({
      child: J.lazy(() => treeDecoder)
    });
    const circularTree: Record<string, unknown> = {};
    circularTree.child = circularTree;
    expect(() => treeDecoder.decode(circularTree)).toThrow(RangeError);
  });

  it('a call stack overflow when allOf merges circular objects', () => {
    const decoder = J.allOf([J.unknown(), J.unknown()]);
    expect(() => decoder.decode(createCircular())).toThrow(RangeError);
  });
});
