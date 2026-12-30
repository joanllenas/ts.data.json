import { describe, expect, it } from 'vitest';
import * as J from './index';
import * as M from './mini';

// Small JSON input that made 4.4.2 run for many seconds, or made `parse()` throw a RangeError.
// Every case runs through both entry points.

type Issues = ReadonlyArray<{
  message: string;
  path: ReadonlyArray<string | number>;
}>;

type Schemas = typeof J & {
  /** Creates a decoder from a function that the user wrote. */
  custom(decode: (json: any) => J.Result<any>): J.Decoder<any>;
};

const mainSchemas: Schemas = {
  ...J,
  custom: decode => new J.Decoder(decode)
};
// The two `Decoder` types are incompatible on purpose, so the shared schema calls need one cast.
const miniSchemas = { ...M, custom: (decode: unknown) => decode };

const both = (build: (schemas: Schemas) => J.Decoder<any>) => ({
  main: build(mainSchemas),
  mini: build(
    miniSchemas as unknown as Schemas
  ) as unknown as M.Decoder<unknown>
});

type Decoders = ReturnType<typeof both>;

/** The result of each entry point for the same input. */
const resultsOf = ({ main, mini }: Decoders, json: unknown) => [
  main.decode(json),
  M.decode(mini, json)
];

/** The issues that each entry point returns for the same input. */
const issuesOf = (decoders: Decoders, json: unknown): Issues[] =>
  resultsOf(decoders, json).map(result => (result.isOk() ? [] : result.issues));

/** The errors of `parse()` and `decodePromise()` of each entry point. */
const errorsOf = async ({ main, mini }: Decoders, json: unknown) => {
  const errors: Error[] = [];
  for (const run of [
    async () => main.parse(json),
    async () => M.parse(mini, json),
    () => main.decodePromise(json),
    () => M.decodePromise(mini, json)
  ]) {
    await run().catch((error: Error) => errors.push(error));
  }
  return errors;
};

const nestedJson = (
  open: string,
  middle: string,
  close: string,
  levels: number
): unknown => JSON.parse(open.repeat(levels) + middle + close.repeat(levels));

/** A string, or a list of values of the same kind. */
const textOrList = both(schemas => {
  const value: J.Decoder<unknown> = schemas.oneOf<unknown>([
    schemas.string(),
    schemas.array(schemas.lazy(() => value))
  ]);
  return value;
});

/** The orders of three alternatives in which each one is first, in the middle and last. */
const ORDERS = [
  ['not', 'number', 'names'],
  ['number', 'names', 'not'],
  ['names', 'not', 'number']
] as const;

/** A syntax tree. Each node has another decoder for `arg` in each alternative, so all of them fail at the same key. */
const syntaxTree = (
  order: ReadonlyArray<'not' | 'number' | 'names'>,
  namesOf: (schemas: Schemas) => J.Decoder<unknown> = schemas =>
    schemas.array(schemas.string())
) =>
  both(schemas => {
    const node: J.Decoder<unknown> = schemas.lazy(() => tree);
    const args = {
      not: node,
      number: schemas.number(),
      names: namesOf(schemas)
    };
    const tree: J.Decoder<unknown> = schemas.oneOf<unknown>(
      order.map(type =>
        schemas.object({
          type: schemas.literal(type),
          arg: args[type] as J.Decoder<unknown>
        })
      )
    );
    return tree;
  });

/** 4.4.2 needs more time than this on a fast computer. Now each case needs less than one second. */
const TIME_LIMIT = 5_000;

