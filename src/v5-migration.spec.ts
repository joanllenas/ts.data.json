import { describe, expect, it } from 'vitest';
import * as JsonDecoder from './index';
import { expectErrWithIssues } from '../test/assert-result';

// Mirrors assets/documents/v5-migration.md. Each `describe` is one section of the guide.

describe('v5-migration -- decode() no longer throws on unusual input', () => {
  it('returns an Err for a BigInt', () => {
    expectErrWithIssues(JsonDecoder.string().decode(10n), [
      { message: '10n is not a valid string', path: [] }
    ]);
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
    expectErrWithIssues(JsonDecoder.objectStrict({}).decode({ 'a"b': 1 }), [
      { message: 'Unknown key "a\\"b" found in strict object', path: ['a"b'] }
    ]);
  });
});

describe('v5-migration -- discriminatedUnion rejects an object or array tag', () => {
  it('rejects an array that contains a valid tag', () => {
    const shapeDecoder = JsonDecoder.discriminatedUnion('kind', {
      circle: JsonDecoder.object({ radius: JsonDecoder.number() })
    });
    expectErrWithIssues(shapeDecoder.decode({ kind: ['circle'], radius: 5 }), [
      {
        message: '"kind" must be one of "circle", but got ["circle"]',
        path: ['kind']
      }
    ]);
  });
});

describe('v5-migration -- issues have a code', () => {
  it('reports code, expected and received', () => {
    const result = JsonDecoder.string().decode(5);
    expect(result.isOk() ? [] : result.issues).toStrictEqual([
      {
        code: 'invalid_type',
        message: '5 is not a valid string',
        path: [],
        expected: 'string',
        received: 5
      }
    ]);
  });

  it('customIssue() creates an issue for err()', () => {
    const nameDecoder = new JsonDecoder.Decoder<string>(() =>
      JsonDecoder.err([
        JsonDecoder.customIssue('Expected a string', ['user', 'name'])
      ])
    );
    expectErrWithIssues(nameDecoder.decode(1), [
      { code: 'custom', message: 'Expected a string', path: ['user', 'name'] }
    ]);
  });

  it('selected fields can be serialized when received cannot', () => {
    const result = JsonDecoder.string().decode(10n);
    const issues = result.isOk() ? [] : result.issues;
    expect(() => JSON.stringify(issues)).toThrow(TypeError);
    const safeIssues = issues.map(({ code, message, path }) => ({
      code,
      message,
      path
    }));
    expect(JSON.parse(JSON.stringify(safeIssues))).toEqual(safeIssues);
  });
});

describe('v5-migration -- objectStrict adds the unknown key to the path', () => {
  it('reports the key as the last segment', () => {
    const decoder = JsonDecoder.objectStrict({ id: JsonDecoder.number() });
    expectErrWithIssues(decoder.decode({ id: 1, extra: true }), [
      {
        code: 'unknown_key',
        message: 'Unknown key "extra" found in strict object',
        path: ['extra']
      }
    ]);
  });
});
