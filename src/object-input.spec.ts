import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import * as J from './index';
import * as M from './mini';
import { expectErrWithIssues, expectOk } from '../test/assert-result';

// Which input the object decoders accept, and which of its keys they read.
// Every case runs on both entry points.

type Decode = (json: unknown) => J.Result<unknown>;

const onBothEntries = (
  main: J.Decoder<unknown>,
  mini: M.Decoder<unknown>
): Decode[] => [json => main.decode(json), json => M.decode(mini, json)];

const objectDecoders: Array<[string, Decode[]]> = [
  ['object', onBothEntries(J.object({}), M.object({}))],
  ['objectStrict', onBothEntries(J.objectStrict({}), M.objectStrict({}))],
  ['record', onBothEntries(J.record(J.unknown()), M.record(M.unknown()))],
  ['emptyObject', onBothEntries(J.emptyObject(), M.emptyObject())],
  [
    'discriminatedUnion',
    onBothEntries(
      J.discriminatedUnion('kind', { a: J.object({}) }),
      M.discriminatedUnion('kind', { a: M.object({}) })
    )
  ]
];

describe('object decoders reject', () => {
  const rejected: Array<[string, unknown, string]> = [
    ['an array', [], '[]'],
    ['a function', () => 1, 'function'],
    ['a Date', new Date(0), '[object Date]'],
    [
      'a Date of another realm',
      runInNewContext('new Date(0)'),
      '[object Date]'
    ],
    ['a Map', new Map(), '[object Map]'],
    ['a Set', new Set(), '[object Set]'],
    ['a RegExp', /x/, '[object RegExp]'],
    ['an Error', new Error('x'), '[object Error]'],
    ['a Promise', Promise.resolve(), '[object Promise]'],
    ['a typed array', new Uint8Array(1), '[object Uint8Array]'],
    ['a String object', new String('a'), '[object String]']
  ];

  for (const [decoderName, entries] of objectDecoders) {
    const expected = decoderName === 'emptyObject' ? 'empty object' : 'object';
    for (const [inputName, input, rendered] of rejected) {
      it(`${inputName}: ${decoderName}`, () => {
        for (const decode of entries) {
          expectErrWithIssues(decode(input), [
            {
              code: 'invalid_type',
              message: `${rendered} is not a valid ${expected}`,
              path: [],
              expected,
              received: input
            }
          ]);
        }
      });
    }
  }
});

describe('object decoders accept', () => {
  class Row {
    name = 'Marty';
    get upperCaseName() {
      return this.name.toUpperCase();
    }
  }

  const accepted: Array<[string, object]> = [
    ['an object literal', { name: 'Marty' }],
    [
      'an object without a prototype',
      Object.assign(Object.create(null), { name: 'Marty' })
    ],
    ['an object of another realm', runInNewContext('({ name: "Marty" })')],
    ['a class instance', new Row()]
  ];

  const decoders = [
    ...onBothEntries(
      J.object({ name: J.string() }),
      M.object({ name: M.string() })
    ),
    ...onBothEntries(
      J.objectStrict({ name: J.string() }),
      M.objectStrict({ name: M.string() })
    ),
    ...onBothEntries(J.record(J.string()), M.record(M.string())),
    ...onBothEntries(
      J.allOf([J.object({ name: J.string() }), J.record(J.string())]),
      M.allOf([M.object({ name: M.string() }), M.record(M.string())])
    )
  ];

  for (const [name, input] of accepted) {
    it(name, () => {
      for (const decode of decoders) {
        expectOk(decode(input), { name: 'Marty' });
      }
    });
  }

  it('a module namespace', async () => {
    const namespace = await import('./utils/errors');
    expect(J.record(J.unknown()).decode(namespace).ok).toBe(true);
  });

  it('process.env, also when allOf gives it to more than one decoder', () => {
    process.env.TS_DATA_JSON_A = 'a';
    process.env.TS_DATA_JSON_B = 'b';
    const decoders = onBothEntries(
      J.allOf([
        J.object({ TS_DATA_JSON_A: J.string() }),
        J.object({ TS_DATA_JSON_B: J.string() })
      ]),
      M.allOf([
        M.object({ TS_DATA_JSON_A: M.string() }),
        M.object({ TS_DATA_JSON_B: M.string() })
      ])
    );
    try {
      for (const decode of decoders) {
        expectOk(decode(process.env), {
          TS_DATA_JSON_A: 'a',
          TS_DATA_JSON_B: 'b'
        });
      }
    } finally {
      delete process.env.TS_DATA_JSON_A;
      delete process.env.TS_DATA_JSON_B;
    }
  });
});