describe('small input that needed many seconds', () => {
  it(
    'decodes many wrong items at the end of a recursive decoder',
    () => {
      const levels = 500;
      const itemCount = 4_000;
      const decoders = both(schemas => {
        const node: J.Decoder<unknown> = schemas.object({
          items: schemas.array(schemas.lazy(() => node))
        });
        return node;
      });
      const json = nestedJson(
        '{"items":[',
        Array(itemCount).fill(1).join(','),
        ']}',
        levels
      );
      const parentPath = Array(levels - 1)
        .fill(['items', 0])
        .flat();
      for (const issues of issuesOf(decoders, json)) {
        expect(issues.length).toBe(itemCount);
        expect(issues[0]).toEqual({
          message: '1 is not a valid object',
          path: [...parentPath, 'items', 0]
        });
        expect(issues[itemCount - 1]).toEqual({
          message: '1 is not a valid object',
          path: [...parentPath, 'items', itemCount - 1]
        });
      }
    },
    TIME_LIMIT
  );

  it(
    'decodes many wrong items at the end of a recursive oneOf',
    () => {
      const levels = 500;
      const itemCount = 4_000;
      const json = nestedJson(
        '[',
        Array(itemCount).fill(1).join(','),
        ']',
        levels
      );
      for (const issues of issuesOf(textOrList, json)) {
        // One issue for each item and for each array, and the summary.
        expect(issues.length).toBe(itemCount + levels + 1);
        expect(issues[issues.length - 1]).toEqual({
          message:
            'no alternative matched (tried 2) or 1 is not a valid string or 1 is not a valid array',
          path: [...Array(levels - 1).fill(0), itemCount - 1]
        });
      }
    },
    TIME_LIMIT
  );

  it(
    'decodes many wrong items under a long key in a oneOf',
    () => {
      const key = 'k'.repeat(65_000);
      const itemCount = 3_000;
      const decoders = both(schemas =>
        schemas.oneOf<unknown>([
          schemas.record(schemas.array(schemas.string())),
          schemas.string()
        ])
      );
      const json = JSON.parse(
        `{"${key}":[${Array(itemCount).fill(1).join(',')}]}`
      );
      for (const issues of issuesOf(decoders, json)) {
        // The summary and the message of `string()` come before and after the items.
        expect(issues.length).toBe(itemCount + 2);
        expect(issues[1].message).toBe('1 is not a valid string');
        expect(issues[1].path).toEqual([key, 0]);
        expect(issues[itemCount].path).toEqual([key, itemCount - 1]);
        expect(issues[itemCount + 1].path).toEqual([]);
      }
    },
    TIME_LIMIT
  );

  it(
    'decodes many unknown keys in a oneOf, and shows each message once',
    () => {
      const keyCount = 40_000;
      const decoders = both(schemas =>
        schemas.oneOf<unknown>([
          schemas.objectStrict({}),
          schemas.objectStrict({}),
          schemas.string()
        ])
      );
      const keys = Array.from({ length: keyCount }, (_, i) => `"k${i}":1`);
      const json = JSON.parse(`{${keys.join(',')}}`);
      for (const issues of issuesOf(decoders, json)) {
        expect(issues.length).toBe(2);
        expect(issues[1].message.split(' or ').length).toBe(keyCount + 1);
      }
    },
    TIME_LIMIT
  );

  for (const order of ORDERS) {
    it(
      `decodes many wrong items when all alternatives fail at the same key, in the order ${order.join(', ')}`,
      () => {
        const json = nestedJson(
          '{"type":"not","arg":',
          `{"type":"names","arg":[${Array(4_000).fill(1).join(',')}]}`,
          '}',
          500
        );
        for (const issues of issuesOf(syntaxTree(order), json)) {
          // The summary, two issues for each level, two for the last node and one for each item.
          expect(issues.length).toBe(1 + 2 * 500 + 2 + 4_000);
          expect(
            issues.filter(
              issue =>
                issue.message === '1 is not a valid string' &&
                issue.path.length === 502
            ).length
          ).toBe(4_000);
        }
      },
      TIME_LIMIT
    );
  }

  it('cuts each value in the messages of a recursive oneOf', () => {
    const levels = 20;
    const decoders = both(schemas => {
      const value: J.Decoder<unknown> = schemas.oneOf<unknown>([
        schemas.string(),
        schemas.object({ next: schemas.lazy(() => value) })
      ]);
      return value;
    });
    const json = nestedJson(
      '{"next":',
      `[${Array(100_000).fill(1).join(',')}]`,
      '}',
      levels
    );
    for (const issues of issuesOf(decoders, json)) {
      const atRoot = issues.find(({ message }) => message.startsWith('{'));
      expect(atRoot).toEqual({
        message: `${JSON.stringify(json).slice(0, 10_000)}... is not a valid string`,
        path: []
      });
      for (const { message } of issues) {
        expect(message.length).toBeLessThan(21_000);
      }
    }
  });
});

