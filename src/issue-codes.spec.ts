import { describe, expect, it } from 'vitest';
import * as J from './index';
import * as M from './mini';

// The full shape of an issue. The other specs name only `message` and `path`.
// `toStrictEqual` also fails for an extra field, and for a field that is present but undefined.

type Case = {
  name: string;
  main: J.Decoder<unknown>;
  mini: M.Decoder<unknown>;
  input: unknown;
  issues: J.DecodingIssue[];
};

const invalidType = (
  message: string,
  expected: string,
  received: unknown
): J.DecodingIssue => ({
  code: 'invalid_type',
  message,
  path: [],
  expected,
  received
});

const list = [1, 2, 3];
const nonEmptyObject = { a: 1 };
const objectWithNumberId = { id: 1 };

const cases: Case[] = [
  {
    name: 'string',
    main: J.string(),
    mini: M.string(),
    input: 5,
    issues: [invalidType('5 is not a valid string', 'string', 5)]
  },
  {
    name: 'number',
    main: J.number(),
    mini: M.number(),
    input: 'x',
    issues: [invalidType('"x" is not a valid number', 'number', 'x')]
  },
  {
    name: 'boolean',
    main: J.boolean(),
    mini: M.boolean(),
    input: undefined,
    issues: [
      invalidType('undefined is not a valid boolean', 'boolean', undefined)
    ]
  },
  {
    name: 'nullValue',
    main: J.nullValue(),
    mini: M.nullValue(),
    input: 1,
    issues: [invalidType('1 is not null', 'null', 1)]
  },
  {
    name: 'undefinedValue',
    main: J.undefinedValue(),
    mini: M.undefinedValue(),
    input: 1,
    issues: [invalidType('1 is not undefined', 'undefined', 1)]
  },
  {
    name: 'array',
    main: J.array(J.string()),
    mini: M.array(M.string()),
    input: 1,
    issues: [invalidType('1 is not a valid array', 'array', 1)]
  },
  {
    name: 'object',
    main: J.object({}),
    mini: M.object({}),
    input: 1,
    issues: [invalidType('1 is not a valid object', 'object', 1)]
  },
  {
    name: 'emptyObject',
    main: J.emptyObject(),
    mini: M.emptyObject(),
    input: nonEmptyObject,
    issues: [
      invalidType(
        '{"a":1} is not a valid empty object',
        'empty object',
        nonEmptyObject
      )
    ]
  },
  {
    name: 'literal',
    main: J.literal('admin'),
    mini: M.literal('admin'),
    input: 'guest',
    issues: [
      {
        code: 'invalid_literal',
        message: '"guest" is not exactly "admin"',
        path: [],
        expected: '"admin"',
        received: 'guest'
      }
    ]
  },
  {
    name: 'enumeration',
    main: J.enumeration({ Red: 'red', Blue: 'blue' }),
    mini: M.enumeration({ Red: 'red', Blue: 'blue' }),
    input: 'green',
    issues: [
      {
        code: 'invalid_enum_value',
        message: 'must be one of "red", "blue", but got "green"',
        path: [],
        expected: 'one of "red", "blue"',
        received: 'green'
      }
    ]
  },
  {
    name: 'literals',
    main: J.literals(['a', 1, null]),
    mini: M.literals(['a', 1, null]),
    input: 'b',
    issues: [
      {
        code: 'invalid_literal',
        message: 'must be one of "a", 1, null, but got "b"',
        path: [],
        expected: 'one of "a", 1, null',
        received: 'b'
      }
    ]
  },
  {
    name: 'oneOf',
    main: J.oneOf([J.string(), J.object({ id: J.string() })]),
    mini: M.oneOf([M.string(), M.object({ id: M.string() })]),
    input: objectWithNumberId,
    issues: [
      {
        code: 'no_match',
        message:
          'no alternative matched ({"id":1} is not a valid string; id: 1 is not a valid string)',
        path: [],
        received: objectWithNumberId,
        alternatives: [
          invalidType(
            '{"id":1} is not a valid string',
            'string',
            objectWithNumberId
          ),
          {
            ...invalidType('1 is not a valid string', 'string', 1),
            path: ['id']
          }
        ]
      }
    ]
  },
  {
    name: 'tuple with the wrong length',
    main: J.tuple([J.number(), J.number()]),
    mini: M.tuple([M.number(), M.number()]),
    input: list,
    issues: [
      {
        code: 'invalid_length',
        message: 'tuple received 3 items but expected 2',
        path: [],
        expected: '2 items',
        received: list
      }
    ]
  },
  {
    name: 'objectStrict with an unknown key',
    main: J.objectStrict({}),
    mini: M.objectStrict({}),
    input: { extra: 1 },
    issues: [
      {
        code: 'unknown_key',
        message: 'Unknown key "extra" found in strict object',
        path: ['extra']
      }
    ]
  },
  {
    name: 'discriminatedUnion with an unknown tag',
    main: J.discriminatedUnion('kind', { a: J.object({}), b: J.object({}) }),
    mini: M.discriminatedUnion('kind', { a: M.object({}), b: M.object({}) }),
    input: { kind: 'c' },
    issues: [
      {
        code: 'invalid_tag',
        message: '"kind" must be one of "a", "b", but got "c"',
        path: ['kind'],
        expected: 'one of "a", "b"',
        received: 'c'
      }
    ]
  },
  {
    name: 'fail',
    main: J.fail('Ouch!'),
    mini: M.fail('Ouch!'),
    input: 1,
    issues: [{ code: 'custom', message: 'Ouch!', path: [] }]
  }
];