describe('object decoders read own keys only', () => {
  const inherited = Object.create({ kind: 'a', name: 'Marty' });

  it('object reports an inherited key as missing', () => {
    for (const decode of onBothEntries(
      J.object({ name: J.string() }),
      M.object({ name: M.string() })
    )) {
      expectErrWithIssues(decode(inherited), [
        { message: 'undefined is not a valid string', path: ['name'] }
      ]);
    }
  });

  it('object does not read the members of Object.prototype', () => {
    for (const decode of onBothEntries(
      J.object({ toString: J.unknown() }),
      M.object({ toString: M.unknown() })
    )) {
      const result = decode({});
      expect(
        result.ok && (result.value as Record<string, unknown>).toString
      ).toBe(undefined);
    }
  });

  it('objectStrict does not report an inherited key as unknown', () => {
    for (const decode of onBothEntries(
      J.objectStrict({}),
      M.objectStrict({})
    )) {
      expectOk(decode(inherited), {});
    }
  });

  it('discriminatedUnion does not read an inherited tag', () => {
    for (const decode of onBothEntries(
      J.discriminatedUnion('kind', { a: J.object({}) }),
      M.discriminatedUnion('kind', { a: M.object({}) })
    )) {
      expectErrWithIssues(decode(inherited), [
        {
          message: '"kind" must be one of "a", but got undefined',
          path: ['kind']
        }
      ]);
    }
  });
});

describe('a "__proto__" key is data', () => {
  // `JSON.parse` creates an own key. An object literal would set the prototype.
  const json = JSON.parse('{ "__proto__": { "isAdmin": true } }');
  const field = <D>(decoder: D) => ({ ['__proto__']: decoder });
  type Admin = { isAdmin: boolean };

  const decoders: Array<[string, Decode[]]> = [
    [
      'record',
      onBothEntries(
        J.record(J.object({ isAdmin: J.boolean() })),
        M.record(M.object({ isAdmin: M.boolean() }))
      )
    ],
    [
      'object',
      onBothEntries(
        J.object<Record<string, Admin>>(
          field(J.object({ isAdmin: J.boolean() }))
        ),
        M.object<Record<string, Admin>>(
          field(M.object({ isAdmin: M.boolean() }))
        )
      )
    ],
    [
      'objectStrict',
      onBothEntries(
        J.objectStrict<Record<string, Admin>>(
          field(J.object({ isAdmin: J.boolean() }))
        ),
        M.objectStrict<Record<string, Admin>>(
          field(M.object({ isAdmin: M.boolean() }))
        )
      )
    ],
    [
      'allOf',
      onBothEntries(
        J.allOf([J.object({}), J.record(J.unknown())]),
        M.allOf([M.object({}), M.record(M.unknown())])
      )
    ]
  ];

  afterEach(() => {
    expect('isAdmin' in {}).toBe(false);
  });

  for (const [name, entries] of decoders) {
    it(`${name} keeps the value and does not change the prototype`, () => {
      for (const decode of entries) {
        const result = decode(json);
        const value = result.ok ? (result.value as object) : undefined;
        expect(value).toBeDefined();
        expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
        expect(JSON.stringify(value)).toBe('{"__proto__":{"isAdmin":true}}');
        expect((value as Admin).isAdmin).toBe(undefined);
      }
    });
  }

  it('objectStrict reports it as unknown when it is not declared', () => {
    expectErrWithIssues(J.objectStrict({}).decode(json), [
      {
        code: 'unknown_key',
        message: 'Unknown key "__proto__" found in strict object',
        path: ['__proto__']
      }
    ]);
  });
});
