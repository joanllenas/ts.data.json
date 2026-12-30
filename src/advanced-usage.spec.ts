import { describe, expect, it } from 'vitest';
// The published entry point, so a dropped or renamed export fails this suite.
import * as JsonDecoder from './index';
import { customIssue, Decoder, err, type FromDecoder, ok } from './index';
import {
  expectErrWithIssues,
  expectIssues,
  expectOk
} from '../test/assert-result';

// ---------------------------------------------------------------------------
// Custom Decoders
// ---------------------------------------------------------------------------

describe('advanced-usage -- custom decoders', () => {
  describe('custom string decoder', () => {
    const myStringDecoder: Decoder<string> = new Decoder((json: unknown) => {
      if (typeof json === 'string') {
        return ok(json);
      } else {
        return err([customIssue('Expected a string')]);
      }
    });

    it('decodes a string value', () => {
      expectOk(myStringDecoder.decode('Hello!'), 'Hello!');
    });

    it('fails with a custom message for non-string input', () => {
      expectErrWithIssues(myStringDecoder.decode(123), [
        { message: 'Expected a string', path: [] }
      ]);
    });
  });

  describe('email decoder', () => {
    const emailDecoder = JsonDecoder.string().flatMap(email => {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      return emailRegex.test(email)
        ? JsonDecoder.constant(email)
        : JsonDecoder.fail(`Invalid email format: ${email}`);
    });

    it('decodes a valid email address', () => {
      expectOk(emailDecoder.decode('user@example.com'), 'user@example.com');
    });

    it('fails for an invalid email format', () => {
      expectErrWithIssues(emailDecoder.decode('not-an-email'), [
        { message: 'Invalid email format: not-an-email', path: [] }
      ]);
    });
  });

  describe('date decoder', () => {
    const dateDecoder = JsonDecoder.string().flatMap(str => {
      const date = new Date(str);
      return isNaN(date.getTime())
        ? JsonDecoder.fail(`Invalid date format: ${str}`)
        : JsonDecoder.constant(str);
    });

    it('decodes a valid date string', () => {
      expectOk(dateDecoder.decode('2024-01-15'), '2024-01-15');
    });

    it('fails for an invalid date string', () => {
      expectErrWithIssues(dateDecoder.decode('not-a-date'), [
        { message: 'Invalid date format: not-a-date', path: [] }
      ]);
    });
  });

  describe('range decoder', () => {
    const ageDecoder = JsonDecoder.number().flatMap(age => {
      return age >= 0 && age <= 120
        ? JsonDecoder.constant(age)
        : JsonDecoder.fail(`Age must be between 0 and 120, got: ${age}`);
    });

    it('decodes a number within the valid range', () => {
      expectOk(ageDecoder.decode(25), 25);
    });

    it('fails for a number outside the valid range', () => {
      expectErrWithIssues(ageDecoder.decode(200), [
        { message: 'Age must be between 0 and 120, got: 200', path: [] }
      ]);
    });
  });

  describe('type guard decoder', () => {
    function guard<T>(
      isValid: (value: unknown) => value is T,
      expected: string
    ): Decoder<T> {
      return JsonDecoder.unknown().flatMap(value =>
        isValid(value)
          ? JsonDecoder.constant(value)
          : JsonDecoder.fail(`not a valid ${expected}`)
      );
    }

    type Tier = 'free' | 'pro';
    const isTier = (value: unknown): value is Tier =>
      value === 'free' || value === 'pro';
    const tierDecoder = guard(isTier, 'tier');

    it('decodes a value that the guard accepts', () => {
      expectOk(tierDecoder.decode('pro'), 'pro');
    });

    it('fails for a value that the guard rejects', () => {
      expectErrWithIssues(tierDecoder.decode('gold'), [
        { message: 'not a valid tier', path: [] }
      ]);
    });
  });

  describe('compare two fields', () => {
    const signUpDecoder = JsonDecoder.object({
      password: JsonDecoder.string(),
      repeated: JsonDecoder.string()
    }).flatMap(form =>
      form.password === form.repeated
        ? JsonDecoder.constant(form)
        : JsonDecoder.fail([
            JsonDecoder.customIssue('Passwords do not match', ['repeated'])
          ])
    );

    it('decodes two equal fields', () => {
      const form = { password: 'abc', repeated: 'abc' };
      expectOk(signUpDecoder.decode(form), form);
    });

    it('reports the path of the failing field', () => {
      const form = { password: 'abc', repeated: 'abd' };
      const issue = {
        code: 'custom',
        message: 'Passwords do not match'
      } as const;
      expectErrWithIssues(signUpDecoder.decode(form), [
        { ...issue, path: ['repeated'] }
      ]);
      expectErrWithIssues(
        JsonDecoder.object({ account: signUpDecoder }).decode({
          account: form
        }),
        [{ ...issue, path: ['account', 'repeated'] }]
      );
    });
  });
});