describe('the message of parse() and decodePromise()', () => {
  it('is cut at 1,000,000 characters, and the cause contains all issues', async () => {
    const key = 'k'.repeat(10_000);
    const itemCount = 60_000;
    const decoders = both(schemas =>
      schemas.record(schemas.array(schemas.string()))
    );
    const json = JSON.parse(
      `{"${key}":[${Array(itemCount).fill(1).join(',')}]}`
    );
    const errors = await errorsOf(decoders, json);
    expect(errors.length).toBe(4);
    for (const { message, cause } of errors) {
      expect(message.length).toBe(1_000_003);
      expect(
        message.startsWith(
          `${key}[0]: 1 is not a valid string; ${key}[1]: 1 is not`
        )
      ).toBe(true);
      expect(message.endsWith('...')).toBe(true);
      expect((cause as Issues).length).toBe(itemCount);
      expect((cause as Issues)[itemCount - 1].path).toEqual([
        key,
        itemCount - 1
      ]);
    }
  });

  it('is complete with 1,000,000 characters', async () => {
    const text = 'x'.repeat(1_000_000);
    for (const { message } of await errorsOf(
      both(schemas => schemas.fail(text)),
      1
    )) {
      expect(message === text).toBe(true);
    }
  });

  it('is cut with 1,000,001 characters', async () => {
    const text = 'x'.repeat(1_000_001);
    for (const { message } of await errorsOf(
      both(schemas => schemas.fail(text)),
      1
    )) {
      expect(message === `${text.slice(0, 1_000_000)}...`).toBe(true);
    }
  });

  it('is cut with 1,000,001 characters in several issues', async () => {
    const first = 'x'.repeat(999_990);
    const decoders = both(schemas =>
      schemas.allOf([schemas.fail(first), schemas.fail('123456789')])
    );
    for (const { message } of await errorsOf(decoders, {})) {
      expect(message === `${first}; 12345678...`).toBe(true);
    }
  });
});

describe('the text of a rejected value', () => {
  const string = both(schemas => schemas.string());
  const number = both(schemas => schemas.number());

  // The text around `fill` has a different length in each case.
  const shapes: Array<{
    name: string;
    decoders: Decoders;
    type: string;
    before: string;
    after: string;
  }> = [
    {
      name: 'a string',
      decoders: number,
      type: 'number',
      before: '"',
      after: '"'
    },
    {
      name: 'an object',
      decoders: string,
      type: 'string',
      before: '{"a":1,"b":"',
      after: '"}'
    }
  ];

  for (const { name, decoders, type, before, after } of shapes) {
    for (const length of [9_999, 10_000, 10_001, 200_000]) {
      it(`shows the first 10,000 characters of ${name} with ${length} characters`, () => {
        const fill = 'x'.repeat(length - before.length - after.length);
        const text = before + fill + after;
        const shown = length > 10_000 ? `${text.slice(0, 10_000)}...` : text;
        for (const issues of issuesOf(decoders, JSON.parse(text))) {
          expect(issues).toEqual([
            { message: `${shown} is not a valid ${type}`, path: [] }
          ]);
        }
      });
    }
  }

  it('is cut in the message about an unknown tag', () => {
    const decoders = both(schemas =>
      schemas.discriminatedUnion('kind', { x: schemas.object({}) })
    );
    const json = JSON.parse(`{"kind":["${'k'.repeat(20_000)}"]}`);
    const text = JSON.stringify(json.kind).slice(0, 10_000);
    for (const issues of issuesOf(decoders, json)) {
      expect(issues).toEqual([
        {
          message: `"kind" must be one of "x", but got ${text}...`,
          path: ['kind']
        }
      ]);
    }
  });

  it('is short when 50 alternatives reject the same long text', () => {
    const decoders = both(schemas =>
      schemas.oneOf(
        Array.from({ length: 50 }, (_, i) =>
          schemas.object({ name: schemas.literal(`name ${i}`) })
        )
      )
    );
    const json = JSON.parse(`{"name":"${'x'.repeat(1_000_000)}"}`);
    for (const issues of issuesOf(decoders, json)) {
      expect(issues.length).toBe(2);
      expect(issues[1].path).toEqual(['name']);
      expect(issues[1].message.length).toBeLessThan(510_000);
    }
  });
});