const issuesOf = (result: J.Result<unknown>) =>
  result.ok ? [] : result.issues;

describe('issue codes', () => {
  for (const { name, main, mini, input, issues } of cases) {
    it(name, () => {
      expect(issuesOf(main.decode(input))).toStrictEqual(issues);
      expect(issuesOf(M.decode(mini, input))).toStrictEqual(issues);
    });
  }

  it('keeps the rejected value itself in received', () => {
    const input = { a: 1 };
    const [issue] = issuesOf(J.string().decode(input));
    expect(issue.received).toBe(input);
  });

  it('keeps every field when an outer decoder extends the path', () => {
    const decoder = J.object({ user: J.object({ name: J.string() }) });
    expect(issuesOf(decoder.decode({ user: { name: 1 } }))).toStrictEqual([
      {
        code: 'invalid_type',
        message: '1 is not a valid string',
        path: ['user', 'name'],
        expected: 'string',
        received: 1
      }
    ]);
  });

  it('does not run a getter on an unknown key', () => {
    const input = {
      get extra() {
        throw new Error('from the getter');
      }
    };
    expect(issuesOf(J.objectStrict({}).decode(input))).toHaveLength(1);
  });
});

describe('missing_key', () => {
  const missingKey = (key: string, expected: string): J.DecodingIssue => ({
    code: 'missing_key',
    message: `missing key, expected ${expected}`,
    path: [key],
    expected
  });

  it('is reported by every decoder that reads a key', () => {
    const kinds = { a: J.object({}), b: J.object({}) };
    for (const decoder of [
      J.object({ kind: J.literals(['a', 'b']) }),
      J.objectStrict({ kind: J.literals(['a', 'b']) }),
      J.discriminatedUnion('kind', kinds)
    ]) {
      expect(issuesOf(decoder.decode({}))).toStrictEqual([
        missingKey('kind', 'one of "a", "b"')
      ]);
    }
  });

  it('is one issue with the accepted types when the field is a oneOf', () => {
    const decoder = J.object({ id: J.oneOf([J.string(), J.number()]) });
    expect(issuesOf(decoder.decode({}))).toStrictEqual([
      missingKey('id', 'string or number')
    ]);
  });

  it('has no expected when the decoder cannot describe the accepted value', () => {
    const decoder = J.object({
      id: J.oneOf([J.string(), J.fail('Ouch!')])
    });
    expect(issuesOf(decoder.decode({}))).toStrictEqual([
      { code: 'missing_key', message: 'missing key', path: ['id'] }
    ]);
  });

  it('names the JSON key when fromKey makes it different from the property', () => {
    const decoder = J.object({
      firstName: { fromKey: 'first_name', decoder: J.string() }
    });
    expect(issuesOf(decoder.decode({ firstName: 'Marty' }))).toStrictEqual([
      {
        code: 'missing_key',
        message: 'missing key "first_name", expected string',
        path: ['firstName'],
        expected: 'string'
      }
    ]);
  });

  it('is not used for a key with the value undefined', () => {
    const decoder = J.object({ name: J.string() });
    expect(issuesOf(decoder.decode({ name: undefined }))).toStrictEqual([
      {
        ...invalidType('undefined is not a valid string', 'string', undefined),
        path: ['name']
      }
    ]);
  });

  it('does not replace a custom issue', () => {
    const decoder = J.object({
      tier: J.unknown().flatMap(() => J.fail('Expected a tier'))
    });
    expect(issuesOf(decoder.decode({}))).toStrictEqual([
      J.customIssue('Expected a tier', ['tier'])
    ]);
  });
});