// ---------------------------------------------------------------------------
// Recursive Types
// ---------------------------------------------------------------------------

describe('advanced-usage -- recursive types', () => {
  interface TreeNode {
    value: string;
    children?: TreeNode[];
  }

  const treeDecoder: Decoder<TreeNode> = JsonDecoder.lazy(() =>
    JsonDecoder.object<TreeNode>({
      value: JsonDecoder.string(),
      children: JsonDecoder.optional(JsonDecoder.array(treeDecoder))
    })
  );

  const validTree = {
    value: 'root',
    children: [
      { value: 'child1' },
      {
        value: 'child2',
        children: [{ value: 'grandchild' }]
      }
    ]
  };

  it('decodes a valid tree', () => {
    expectOk(treeDecoder.decode(validTree), {
      value: 'root',
      children: [
        { value: 'child1' },
        {
          value: 'child2',
          children: [{ value: 'grandchild' }]
        }
      ]
    });
  });

  it('reports a deep leaf failure with the full path', () => {
    const badTree = {
      value: 'root',
      children: [
        { value: 'child1' },
        { value: 'child2' },
        { value: 12 } // bad leaf: value should be a string
      ]
    };
    expectErrWithIssues(treeDecoder.decode(badTree), [
      { message: '12 is not a valid string', path: ['children', 2, 'value'] }
    ]);
  });

  describe('recursive unions', () => {
    type Expression =
      | { kind: 'value'; value: number }
      | { kind: 'negate'; operand: Expression }
      | { kind: 'double'; operand: Expression };

    /** The decoder of the guide, and a count of the times that it reads the innermost value. */
    const createDecoder = (combine: 'discriminatedUnion' | 'oneOf') => {
      let reads = 0;
      const operand = JsonDecoder.lazy(() => expressionDecoder);
      const variants = {
        value: JsonDecoder.object({
          kind: JsonDecoder.literal('value'),
          value: JsonDecoder.number().map(value => {
            reads++;
            return value;
          })
        }),
        negate: JsonDecoder.object({
          kind: JsonDecoder.literal('negate'),
          operand
        }),
        double: JsonDecoder.object({
          kind: JsonDecoder.literal('double'),
          operand
        })
      };
      const expressionDecoder: Decoder<Expression> =
        combine === 'oneOf'
          ? JsonDecoder.oneOf<Expression>([
              variants.value,
              variants.negate,
              variants.double
            ])
          : JsonDecoder.discriminatedUnion('kind', variants);
      return { decoder: expressionDecoder, readsOf: () => reads };
    };

    const nest = (levels: number): Expression =>
      levels === 0
        ? { kind: 'value', value: 1 }
        : { kind: 'double', operand: nest(levels - 1) };

    it('discriminatedUnion decodes each level once', () => {
      const { decoder, readsOf } = createDecoder('discriminatedUnion');
      expectOk(decoder.decode(nest(10)), nest(10));
      expect(readsOf()).toBe(1);
    });

    it('oneOf decodes the inner value twice as often for each level', () => {
      const { decoder, readsOf } = createDecoder('oneOf');
      expectOk(decoder.decode(nest(10)), nest(10));
      expect(readsOf()).toBe(2 ** 10);
    });
  });
});

// ---------------------------------------------------------------------------
// Union Types and Type Discrimination
// ---------------------------------------------------------------------------

