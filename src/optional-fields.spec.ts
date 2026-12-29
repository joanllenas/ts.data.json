import { describe, expect, it } from 'vitest';
import * as J from './index';
import * as M from './mini';
import { expectErrWithIssues, expectOk } from '../test/assert-result';

// Which keys an object decoder adds to its result when the input does not have them.
// Every case runs on both entry points. `expectOk` fails for an extra key whose value is `undefined`.

type Decode = (json: unknown) => J.Result<unknown>;

const onBothEntries = (
  main: J.Decoder<unknown>,
  mini: M.Decoder<unknown>
): Decode[] => [json => main.decode(json), json => M.decode(mini, json)];

const objectDecoders: Array<[string, Decode[]]> = [
  [
    'object',
    onBothEntries(
      J.object({ id: J.number(), age: J.optional(J.number()) }),
      M.object({ id: M.number(), age: M.optional(M.number()) })
    )
  ],
  [
    'objectStrict',
    onBothEntries(
      J.objectStrict({ id: J.number(), age: J.optional(J.number()) }),
      M.objectStrict({ id: M.number(), age: M.optional(M.number()) })
    )
  ]
];

for (const [name, entries] of objectDecoders) {
  describe(`${name} with an optional field`, () => {
    it('leaves out a key that is absent from the input', () => {
      for (const decode of entries) {
        expectOk(decode({ id: 1 }), { id: 1 });
      }
    });

    it('keeps a key that is present', () => {
      for (const decode of entries) {
        expectOk(decode({ id: 1, age: 30 }), { id: 1, age: 30 });
      }
    });

    it('keeps a key whose value in the input is undefined', () => {
      for (const decode of entries) {
        expectOk(decode({ id: 1, age: undefined }), { id: 1, age: undefined });
      }
    });

    it('still reports a wrong value', () => {
      for (const decode of entries) {
        expectErrWithIssues(decode({ id: 1, age: 'x' }), [
          { message: '"x" is not a valid number', path: ['age'] }
        ]);
      }
    });
  });
}

describe('an absent key', () => {
  it('is read from `fromKey`, not from the name of the property', () => {
    for (const decode of onBothEntries(
      J.object({
        nickName: { fromKey: 'nick', decoder: J.optional(J.string()) }
      }),
      M.object({
        nickName: { fromKey: 'nick', decoder: M.optional(M.string()) }
      })
    )) {
      expectOk(decode({}), {});
      expectOk(decode({ nickName: 'Doc' }), {});
      expectOk(decode({ nick: 'Doc' }), { nickName: 'Doc' });
      expectOk(decode({ nick: undefined }), { nickName: undefined });
    }
  });

  it('is left out for every decoder that returns undefined', () => {
    for (const decode of onBothEntries(
      J.object({
        a: J.undefinedValue(),
        b: J.unknown(),
        c: J.optional(J.string()).map(text => text?.trim())
      }),
      M.object({
        a: M.undefinedValue(),
        b: M.unknown(),
        c: M.map(M.optional(M.string()), text => text?.trim())
      })
    )) {
      expectOk(decode({}), {});
    }
  });

  it('is added when the decoder returns another value', () => {
    for (const decode of onBothEntries(
      J.object({ a: J.fallback(J.number(), 0), b: J.constant(null) }),
      M.object({ a: M.fallback(M.number(), 0), b: M.constant(null) })
    )) {
      expectOk(decode({}), { a: 0, b: null });
    }
  });

  it('does not expose a member of Object.prototype', () => {
    for (const decode of onBothEntries(
      J.object({ constructor: J.optional(J.string()) }),
      M.object({ constructor: M.optional(M.string()) })
    )) {
      expectOk(decode({}), { constructor: undefined });
      expectOk(decode({ constructor: 'Ferrari' }), { constructor: 'Ferrari' });
    }
  });

  it('does not replace a default value in a spread', () => {
    const settings = J.object({ theme: J.optional(J.string()) }).parse({});
    expect({ theme: 'dark', ...settings }).toStrictEqual({ theme: 'dark' });
  });
});

describe('allOf with an optional field', () => {
  it('leaves out an absent key', () => {
    for (const decode of onBothEntries(
      J.allOf([
        J.object({ id: J.number() }),
        J.object({ age: J.optional(J.number()) })
      ]),
      M.allOf([
        M.object({ id: M.number() }),
        M.object({ age: M.optional(M.number()) })
      ])
    )) {
      expectOk(decode({ id: 1 }), { id: 1 });
    }
  });

  it('does not report the absent key as unknown in a later objectStrict', () => {
    for (const decode of onBothEntries(
      J.allOf([
        J.object({ age: J.optional(J.number()) }),
        J.objectStrict({ id: J.number() })
      ]),
      M.allOf([
        M.object({ age: M.optional(M.number()) }),
        M.objectStrict({ id: M.number() })
      ])
    )) {
      expectOk(decode({ id: 1 }), { id: 1 });
    }
  });
});