describe('a long list of accepted values', () => {
  const values = Array.from({ length: 500 }, (_, index) => `value ${index}`);
  const variants = Object.fromEntries(
    values.map(value => [value, J.object({})])
  );
  const expectedLength = 'one of '.length + 1000 + '...'.length;

  it.each([
    ['literals', J.literals(values), 'x'],
    ['enumeration', J.enumeration(Object.fromEntries(values.entries())), 'x'],
    [
      'discriminatedUnion',
      J.discriminatedUnion('kind', variants),
      { kind: 'x' }
    ]
  ])('is cut in the issue of %s', (_, decoder, input) => {
    const [issue] = issuesOf(decoder.decode(input));
    expect(issue.expected).toHaveLength(expectedLength);
    expect(issue.message).toContain(`must be ${issue.expected}, but got "x"`);
  });
});

describe('the alternatives of a oneOf issue', () => {
  const noMatchIssueOf = (decoder: J.Decoder<unknown>, input: unknown) => {
    const [issue, ...others] = issuesOf(decoder.decode(input));
    expect(issue.code).toBe('no_match');
    expect(others).toEqual([]);
    return issue;
  };

  it('have paths that start at the value that oneOf received', () => {
    const product = J.oneOf([J.string(), J.object({ id: J.string() })]);
    const decoder = J.object({ items: J.array(J.object({ product })) });
    const issue = noMatchIssueOf(decoder, { items: [{ product: {} }] });
    expect(issue.path).toEqual(['items', 0, 'product']);
    expect(issue.alternatives?.map(({ path }) => path)).toEqual([[], ['id']]);
  });

  it('contain the alternatives of a nested oneOf that received the same value', () => {
    const nested = J.oneOf([
      J.oneOf([J.string(), J.number()]),
      J.oneOf([J.boolean(), J.nullValue()])
    ]);
    const flat = J.oneOf([J.string(), J.number(), J.boolean(), J.nullValue()]);
    expect(nested.decode({})).toStrictEqual(flat.decode({}));
  });

  it('join the alternatives of nested oneOf decoders that read the same key', () => {
    const decoder = J.oneOf([
      J.object({ id: J.oneOf([J.string(), J.number()]) }),
      J.object({ id: J.boolean() })
    ]);
    const { alternatives } = noMatchIssueOf(decoder, { id: null });
    const message =
      'null is not a valid string or null is not a valid number or null is not a valid boolean';
    expect(alternatives).toStrictEqual([
      {
        code: 'no_match',
        message: `no alternative matched (${message})`,
        path: ['id'],
        expected: 'string or number or boolean',
        received: null,
        alternatives: [
          invalidType(message, 'string or number or boolean', null)
        ]
      }
    ]);
  });

  it('are not joined for a key and an index with the same text', () => {
    const issueAt = (segment: string | number) =>
      J.fail([J.customIssue('Ouch!', [segment])]);
    const decoder = J.oneOf([issueAt(1), issueAt('1'), issueAt(1)]);
    const { alternatives } = noMatchIssueOf(decoder, null);
    expect(alternatives?.map(({ path }) => path)).toEqual([[1], ['1']]);
  });

  it('are in the order in which their paths first fail', () => {
    const issuesAt = (...paths: string[][]) =>
      J.fail(paths.map(path => J.customIssue('Ouch!', path)));
    const decoder = J.oneOf([
      issuesAt(['a', 'b'], ['c']),
      issuesAt(['a'], ['a', 'b'], ['a', 'd'])
    ]);
    const { alternatives } = noMatchIssueOf(decoder, null);
    expect(alternatives?.map(({ path }) => path)).toEqual([
      ['a', 'b'],
      ['c'],
      ['a'],
      ['a', 'd']
    ]);
  });

  it('are complete when the message is cut', () => {
    const decoder = J.oneOf([J.array(J.number()), J.nullValue()]);
    const input = new Array(500).fill('x');
    const issue = noMatchIssueOf(decoder, input);
    expect(issue.message).toHaveLength(
      'no alternative matched ('.length + 1000 + '...)'.length
    );
    expect(issue.alternatives).toHaveLength(501);
  });
});

