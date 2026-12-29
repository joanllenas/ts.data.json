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
        message: '"green" is not a valid enum value',
        path: [],
        expected: '"red", "blue"',
        received: 'green'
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
        expected: '"a", "b"',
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
    expect(issuesOf(decoder.decode({ user: {} }))).toStrictEqual([
      {
        code: 'invalid_type',
        message: 'undefined is not a valid string',
        path: ['user', 'name'],
        expected: 'string',
        received: undefined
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

describe('oneOf issues that share a path', () => {
  const joinedIssueOf = (decoders: J.Decoder<unknown>[], input: unknown) => {
    const [summary, joined, ...others] = issuesOf(
      J.oneOf<unknown>(decoders).decode(input)
    );
    expect(summary).toStrictEqual({
      code: 'no_match',
      message: `no alternative matched (tried ${decoders.length})`,
      path: [],
      received: input
    });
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
    const decoder = J.oneOf<unknown>([J.object({ id: J.string() })]);
    expect(issuesOf(decoder.decode({ id: 1 }))[1]).toStrictEqual({
      code: 'invalid_type',
      message: '1 is not a valid string',
      path: ['id'],
      expected: 'string',
      received: 1
    });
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