describe('the issues of nested decoders', () => {
  type Level = {
    wrap: (schemas: Schemas, inner: J.Decoder<any>) => J.Decoder<any>;
    json: (inner: unknown) => unknown;
    segments: Array<string | number>;
  };
  const inKey = (inner: unknown) => ({ key: inner });
  const inList = (inner: unknown) => [inner];
  const levelsByName: Record<string, Level> = {
    array: {
      wrap: (schemas, inner) => schemas.array(inner),
      json: inList,
      segments: [0]
    },
    tuple: {
      wrap: (schemas, inner) => schemas.tuple([inner]),
      json: inList,
      segments: [0]
    },
    object: {
      wrap: (schemas, inner) => schemas.object({ key: inner }),
      json: inKey,
      segments: ['key']
    },
    objectStrict: {
      wrap: (schemas, inner) => schemas.objectStrict({ key: inner }),
      json: inKey,
      segments: ['key']
    },
    record: {
      wrap: (schemas, inner) => schemas.record(inner),
      json: inKey,
      segments: ['key']
    },
    discriminatedUnion: {
      wrap: (schemas, inner) =>
        schemas.discriminatedUnion('kind', {
          x: schemas.object({ key: inner })
        }),
      json: inner => ({ kind: 'x', key: inner }),
      segments: ['key']
    },
    'allOf, optional, nullable and lazy': {
      wrap: (schemas, inner) =>
        schemas.allOf([
          schemas.optional(
            schemas.nullable(schemas.lazy(() => schemas.array(inner)))
          )
        ]),
      json: inList,
      segments: [0]
    }
  };

  // 32 segments and more had a separate code path in 4.4.1, and issues are copied for up to 8 levels.
  for (const [name, { wrap, json: wrapJson, segments }] of Object.entries(
    levelsByName
  )) {
    it(`have complete paths and keep their order in ${name}`, () => {
      for (const levels of [1, 7, 8, 9, 10, 31, 32, 33]) {
        const decoders = both(schemas => {
          let decoder: J.Decoder<any> = schemas.object({
            a: schemas.string(),
            b: schemas.array(schemas.number())
          });
          for (let i = 0; i < levels; i++) {
            decoder = wrap(schemas, decoder);
          }
          return decoder;
        });
        let json: unknown = JSON.parse('{"a":1,"b":[1,"x",null]}');
        for (let i = 0; i < levels; i++) {
          json = wrapJson(json);
        }
        const parentPath = Array(levels).fill(segments).flat();
        for (const issues of issuesOf(decoders, json)) {
          expect(issues).toEqual([
            {
              message: '1 is not a valid string',
              path: [...parentPath, 'a']
            },
            {
              message: '"x" is not a valid number',
              path: [...parentPath, 'b', 1]
            },
            {
              message: 'null is not a valid number',
              path: [...parentPath, 'b', 2]
            }
          ]);
        }
      }
    });
  }

  it('are ignored when a custom decoder fails without issues', () => {
    const decoders = both(schemas => {
      const noIssues = schemas.custom(() => J.err([]));
      return schemas.object({
        array: schemas.array(noIssues),
        tuple: schemas.tuple([noIssues, schemas.number()]),
        record: schemas.record(noIssues),
        key: noIssues
      });
    });
    const json = JSON.parse('{"array":[1,2],"tuple":[1,2],"record":{"a":1}}');
    for (const result of resultsOf(decoders, json)) {
      expect(result.isOk() && result.value).toEqual({
        array: [],
        tuple: [2],
        record: {}
      });
    }
  });

  it('are correct when a custom decoder uses the same list for each failure', () => {
    const decoders = both(schemas => {
      const list: Array<{ message: string; path: number[] }> = [];
      return schemas.array(
        schemas.custom(json => {
          list.length = 0;
          list.push({ message: `wrong ${json}`, path: [json] });
          return J.err(list);
        })
      );
    });
    for (const issues of issuesOf(decoders, JSON.parse('[1,2]'))) {
      expect(issues).toEqual([
        { message: 'wrong 1', path: [0, 1] },
        { message: 'wrong 2', path: [1, 2] }
      ]);
    }
  });

  it('have one joined message for each path in a recursive oneOf', () => {
    const summary = 'no alternative matched (tried 2)';
    const rejectionOf = (value: unknown) =>
      `${JSON.stringify(value)} is not a valid string`;
    /** The issues below `list`, in the order of the values in the text. */
    const expectedIssues = (list: unknown[], path: number[]): Issues =>
      list.flatMap((value, index) => {
        const valuePath = [...path, index];
        if (typeof value === 'string') {
          return [];
        }
        return Array.isArray(value)
          ? [
              {
                message: `${summary} or ${rejectionOf(value)}`,
                path: valuePath
              },
              ...expectedIssues(value, valuePath)
            ]
          : [
              {
                message: `${summary} or ${rejectionOf(value)} or ${JSON.stringify(value)} is not a valid array`,
                path: valuePath
              }
            ];
      });

    for (const levels of [1, 2, 8, 9, 10, 11, 20]) {
      let json = JSON.parse('[1,"a",null]');
      for (let i = 0; i < levels; i++) {
        json = i % 3 === 0 ? [true, json, i, 'a'] : ['a', json];
      }
      for (const issues of issuesOf(textOrList, json)) {
        expect(issues).toEqual([
          { message: summary, path: [] },
          { message: rejectionOf(json), path: [] },
          ...expectedIssues(json, [])
        ]);
      }
    }
  });

  it('are joined when two alternatives fail below the same key', () => {
    const decoders = both(schemas => {
      const nested = (inner: J.Decoder<any>) => {
        let decoder = inner;
        for (let i = 0; i < 10; i++) {
          decoder = schemas.array(decoder);
        }
        return schemas.object({ key: decoder });
      };
      return schemas.oneOf([
        nested(schemas.string()),
        nested(schemas.object({ a: schemas.string() })),
        nested(schemas.number())
      ]);
    });
    const json = { key: nestedJson('[', '{"a":1},"x"', ']', 10) };
    const path = ['key', ...Array(9).fill(0)];
    for (const issues of issuesOf(decoders, json)) {
      expect(issues).toEqual([
        { message: 'no alternative matched (tried 3)', path: [] },
        {
          message:
            '{"a":1} is not a valid string or {"a":1} is not a valid number',
          path: [...path, 0]
        },
        { message: '1 is not a valid string', path: [...path, 0, 'a'] },
        {
          message: '"x" is not a valid object or "x" is not a valid number',
          path: [...path, 1]
        }
      ]);
    }
  });

  for (const order of ORDERS) {
    it(`keep their order and join each message once when all alternatives fail at the same key, in the order ${order.join(', ')}`, () => {
      const summary = 'no alternative matched (tried 3)';
      // Two alternatives reject `arg` with the same message.
      const decoders = syntaxTree(order, schemas => schemas.number());
      /** The issues of one node, without the summary of the oneOf. */
      const expectedIssues = (
        node: any,
        path: ReadonlyArray<string>
      ): Issues => {
        const typeIssue = {
          message: order
            .filter(type => type !== 'not')
            .map(type => `"not" is not exactly "${type}"`)
            .join(' or '),
          path: [...path, 'type']
        };
        const argPath = [...path, 'arg'];
        const isNode = typeof node.arg === 'object';
        const rejection = `${JSON.stringify(node.arg)} is not a valid number`;
        const nodeRejection = isNode
          ? summary
          : `${summary} or "x" is not a valid object`;
        const argIssue = {
          message: (order[0] === 'not'
            ? [nodeRejection, rejection]
            : [rejection, nodeRejection]
          ).join(' or '),
          path: argPath
        };
        const inner = isNode ? expectedIssues(node.arg, argPath) : [];
        // Each path has the place of the first alternative that reports it.
        return order[0] === 'not'
          ? [argIssue, ...inner, typeIssue]
          : [typeIssue, argIssue, ...inner];
      };

      for (const levels of [1, 2, 8, 9, 10, 11, 20]) {
        const json = nestedJson('{"type":"not","arg":', '"x"', '}', levels);
        for (const issues of issuesOf(decoders, json)) {
          expect(issues).toEqual([
            { message: summary, path: [] },
            ...expectedIssues(json, [])
          ]);
        }
      }
    });
  }

  it('are the same with complete paths at each level when an alternative fails inside the issues of another one', () => {
    /** Creates the tree with the alternatives in different orders, and with a oneOf directly inside a oneOf. */
    const treeOf = (
      { array, lazy, number, object, oneOf, string }: Schemas,
      form: number,
      wrap: (tree: J.Decoder<unknown>) => J.Decoder<unknown> = tree => tree
    ) => {
      const node: J.Decoder<unknown> = lazy(() => tree);
      const recursive = object({ arg: array(node) });
      const keyA = object({
        arg: array(object({ arg: array(object({ a: string() })) }))
      });
      const keyB = object({
        arg: array(object({ arg: array(number()), b: string() }))
      });
      const forms = [
        [recursive, keyA, keyB],
        [keyB, keyA, recursive],
        [oneOf<unknown>([recursive, keyA]), keyB],
        [keyB, oneOf<unknown>([keyA, recursive])],
        [
          object({ arg: string() }),
          oneOf<unknown>([object({ arg: node }), object({ arg: number() })])
        ]
      ];
      const tree = wrap(oneOf<unknown>(forms[form]));
      return tree;
    };
    for (const form of [0, 1, 2, 3, 4]) {
      const decoders = both(schemas => treeOf(schemas, form));
      // A function of the user receives issues with complete paths.
      const reference = treeOf(
        mainSchemas,
        form,
        tree => new J.Decoder(json => tree.decode(json))
      );
      for (const levels of [1, 4, 5, 6, 7, 12]) {
        for (const json of [
          nestedJson('{"arg":[', '"x",{"a":1}', ',2]}', levels),
          nestedJson('{"arg":', 'true', '}', 2 * levels)
        ]) {
          // An `Err` has only the property `issues`, so an accepted value fails here.
          const expected = { ...reference.decode(json) };
          for (const issues of issuesOf(decoders, json)) {
            expect({ issues }).toEqual(expected);
          }
        }
      }
    }
  });

  it('do not change when a oneOf uses the list of a custom decoder two times', () => {
    const list = [{ message: 'custom', path: ['a'] }];
    const decoders = both(schemas =>
      schemas.oneOf<unknown>([
        schemas.custom(() => J.err(list)),
        schemas.object({ a: schemas.string() })
      ])
    );
    const first = issuesOf(decoders, { a: 1 });
    for (const issues of [...first, ...issuesOf(decoders, { a: 1 })]) {
      expect(issues).toEqual([
        { message: 'no alternative matched (tried 2)', path: [] },
        { message: 'custom or 1 is not a valid string', path: ['a'] }
      ]);
    }
    expect(list).toEqual([{ message: 'custom', path: ['a'] }]);
  });

  it('keep a key and an index with the same text apart in a oneOf', () => {
    const decoders = both(schemas =>
      schemas.oneOf([
        schemas.custom(() => J.err([{ message: 'key', path: ['0'] }])),
        schemas.custom(() =>
          J.err([
            { message: 'index', path: [0] },
            { message: 'long', path: [0, 'a'] }
          ])
        ),
        schemas.custom(() =>
          J.err([
            { message: 'key', path: ['0'] },
            { message: 'other key', path: ['0'] }
          ])
        )
      ])
    );
    for (const issues of issuesOf(decoders, 1)) {
      expect(issues).toEqual([
        { message: 'no alternative matched (tried 3)', path: [] },
        { message: 'key or other key', path: ['0'] },
        { message: 'index', path: [0] },
        { message: 'long', path: [0, 'a'] }
      ]);
    }
  });
});