describe('oneOf failures that share a path', () => {
  const joinedIssueOf = (decoders: J.Decoder<unknown>[], input: unknown) => {
    const [issue] = issuesOf(J.oneOf<unknown>(decoders).decode(input));
    const [joined, ...others] = issue.alternatives ?? [];
    expect(others).toEqual([]);
    return joined;
  };

  it('keep the code when it is the same', () => {
    expect(joinedIssueOf([J.string(), J.number()], true)).toStrictEqual({
      code: 'invalid_type',
      message: 'true is not a valid string or true is not a valid number',
      path: [],
      expected: 'string or number',
      received: true
    });
  });

  it('get no_match when the codes are different', () => {
    expect(joinedIssueOf([J.literal('a'), J.number()], true)).toStrictEqual({
      code: 'no_match',
      message: 'true is not exactly "a" or true is not a valid number',
      path: [],
      expected: '"a" or number',
      received: true
    });
  });

  it('have no expected or received when one of them has none', () => {
    expect(joinedIssueOf([J.string(), J.fail('Ouch!')], true)).toStrictEqual({
      code: 'no_match',
      message: 'true is not a valid string or Ouch!',
      path: []
    });
  });

  it('have no received when the received values are different', () => {
    const decoders = [
      J.object({ id: { fromKey: 'a', decoder: J.string() } }),
      J.object({ id: { fromKey: 'b', decoder: J.string() } })
    ];
    expect(joinedIssueOf(decoders, { a: 1, b: 2 })).toStrictEqual({
      code: 'invalid_type',
      message: '1 is not a valid string or 2 is not a valid string',
      path: ['id'],
      expected: 'string'
    });
  });

  it('stay unchanged when only one alternative reports them', () => {
    const decoders = [J.object({ id: J.string() })];
    expect(joinedIssueOf(decoders, { id: 1 })).toStrictEqual({
      code: 'invalid_type',
      message: '1 is not a valid string',
      path: ['id'],
      expected: 'string',
      received: 1
    });
  });
});