describe('advanced-usage -- union types and type discrimination', () => {
  type CircleShape = { type: 'circle'; radius: number };
  type RectangleShape = { type: 'rectangle'; width: number; height: number };

  const shapeDecoder = JsonDecoder.discriminatedUnion('type', {
    circle: JsonDecoder.object<CircleShape>({
      type: JsonDecoder.literal('circle' as const),
      radius: JsonDecoder.number()
    }),
    rectangle: JsonDecoder.object<RectangleShape>({
      type: JsonDecoder.literal('rectangle' as const),
      width: JsonDecoder.number(),
      height: JsonDecoder.number()
    })
  });

  it('decodes a circle shape', () => {
    expectOk(shapeDecoder.decode({ type: 'circle', radius: 5 }), {
      type: 'circle',
      radius: 5
    });
  });

  it('decodes a rectangle shape', () => {
    expectOk(
      shapeDecoder.decode({ type: 'rectangle', width: 10, height: 20 }),
      {
        type: 'rectangle',
        width: 10,
        height: 20
      }
    );
  });

  it('computes areas when decoding an array of shapes', () => {
    const shapes = [
      { type: 'circle', radius: 5 },
      { type: 'rectangle', width: 10, height: 20 }
    ];

    const result = JsonDecoder.mapOk(
      JsonDecoder.array(shapeDecoder).decode(shapes),
      decodedShapes =>
        decodedShapes.map(shape => {
          if (shape.type === 'circle') {
            return `Circle area: ${Math.PI * shape.radius ** 2}`;
          } else {
            return `Rectangle area: ${shape.width * shape.height}`;
          }
        })
    );

    expectOk(result, ['Circle area: 78.53981633974483', 'Rectangle area: 200']);
  });

  it('reports only the matched variant failure for a bad field', () => {
    expectErrWithIssues(
      shapeDecoder.decode({ type: 'circle', radius: 'big' }),
      [{ message: '"big" is not a valid number', path: ['radius'] }]
    );
  });

  it('oneOf reports one issue with the failure of each alternative', () => {
    const productIdDecoder = JsonDecoder.oneOf([
      JsonDecoder.string(),
      JsonDecoder.object({ id: JsonDecoder.string() }).map(
        product => product.id
      )
    ]);
    const orderDecoder = JsonDecoder.object({ product: productIdDecoder });

    expectErrWithIssues(orderDecoder.decode({ product: 5 }), [
      {
        message:
          'no alternative matched (5 is not a valid string or 5 is not a valid object)',
        path: ['product']
      }
    ]);

    const result = orderDecoder.decode({ product: {} });
    const [issue] = result.ok ? [] : result.issues;
    expect(issue.path).toEqual(['product']);
    expectIssues(issue.alternatives, [
      { message: '{} is not a valid string', path: [] },
      { message: 'missing key, expected string', path: ['id'] }
    ]);
  });

  it('lists the expected tags for an unknown discriminator', () => {
    expectErrWithIssues(shapeDecoder.decode({ type: 'triangle' }), [
      {
        message:
          '"type" must be one of "circle", "rectangle", but got "triangle"',
        path: ['type']
      }
    ]);
  });
});

