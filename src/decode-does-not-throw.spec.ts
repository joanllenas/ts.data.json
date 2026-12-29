import { describe, expect, it } from 'vitest';
import * as J from './index';
import * as M from './mini';

// Output of `JSON.parse` that made `decode()` throw in 4.4.1.
// Every case runs through both entry points.

/** The two `Decoder` types are incompatible on purpose, so the shared schema calls need one cast. */
const both = (build: (schemas: typeof J) => J.Decoder<unknown>) => ({
  main: build(J),
  mini: build(M as unknown as typeof J) as unknown as M.Decoder<unknown>
});

type Decoders = ReturnType<typeof both>;

/** The issues that each entry point returns for the same input. */
const issuesOf = ({ main, mini }: Decoders, json: unknown) =>
  [main.decode(json), M.decode(mini, json)].map(result =>
    result.isOk() ? [] : result.issues
  );

const NESTING_DEPTH = 100_000;
const nestedArray = JSON.parse(
  '['.repeat(NESTING_DEPTH) + ']'.repeat(NESTING_DEPTH)
);
const nestedObject = JSON.parse(
  '{"a":'.repeat(NESTING_DEPTH) + '1' + '}'.repeat(NESTING_DEPTH)
);

const ISSUE_COUNT = 200_000;
const manyNumbers = JSON.parse(`[${Array(ISSUE_COUNT).fill(1).join(',')}]`);

const union = both(schemas =>
  schemas.discriminatedUnion('kind', {
    circle: schemas.object({ radius: schemas.number() })
  })
);

describe('a discriminatedUnion tag that cannot be converted to a string', () => {
  const tags = [
    '{"toString":null}',
    '{"toString":1,"valueOf":2}',
    '[{"toString":null}]'
  ];

  for (const tag of tags) {
    it(`returns an Err for ${tag}`, () => {
      const json = JSON.parse(`{"kind":${tag},"radius":1}`);
      for (const issues of issuesOf(union, json)) {
        expect(issues).toEqual([
          {
            message: `"kind" must be one of "circle", but got ${tag}`,
            path: ['kind']
          }
        ]);
      }
    });
  }

  it('still accepts an array that converts to a known tag', () => {
    const json = JSON.parse('{"kind":["circle"],"radius":1}');
    expect(union.main.decode(json)).toEqual(J.ok({ radius: 1 }));
    expect(M.decode(union.mini, json)).toEqual(M.ok({ radius: 1 }));
  });
});

describe('a rejected value that is nested too deeply for JSON.stringify', () => {
  // `JSON.stringify` throws for these values in Node.js 24, but not in Node.js 26.
  const expectRendered = (message: string, before: string, after: string) => {
    expect(message.startsWith(before)).toBe(true);
    expect(message.endsWith(after)).toBe(true);
    const rendered = message.slice(before.length, -after.length || undefined);
    expect(rendered === 'object' || rendered.length > NESTING_DEPTH).toBe(true);
  };

  const cases: Array<{
    name: string;
    decoders: Decoders;
    json: unknown;
    before?: string;
    after: string;
  }> = [
    {
      name: 'string',
      decoders: both(schemas => schemas.string()),
      json: nestedArray,
      after: ' is not a valid string'
    },
    {
      name: 'number',
      decoders: both(schemas => schemas.number()),
      json: nestedArray,
      after: ' is not a valid number'
    },
    {
      name: 'boolean',
      decoders: both(schemas => schemas.boolean()),
      json: nestedArray,
      after: ' is not a valid boolean'
    },
    {
      name: 'nullValue',
      decoders: both(schemas => schemas.nullValue()),
      json: nestedArray,
      after: ' is not null'
    },
    {
      name: 'undefinedValue',
      decoders: both(schemas => schemas.undefinedValue()),
      json: nestedArray,
      after: ' is not undefined'
    },
    {
      name: 'literal',
      decoders: both(schemas => schemas.literal('circle')),
      json: nestedArray,
      after: ' is not exactly "circle"'
    },
    {
      name: 'enumeration',
      decoders: both(schemas => schemas.enumeration({ A: 'a' })),
      json: nestedArray,
      after: ' is not a valid enum value'
    },
    {
      name: 'emptyObject',
      decoders: both(schemas => schemas.emptyObject()),
      json: nestedObject,
      after: ' is not a valid empty object'
    },
    {
      name: 'array',
      decoders: both(schemas => schemas.array(schemas.string())),
      json: nestedObject,
      after: ' is not a valid array'
    },
    {
      name: 'tuple',
      decoders: both(schemas => schemas.tuple([schemas.string()])),
      json: nestedObject,
      after: ' is not a valid tuple'
    },
    {
      name: 'object',
      decoders: both(schemas => schemas.object({ a: schemas.string() })),
      json: nestedArray,
      after: ' is not a valid object'
    },
    {
      name: 'objectStrict',
      decoders: both(schemas => schemas.objectStrict({ a: schemas.string() })),
      json: nestedArray,
      after: ' is not a valid object'
    },
    {
      name: 'record',
      decoders: both(schemas => schemas.record(schemas.string())),
      json: nestedArray,
      after: ' is not a valid object'
    },
    {
      name: 'discriminatedUnion',
      decoders: union,
      json: nestedArray,
      after: ' is not a valid object'
    },
    {
      name: 'the tag of a discriminatedUnion, as an array',
      decoders: union,
      json: { kind: nestedArray },
      before: '"kind" must be one of "circle", but got ',
      after: ''
    },
    {
      name: 'the tag of a discriminatedUnion, as an object',
      decoders: union,
      json: { kind: nestedObject },
      before: '"kind" must be one of "circle", but got ',
      after: ''
    }
  ];

  for (const { name, decoders, json, before = '', after } of cases) {
    it(`returns an Err for ${name}`, () => {
      for (const issues of issuesOf(decoders, json)) {
        expect(issues.length).toBe(1);
        expectRendered(issues[0].message, before, after);
      }
    });
  }
});

