import { describe, expect, it } from 'vitest';
import * as JsonDecoder from './index';

// Mirrors assets/documents/v5-migration.md. Each `describe` is one section of the guide.

describe('v5-migration -- decode() no longer throws on unusual input', () => {
  it('returns an Err for a BigInt', () => {
    expect(JsonDecoder.string().decode(10n)).toEqual(
      JsonDecoder.err([{ message: '10n is not a valid string', path: [] }])
    );
  });

  it('lets an exception from a map callback reach the caller', () => {
    const decoder = JsonDecoder.string().map(text => JSON.parse(text));
    expect(() => decoder.decode('{')).toThrow(SyntaxError);
  });
});

describe('v5-migration -- rejected values are rendered differently', () => {
  const renderedValueOf = (value: unknown) => {
    const result = JsonDecoder.boolean().decode(value);
    return result.isOk()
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
    expect(JsonDecoder.objectStrict({}).decode({ 'a"b': 1 })).toEqual(
      JsonDecoder.err([
        { message: 'Unknown key "a\\"b" found in strict object', path: [] }
      ])
    );
  });
});

describe('v5-migration -- discriminatedUnion rejects an object or array tag', () => {
  it('rejects an array that contains a valid tag', () => {
    const shapeDecoder = JsonDecoder.discriminatedUnion('kind', {
      circle: JsonDecoder.object({ radius: JsonDecoder.number() })
    });
    expect(shapeDecoder.decode({ kind: ['circle'], radius: 5 })).toEqual(
      JsonDecoder.err([
        {
          message: '"kind" must be one of "circle", but got ["circle"]',
          path: ['kind']
        }
      ])
    );
  });
});