describe('advanced-usage -- unions with missing members', () => {
  type Severity = 'error' | 'warning';
  type Shape =
    | { type: 'circle'; radius: number }
    | { type: 'rectangle'; width: number; height: number };

  const circleDecoder = JsonDecoder.object({
    type: JsonDecoder.literal('circle'),
    radius: JsonDecoder.number()
  });
  const rectangleDecoder = JsonDecoder.object({
    type: JsonDecoder.literal('rectangle'),
    width: JsonDecoder.number(),
    height: JsonDecoder.number()
  });

  it('a decoder with a missing member compiles', () => {
    const severityDecoder: Decoder<Severity> = JsonDecoder.literals(['error']);
    const shapeDecoder: Decoder<Shape> = JsonDecoder.discriminatedUnion(
      'type',
      { circle: circleDecoder }
    );
    expect(severityDecoder.decode('warning').ok).toBe(false);
    expect(
      shapeDecoder.decode({ type: 'rectangle', width: 1, height: 2 }).ok
    ).toBe(false);
  });

  it('satisfies requires each member of a union of strings', () => {
    const severityDecoder: Decoder<Severity> = JsonDecoder.enumeration({
      error: 'error',
      warning: 'warning'
    } satisfies { [Member in Severity]: Member });
    expectOk(severityDecoder.decode('error'), 'error');
    expectOk(severityDecoder.decode('warning'), 'warning');

    // @ts-expect-error `warning` is missing
    const incomplete = { error: 'error' } satisfies {
      [Member in Severity]: Member;
    };
    expect(JsonDecoder.enumeration(incomplete).decode('warning').ok).toBe(
      false
    );
  });

  it('satisfies requires each tag of a discriminated union', () => {
    type Variants = Record<Shape['type'], Decoder<Shape>>;
    const shapeDecoder: Decoder<Shape> = JsonDecoder.discriminatedUnion(
      'type',
      {
        circle: circleDecoder,
        rectangle: rectangleDecoder
      } satisfies Variants
    );
    const circle = { type: 'circle', radius: 5 } as const;
    expectOk(shapeDecoder.decode(circle), circle);

    // @ts-expect-error `rectangle` is missing
    const incomplete = { circle: circleDecoder } satisfies Variants;
    const unknownTag = {
      circle: circleDecoder,
      rectangle: rectangleDecoder,
      // @ts-expect-error `square` is not a tag of the union
      square: rectangleDecoder
    } satisfies Variants;
    const renamedTag = {
      // @ts-expect-error the literal is not a tag of the union
      circle: JsonDecoder.object({
        type: JsonDecoder.literal('round'),
        radius: JsonDecoder.number()
      }),
      rectangle: rectangleDecoder
    } satisfies Variants;
    // TypeScript does not report this one.
    const wrongOrder = {
      circle: rectangleDecoder,
      rectangle: circleDecoder
    } satisfies Variants;

    for (const variants of [incomplete, unknownTag, renamedTag, wrongOrder]) {
      const decoder = JsonDecoder.discriminatedUnion('type', variants);
      expect(
        decoder.decode({ type: 'rectangle', width: 1, height: 2 }).ok &&
          decoder.decode(circle).ok
      ).toBe(variants === unknownTag);
    }
  });

  it('satisfies with Extract also reports two variants in the wrong order', () => {
    type VariantByTag = {
      [Tag in Shape['type']]: Decoder<Extract<Shape, { type: Tag }>>;
    };
    const shapeDecoder: Decoder<Shape> = JsonDecoder.discriminatedUnion(
      'type',
      {
        circle: circleDecoder,
        rectangle: rectangleDecoder
      } satisfies VariantByTag
    );
    const circle = { type: 'circle', radius: 5 } as const;
    expectOk(shapeDecoder.decode(circle), circle);

    const wrongOrder = {
      // @ts-expect-error the literal is a different tag of the union
      circle: rectangleDecoder,
      // @ts-expect-error the literal is a different tag of the union
      rectangle: circleDecoder
    } satisfies VariantByTag;
    const decoder = JsonDecoder.discriminatedUnion('type', wrongOrder);
    expect(decoder.decode(circle).ok).toBe(false);
  });

  it('satisfies with Extract rejects a correct decoder for a member with several tags', () => {
    type Lookup =
      | { status: 'found'; year: string }
      | { status: 'none' | 'failed'; reason: string };
    const foundDecoder = JsonDecoder.object({
      status: JsonDecoder.literal('found'),
      year: JsonDecoder.string()
    });
    const missingDecoder = JsonDecoder.object({
      status: JsonDecoder.literals(['none', 'failed']),
      reason: JsonDecoder.string()
    });
    const variants = {
      found: foundDecoder,
      none: missingDecoder,
      failed: missingDecoder
    } satisfies Record<Lookup['status'], Decoder<Lookup>>;
    const extracted = {
      found: foundDecoder,
      // @ts-expect-error `Extract` gives `never` for this tag
      none: missingDecoder,
      // @ts-expect-error `Extract` gives `never` for this tag
      failed: missingDecoder
    } satisfies {
      [Tag in Lookup['status']]: Decoder<Extract<Lookup, { status: Tag }>>;
    };
    const failed = { status: 'failed', reason: 'timeout' } as const;
    for (const mapping of [variants, extracted]) {
      const decoder: Decoder<Lookup> = JsonDecoder.discriminatedUnion(
        'status',
        mapping
      );
      expectOk(decoder.decode(failed), failed);
    }
  });
});

// ---------------------------------------------------------------------------
// Complex Transformations
// ---------------------------------------------------------------------------