describe('a literal that JSON.stringify cannot render', () => {
  it('returns an Err for a BigInt literal', () => {
    const decoders = both(schemas => schemas.literal(1n));
    for (const issues of issuesOf(decoders, JSON.parse('1'))) {
      expect(issues).toEqual([
        { message: '1 is not exactly bigint', path: [] }
      ]);
    }
  });
});

describe('more issues than a function call accepts as arguments', () => {
  const cases: Array<{
    name: string;
    decoders: Decoders;
    json: unknown;
    path: Array<string | number>;
  }> = [
    {
      name: 'array',
      decoders: both(schemas => schemas.array(schemas.array(schemas.string()))),
      json: [manyNumbers],
      path: [0]
    },
    {
      name: 'tuple',
      decoders: both(schemas =>
        schemas.tuple([schemas.array(schemas.string())])
      ),
      json: [manyNumbers],
      path: [0]
    },
    {
      name: 'object',
      decoders: both(schemas =>
        schemas.object({ items: schemas.array(schemas.string()) })
      ),
      json: { items: manyNumbers },
      path: ['items']
    },
    {
      name: 'objectStrict',
      decoders: both(schemas =>
        schemas.objectStrict({ items: schemas.array(schemas.string()) })
      ),
      json: { items: manyNumbers },
      path: ['items']
    },
    {
      name: 'record',
      decoders: both(schemas =>
        schemas.record(schemas.array(schemas.string()))
      ),
      json: { items: manyNumbers },
      path: ['items']
    },
    {
      name: 'allOf',
      decoders: both(schemas =>
        schemas.allOf([schemas.succeed(), schemas.array(schemas.string())])
      ),
      json: manyNumbers,
      path: []
    }
  ];

  for (const { name, decoders, json, path } of cases) {
    it(`returns an Err for ${name}`, () => {
      for (const issues of issuesOf(decoders, json)) {
        expect(issues.length).toBe(ISSUE_COUNT);
        expect(issues[0]).toEqual({
          message: '1 is not a valid string',
          path: [...path, 0]
        });
        expect(issues[ISSUE_COUNT - 1]).toEqual({
          message: '1 is not a valid string',
          path: [...path, ISSUE_COUNT - 1]
        });
      }
    });
  }
});

describe('the other entry points report the failure', () => {
  const cases: Array<{ name: string; decoders: Decoders; json: unknown }> = [
    {
      name: 'a tag that cannot be converted to a string',
      decoders: union,
      json: JSON.parse('{"kind":{"toString":null}}')
    },
    {
      name: 'a value that is nested too deeply',
      decoders: both(schemas => schemas.string()),
      json: nestedArray
    },
    {
      name: 'too many issues for one function call',
      decoders: both(schemas => schemas.array(schemas.array(schemas.string()))),
      json: [manyNumbers]
    }
  ];

  for (const { name, decoders, json } of cases) {
    const { main, mini } = decoders;

    // `cause` tells the error of `parse()` from a TypeError or a RangeError.
    const causeLength = (error: unknown) =>
      ((error as Error).cause as unknown[] | undefined)?.length;

    it(`parse() throws the issues for ${name}`, () => {
      const [{ length }] = issuesOf(decoders, json);
      for (const parse of [() => main.parse(json), () => M.parse(mini, json)]) {
        let thrown: unknown;
        try {
          parse();
        } catch (error) {
          thrown = error;
        }
        expect(causeLength(thrown)).toBe(length);
      }
    });

    it(`decodePromise() rejects with the issues for ${name}`, async () => {
      const [{ length }] = issuesOf(decoders, json);
      for (const promise of [
        main.decodePromise(json),
        M.decodePromise(mini, json)
      ]) {
        const rejection = await promise.catch((error: unknown) => error);
        expect(causeLength(rejection)).toBe(length);
      }
    });

    it(`Standard Schema validate() returns the issues for ${name}`, async () => {
      const [{ length }] = issuesOf(decoders, json);
      for (const schema of [main, M.toStandardSchema(mini)]) {
        const result = await schema['~standard'].validate(json);
        expect(result.issues?.length).toBe(length);
      }
    });
  }
});