describe('flatMap', () => {
  it('returns the issues of the first decoder with their paths', () => {
    const issues = [{ message: '1 is not a valid string', path: [0, 0] }];
    const main = J.array(J.string()).flatMap(() => J.succeed());
    const mini = M.flatMap(M.array(M.string()), () => M.succeed());
    const json = JSON.parse('[[1]]');
    expect(J.array(main).decode(json)).toEqual(J.err(issues));
    expect(M.decode(M.array(mini), json)).toEqual(M.err(issues));
  });

  it('calls a `decode` method that the user replaced', () => {
    class Replaced extends J.Decoder<string> {
      override decode() {
        return J.ok('replaced');
      }
    }
    const decoder = J.number().flatMap(() => new Replaced(() => J.err([])));
    expect(decoder.decode(1)).toEqual(J.ok('replaced'));
  });
});

describe('a mini decoder', () => {
  const list = M.array(M.object({ a: M.string() }));
  const json = JSON.parse('[{"a":1}]');
  const issues = [{ message: '1 is not a valid string', path: [0, 'a'] }];

  it('returns a normal Err when it is called directly', () => {
    const result = M.oneOf([list, M.string()])(json);
    expect(result).toBeInstanceOf(M.Err);
    expect(Object.keys(result)).toEqual(['issues']);
    const expected = [
      { message: 'no alternative matched (tried 2)', path: [] },
      ...issues,
      { message: '[{"a":1}] is not a valid string', path: [] }
    ];
    expect(result).toEqual(M.err(expected));
    expect(structuredClone((result as M.Err<unknown>).issues)).toEqual(
      expected
    );
  });

  it('is not skipped when the user wraps it', () => {
    const wrong = M.err<any>([{ message: 'from the wrapper', path: [] }]);
    const wrappers = [
      Object.assign(() => wrong, list),
      new Proxy(list, { apply: () => wrong })
    ];
    for (const wrapper of wrappers) {
      expect(M.decode(M.object({ list: wrapper }), { list: json })).toEqual(
        M.err([{ message: 'from the wrapper', path: ['list'] }])
      );
    }
  });

  it('uses the decoders that a list contains during the decoding', () => {
    const alternatives: Array<M.Decoder<unknown>> = [M.string()];
    const decoder = M.oneOf(alternatives);
    alternatives.push(M.number());
    expect(M.decode(decoder, 1)).toEqual(M.ok(1));
  });
});