describe('advanced-usage -- complex transformations', () => {
  type SnakeToCamel<S extends string> =
    S extends `${infer T}_${infer U}${infer Rest}`
      ? `${T}${Uppercase<U>}${SnakeToCamel<Rest>}`
      : S;
  type CamelizedRecord<T extends Record<string, unknown>> = {
    [K in keyof T as SnakeToCamel<K & string>]: T[K];
  };

  function camelizeRecord<T extends Record<string, unknown>>(
    decoder: Decoder<T>
  ): Decoder<CamelizedRecord<T>> {
    function snakeToCamel(str: string): string {
      return str
        .toLowerCase()
        .replace(/[_]+([a-z])/g, (_, letter: string) => letter.toUpperCase())
        .replace(/^_+|_+$/g, '');
    }
    return decoder.flatMap(record => {
      const camelizedRecord = Object.keys(record).reduce((acc, key) => {
        const k = snakeToCamel(key);
        (acc as Record<string, unknown>)[k] = record[key];
        return acc;
      }, {} as CamelizedRecord<T>);
      return JsonDecoder.constant(camelizedRecord);
    });
  }

  it('converts snake_case API keys to camelCase', async () => {
    const camelizeApiUserDecoder = camelizeRecord(
      JsonDecoder.object({
        id: JsonDecoder.number(),
        first_name: JsonDecoder.string(),
        last_name: JsonDecoder.string(),
        email_address: JsonDecoder.string()
      })
    );

    type User = FromDecoder<typeof camelizeApiUserDecoder>;

    const apiUserJson = {
      id: 1,
      first_name: 'John',
      last_name: 'Doe',
      email_address: 'john@doe.com'
    };

    const user: User = await camelizeApiUserDecoder.decodePromise(apiUserJson);
    expect(user).toEqual({
      id: 1,
      firstName: 'John',
      lastName: 'Doe',
      emailAddress: 'john@doe.com'
    });
  });
});

// ---------------------------------------------------------------------------
// Strict Object Validation
// ---------------------------------------------------------------------------

describe('advanced-usage -- strict object validation', () => {
  interface MiniUser {
    id: number;
    name: string;
  }

  const strictUserDecoder = JsonDecoder.objectStrict<MiniUser>({
    id: JsonDecoder.number(),
    name: JsonDecoder.string()
  });

  it('decodes an object with exactly the expected keys', () => {
    expectOk(strictUserDecoder.decode({ id: 1, name: 'John' }), {
      id: 1,
      name: 'John'
    });
  });

  it('fails when the object has an unknown extra key', () => {
    expectErrWithIssues(
      strictUserDecoder.decode({ id: 1, name: 'John', extra: 'field' }),
      [
        {
          message: 'Unknown key "extra" found in strict object',
          path: ['extra']
        }
      ]
    );
  });
});

// ---------------------------------------------------------------------------
// Record Decoding
// ---------------------------------------------------------------------------

describe('advanced-usage -- record decoding', () => {
  interface MiniUser {
    id: number;
    name: string;
  }

  const miniUserDecoder = JsonDecoder.object<MiniUser>({
    id: JsonDecoder.number(),
    name: JsonDecoder.string()
  });

  const userMapDecoder = JsonDecoder.record(miniUserDecoder);

  it('decodes a record of users keyed by string', () => {
    const users = {
      user1: { id: 1, name: 'John' },
      user2: { id: 2, name: 'Jane' }
    };
    expectOk(userMapDecoder.decode(users), {
      user1: { id: 1, name: 'John' },
      user2: { id: 2, name: 'Jane' }
    });
  });

  it('reports a value failure with the key in the path', () => {
    const users = {
      user1: { id: 1, name: 'John' },
      user2: { id: 'bad', name: 'Jane' }
    };
    expectErrWithIssues(userMapDecoder.decode(users), [
      { message: '"bad" is not a valid number', path: ['user2', 'id'] }
    ]);
  });
});

// ---------------------------------------------------------------------------
// Best Practices -- Validation Factories
// ---------------------------------------------------------------------------

describe('advanced-usage -- validation factories', () => {
  const createRangeDecoder = (min: number, max: number, name: string) =>
    JsonDecoder.number().flatMap(n =>
      n >= min && n <= max
        ? JsonDecoder.constant(n)
        : JsonDecoder.fail(`${name} must be between ${min} and ${max}`)
    );

  const ageDecoder = createRangeDecoder(0, 120, 'Age');
  const percentageDecoder = createRangeDecoder(0, 100, 'Percentage');

  it('age decoder accepts a value in range', () => {
    expectOk(ageDecoder.decode(30), 30);
  });

  it('age decoder rejects a value out of range', () => {
    expectErrWithIssues(ageDecoder.decode(200), [
      { message: 'Age must be between 0 and 120', path: [] }
    ]);
  });

  it('percentage decoder accepts a value in range', () => {
    expectOk(percentageDecoder.decode(75), 75);
  });

  it('percentage decoder rejects a value out of range', () => {
    expectErrWithIssues(percentageDecoder.decode(150), [
      { message: 'Percentage must be between 0 and 100', path: [] }
    ]);
  });
});