describe('issues from every decoder that contains others', () => {
  /** The two `Decoder` types are incompatible on purpose, so the shared schema calls need one cast. */
  const build = (schemas: typeof J) => {
    const { string } = schemas;
    return schemas.object({
      array: schemas.array(schemas.array(string())),
      tuple: schemas.tuple([string(), schemas.record(string())]),
      strict: schemas.objectStrict({ id: string(), name: string() }),
      renamed: { fromKey: 'json_name', decoder: schemas.array(string()) },
      all: schemas.allOf([
        schemas.object({ a: string() }),
        schemas.object({ b: schemas.array(string()) })
      ]),
      union: schemas.discriminatedUnion('kind', {
        a: schemas.object({ items: schemas.array(string()) })
      }),
      wrapped: schemas.optional(
        schemas.nullable(schemas.lazy(() => schemas.array(string())))
      ),
      custom: schemas.array(
        schemas.fail([
          schemas.customIssue('first', ['x', 0]),
          schemas.customIssue('second')
        ])
      )
    });
  };
  const main = build(J);
  const mini = build(M as unknown as typeof J) as unknown as M.Decoder<unknown>;
  const input = {
    array: [['a', 1], 2, [3]],
    tuple: [4, { key: 5 }],
    strict: { extra: true, name: 6 },
    json_name: [7],
    all: { a: 8, b: [9] },
    union: { kind: 'a', items: [10] },
    wrapped: [11],
    custom: [12]
  };
  const expectedTexts = [
    'array[0][1]: 1 is not a valid string',
    'array[1]: 2 is not a valid array',
    'array[2][0]: 3 is not a valid string',
    'tuple[0]: 4 is not a valid string',
    'tuple[1].key: 5 is not a valid string',
    'strict.extra: Unknown key "extra" found in strict object',
    'strict.id: missing key, expected string',
    'strict.name: 6 is not a valid string',
    'renamed[0]: 7 is not a valid string',
    'all.a: 8 is not a valid string',
    'all.b[0]: 9 is not a valid string',
    'union.items[0]: 10 is not a valid string',
    'wrapped[0]: 11 is not a valid string',
    'custom[0].x[0]: first',
    'custom[0]: second'
  ];

  /** Puts the decoders and the input inside `depth` arrays. Long paths are built in a different way than short ones. */
  const nestedIn = (depth: number) => {
    let nested: {
      main: J.Decoder<unknown>;
      mini: M.Decoder<unknown>;
      input: unknown;
    } = { main, mini, input };
    for (let level = 0; level < depth; level++) {
      nested = {
        main: J.array<unknown>(nested.main),
        mini: M.array<unknown>(nested.mini),
        input: [nested.input]
      };
    }
    const prefix = '[0]'.repeat(depth);
    const separator = depth === 0 ? '' : '.';
    const texts = expectedTexts.map(text => `${prefix}${separator}${text}`);
    return { ...nested, texts };
  };

  for (const depth of [0, 28, 29, 30, 31, 32, 33, 100]) {
    describe(`inside ${depth} arrays`, () => {
      const nested = nestedIn(depth);

      it('have the complete path, in the order of the fields', () => {
        for (const result of [
          nested.main.decode(nested.input),
          M.decode(nested.mini, nested.input)
        ]) {
          expect(issuesOf(result).map(J.formatIssue)).toEqual(nested.texts);
        }
      });

      it('are the same in a plain result and in a direct call of a mini decoder', () => {
        const direct = () => nested.mini(nested.input);
        const result = M.decode(nested.mini, nested.input);
        expect(direct()).toStrictEqual(result);
        expect(JSON.stringify(direct())).toBe(JSON.stringify(result));
        expect(structuredClone(direct())).toStrictEqual(result);
        // `decode()` returns the list itself and not a getter, so a debugger or `console.log` shows it.
        for (const plain of [nested.main.decode(nested.input), result]) {
          const property = Object.getOwnPropertyDescriptor(plain, 'issues');
          expect(property?.value).toHaveLength(expectedTexts.length);
        }
      });
    });
  }

  it('can be an empty list, and the result is still a failure', () => {
    const failure = { ok: false, issues: [] };
    for (const decoder of [J.array(J.fail([])), J.tuple([J.fail([])])]) {
      expect(decoder.decode([1])).toStrictEqual(failure);
    }
    for (const decoder of [
      J.object({ id: J.fail([]) }),
      J.record(J.fail([])),
      J.allOf([J.unknown(), J.fail([])])
    ]) {
      expect(decoder.decode({ id: 1 })).toStrictEqual(failure);
    }
  });

  it('are not changed by a decoder that contains them', () => {
    const shared = [J.customIssue('Ouch!', ['x'])];
    const decoder = J.array(J.object({ id: J.fail(shared) }));
    const first = issuesOf(decoder.decode([{ id: 1 }, { id: 2 }]));
    expect(first.map(({ path }) => path)).toEqual([
      [0, 'id', 'x'],
      [1, 'id', 'x']
    ]);
    expect(shared).toEqual([J.customIssue('Ouch!', ['x'])]);
  });
});

describe('customIssue', () => {
  it('has the code custom and the root path', () => {
    expect(J.customIssue('Ouch!')).toStrictEqual({
      code: 'custom',
      message: 'Ouch!',
      path: []
    });
  });

  it('accepts a path', () => {
    expect(M.customIssue('Ouch!', ['a', 0]).path).toEqual(['a', 0]);
  });
});

describe('Standard Schema issues', () => {
  it('contain only message and path', () => {
    expect(J.string()['~standard'].validate(1)).toStrictEqual({
      issues: [{ message: '1 is not a valid string', path: undefined }]
    });
  });
});
