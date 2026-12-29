---
title: Advanced Usage
category: Guides
group: Documents
---

# Advanced Usage

This guide covers advanced patterns and features of `ts.data.json`. For basic usage, see the [Basic Usage](basic-usage.md) guide.

## Custom Decoders

### String Decoder

You can easily replicate the string decoder:

```typescript
import * as JsonDecoder from 'ts.data.json';
import { customIssue, ok, err } from 'ts.data.json';

const myStringDecoder: JsonDecoder.Decoder<string> = new JsonDecoder.Decoder((json: unknown) => {
  if (typeof json === 'string') {
    return ok(json);
  } else {
    return err([customIssue('Expected a string')]);
  }
});

console.log(myStringDecoder.decode('Hello!')); // { ok: true, value: 'Hello!' }
console.log(myStringDecoder.decode(123)); // { ok: false, issues: [{ code: 'custom', message: 'Expected a string', path: [] }] }
```

### Email Decoder

Leverage built-in decoders and layer other decoders on top by following this pattern with the `flatMap` function.

```typescript
const emailDecoder = JsonDecoder.string().flatMap(email => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email) ? JsonDecoder.constant(email) : JsonDecoder.fail(`Invalid email format: ${email}`);
});

emailDecoder.decode('user@example.com'); // Ok({ value: 'user@example.com' })
emailDecoder.decode('not-an-email'); // Err({ issues: [{ message: 'Invalid email format: not-an-email', path: [] }] })
```

### Date decoder

```typescript
const dateDecoder = JsonDecoder.string().flatMap(str => {
  const date = new Date(str);
  return isNaN(date.getTime()) ? JsonDecoder.fail(`Invalid date format: ${str}`) : JsonDecoder.constant(str);
});

dateDecoder.decode('2024-01-15'); // Ok({ value: '2024-01-15' })
dateDecoder.decode('not-a-date'); // Err({ issues: [{ message: 'Invalid date format: not-a-date', path: [] }] })
```

### Range decoder

```typescript
const ageDecoder = JsonDecoder.number().flatMap(age => {
  return age >= 0 && age <= 120 ? JsonDecoder.constant(age) : JsonDecoder.fail(`Age must be between 0 and 120, got: ${age}`);
});

ageDecoder.decode(25); // Ok({ value: 25 })
ageDecoder.decode(200); // Err({ issues: [{ message: 'Age must be between 0 and 120, got: 200', path: [] }] })
```

### Type guard decoder

If you already have a type guard, use it to create a decoder:

```typescript
function guard<T>(isValid: (value: unknown) => value is T, expected: string): JsonDecoder.Decoder<T> {
  return JsonDecoder.unknown().flatMap(value => (isValid(value) ? JsonDecoder.constant(value) : JsonDecoder.fail(`not a valid ${expected}`)));
}

type Tier = 'free' | 'pro';
const isTier = (value: unknown): value is Tier => value === 'free' || value === 'pro';

const tierDecoder = guard(isTier, 'tier'); // Decoder<Tier>
tierDecoder.decode('pro'); // Ok({ value: 'pro' })
tierDecoder.decode('gold'); // Err({ issues: [{ message: 'not a valid tier', path: [] }] })
```

### Compare two fields

`fail` also accepts a list of issues. Use `customIssue` to set the path of the failing field.

```typescript
const signUpDecoder = JsonDecoder.object({
  password: JsonDecoder.string(),
  repeated: JsonDecoder.string()
}).flatMap(form => {
  return form.password === form.repeated ? JsonDecoder.constant(form) : JsonDecoder.fail([JsonDecoder.customIssue('Passwords do not match', ['repeated'])]);
});

signUpDecoder.decode({ password: 'abc', repeated: 'abd' }); // Err({ issues: [{ message: 'Passwords do not match', path: ['repeated'] }] })
```

## Recursive Types

Handle recursive data structures like trees or linked lists:

```typescript
interface TreeNode {
  value: string;
  children?: TreeNode[];
}

const treeDecoder: JsonDecoder.Decoder<TreeNode> = JsonDecoder.lazy(() =>
  JsonDecoder.object<TreeNode>({
    value: JsonDecoder.string(),
    children: JsonDecoder.optional(JsonDecoder.array(treeDecoder))
  })
);

const tree = {
  value: 'root',
  children: [
    { value: 'child1' },
    {
      value: 'child2',
      children: [{ value: 'grandchild' }]
    }
  ]
};

const result = treeDecoder.decode(tree);
if (result.ok) {
  console.log(JSON.stringify(result.value, null, 2));
}

const badTree = { ...tree, children: [...tree.children, { value: 12 }] };
treeDecoder.decode(badTree);
// Err({ issues: [{ message: '12 is not a valid string', path: ['children', 2, 'value'] }] })
```

### Recursive Unions

When the recursive type is a union, use `discriminatedUnion` and not `oneOf`:

```typescript
type Expression = { kind: 'value'; value: number } | { kind: 'negate'; operand: Expression } | { kind: 'double'; operand: Expression };

const expressionDecoder: JsonDecoder.Decoder<Expression> = JsonDecoder.lazy(() =>
  JsonDecoder.discriminatedUnion('kind', {
    value: JsonDecoder.object({ kind: JsonDecoder.literal('value'), value: JsonDecoder.number() }),
    negate: JsonDecoder.object({ kind: JsonDecoder.literal('negate'), operand: expressionDecoder }),
    double: JsonDecoder.object({ kind: JsonDecoder.literal('double'), operand: expressionDecoder })
  })
);
```

`oneOf` tries the alternatives one after the other. Here, `negate` and `double` both contain `operand`, so `oneOf` can decode each `operand` twice. The time doubles with each level of the input: an input of a few hundred bytes can take minutes. This is a security problem if you do not control the input. `discriminatedUnion` reads the tag first and decodes only one alternative.

`oneOf` is safe for a recursive type when only one alternative contains the recursive field.

## Union Types and Type Discrimination

For composite types, pick the combinator that matches the shape:

| You want…                                                 | Use                                 |
| --------------------------------------------------------- | ----------------------------------- |
| One of several alternatives, tried in order               | `oneOf([a, b, …])`                  |
| One of several strings, numbers or booleans               | `literals(['a', 'b'])`              |
| A tagged union of objects (shared literal field)          | `discriminatedUnion('kind', { … })` |
| To merge several object decoders (intersection / `A & B`) | `allOf([a, b, …])`                  |
| A value that may be `null`                                | `nullable(decoder)`                 |
| A value that may be `undefined`                           | `optional(decoder)`                 |
| A field that can be `null` or absent                      | `optional(nullable(decoder))`       |

`oneOf` is the general union: it returns the first match and, on failure, reports every
alternative. Prefer `nullable`/`optional` over `oneOf([x, null])`/`oneOf([x, undefined])`.

When `oneOf` fails, it reports one issue with the code `no_match`. Its `alternatives` property has the failure of each alternative:

```typescript
const productIdDecoder = JsonDecoder.oneOf([JsonDecoder.string(), JsonDecoder.object({ id: JsonDecoder.string() }).map(product => product.id)]);
const orderDecoder = JsonDecoder.object({ product: productIdDecoder });

orderDecoder.decode({ product: 5 });
// Err({ issues: [{ message: 'no alternative matched (5 is not a valid string or 5 is not a valid object)', path: ['product'] }] })

const result = orderDecoder.decode({ product: {} });
if (!result.ok) {
  const [issue] = result.issues;
  issue.path; // ['product']
  issue.alternatives;
  // [
  //   { message: '{} is not a valid string', path: [] },
  //   { message: 'missing key, expected string', path: ['id'] }
  // ]
}
```

The paths in `alternatives` start at the value that `oneOf` received. To get the location from the root, join them: `[...issue.path, ...alternative.path]`.

### Tagged unions: `discriminatedUnion`

When your variants are objects sharing a literal "tag" field, reach for
`discriminatedUnion`. Knowing the tag field, it validates only the matching variant and
produces precise, single-variant errors — rather than `oneOf`, which would try every
branch and report all of their failures.

```typescript
type Shape = { type: 'circle'; radius: number } | { type: 'rectangle'; width: number; height: number };

const shapeDecoder = JsonDecoder.discriminatedUnion('type', {
  circle: JsonDecoder.object<Extract<Shape, { type: 'circle' }>>({
    type: JsonDecoder.literal('circle'),
    radius: JsonDecoder.number()
  }),
  rectangle: JsonDecoder.object<Extract<Shape, { type: 'rectangle' }>>({
    type: JsonDecoder.literal('rectangle'),
    width: JsonDecoder.number(),
    height: JsonDecoder.number()
  })
});

// Usage
const shapes = [
  { type: 'circle', radius: 5 },
  { type: 'rectangle', width: 10, height: 20 }
];

JsonDecoder.mapOk(JsonDecoder.array(shapeDecoder).decode(shapes), decodedShapes =>
  decodedShapes.map(shape => {
    if (shape.type === 'circle') {
      return `Circle area: ${Math.PI * shape.radius ** 2}`;
    } else {
      return `Rectangle area: ${shape.width * shape.height}`;
    }
  })
); // Ok({ value: ["Circle area: 78.53981633974483", "Rectangle area: 200"] })

// A wrong field reports only the matching variant's failure:
shapeDecoder.decode({ type: 'circle', radius: 'big' });
// Err -> radius: "big" is not a valid number

// An unknown tag lists the expected values:
shapeDecoder.decode({ type: 'triangle' });
// Err -> type: "type" must be one of "circle", "rectangle", but got "triangle"
```

### Unions With Missing Members

A decoder that accepts less than its type compiles:

```typescript
type Severity = 'error' | 'warning';

// Compiles, but rejects 'warning'
const severityDecoder: JsonDecoder.Decoder<Severity> = JsonDecoder.literals(['error']);
```

A `Decoder<'error'>` is assignable to a `Decoder<'error' | 'warning'>`, because each value that it produces is a `Severity`. For the same reason, TypeScript does not report a missing tag in `discriminatedUnion`, or a field of `object<User>({ ... })` with a decoder that accepts too little. It does report a field that has no decoder.

If you can, get the type from the decoder with `FromDecoder`, or from an array declared with `as const`. Then the type and the decoder always match.

If the type already exists, use `satisfies` to require one entry for each member:

```typescript
const severityDecoder = JsonDecoder.enumeration({
  error: 'error',
  warning: 'warning'
} satisfies { [Member in Severity]: Member });

const shapeDecoder = JsonDecoder.discriminatedUnion('type', {
  circle: circleDecoder,
  rectangle: rectangleDecoder
} satisfies Record<Shape['type'], JsonDecoder.Decoder<Shape>>);
```

Now TypeScript reports a missing member and an unknown one. In `discriminatedUnion`, it also reports a variant whose literal is not a tag of the union, for example after you rename a tag. It does not report two variants in the wrong order, such as `circle: rectangleDecoder`.

If each member of the union has exactly one tag, use a stricter type that reports the wrong order too:

```typescript
const shapeDecoder = JsonDecoder.discriminatedUnion('type', {
  circle: circleDecoder,
  rectangle: rectangleDecoder
} satisfies { [Tag in Shape['type']]: JsonDecoder.Decoder<Extract<Shape, { type: Tag }>> });
```

Do not use the stricter type when one member has several tags, such as `{ status: 'none' | 'failed' }`. `Extract` gives `never` for these tags, so TypeScript rejects a correct decoder.

## Complex Transformations

Transform decoded data into different structures:

### Convert snake_case to camelCase

```typescript
type SnakeToCamel<S extends string> = S extends `${infer T}_${infer U}${infer Rest}` ? `${T}${Uppercase<U>}${SnakeToCamel<Rest>}` : S;
type CamelizedRecord<T extends Record<string, unknown>> = {
  [K in keyof T as SnakeToCamel<K & string>]: T[K];
};

function camelizeRecord<T extends Record<string, unknown>>(decoder: JsonDecoder.Decoder<T>): JsonDecoder.Decoder<CamelizedRecord<T>> {
  function snakeToCamel(str: string): string {
    return str
      .toLowerCase() // Ensure lowercase input
      .replace(/[_]+([a-z])/g, (_, letter) => letter.toUpperCase()) // Convert _x to X
      .replace(/^_+|_+$/g, ''); // Remove leading/trailing underscores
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

const camelizeApiUserDecoder = camelizeRecord(
  JsonDecoder.object({
    id: JsonDecoder.number(),
    first_name: JsonDecoder.string(),
    last_name: JsonDecoder.string(),
    email_address: JsonDecoder.string()
  })
);

type User = JsonDecoder.FromDecoder<typeof camelizeApiUserDecoder>;

const apiUserJson = {
  id: 1,
  first_name: 'John', // Notice these are snake cased!
  last_name: 'Doe',
  email_address: 'john@doe.com'
};

const user: User = await camelizeApiUserDecoder.decodePromise(apiUserJson);
// { id: 1, firstName: 'John', lastName: 'Doe', emailAddress: 'john@doe.com' }
```

## Strict Object Validation

Ensure no extra properties exist in objects:

```typescript
interface MiniUser {
  id: number;
  name: string;
}

const strictUserDecoder = JsonDecoder.objectStrict<MiniUser>({
  id: JsonDecoder.number(),
  name: JsonDecoder.string()
});

// This will fail because of extra properties
strictUserDecoder.decode({
  id: 1,
  name: 'John',
  extra: 'field'
});
// Err({ issues: [{ message: 'Unknown key "extra" found in strict object', path: ['extra'] }] })
```

## Record Decoding

Handle objects with dynamic keys:

```typescript
interface MiniUser {
  id: number;
  name: string;
}

const miniUserDecoder = JsonDecoder.object<MiniUser>({
  id: JsonDecoder.number(),
  name: JsonDecoder.string()
});

// Map of user IDs to users
const userMapDecoder = JsonDecoder.record(miniUserDecoder);

const users = {
  user1: { id: 1, name: 'John' },
  user2: { id: 2, name: 'Jane' }
};

const result = userMapDecoder.decode(users);
if (result.ok) {
  console.log(result.value['user1']); // { id: 1, name: "John" }
}
```

## Best Practices for Complex Applications

1. **Modular Decoders**: Break down complex decoders into smaller, reusable parts:

   ```typescript
   const baseUserDecoder = JsonDecoder.object({...});
   const adminUserDecoder = baseUserDecoder.flatMap(user => ...);
   const regularUserDecoder = baseUserDecoder.flatMap(user => ...);
   ```

2. **Validation Factories**: Create functions that generate common validation patterns:

   ```typescript
   const createRangeDecoder = (min: number, max: number, name: string) => JsonDecoder.number().flatMap(n => (n >= min && n <= max ? JsonDecoder.constant(n) : JsonDecoder.fail(`${name} must be between ${min} and ${max}`)));

   const ageDecoder = createRangeDecoder(0, 120, 'Age');
   const percentageDecoder = createRangeDecoder(0, 100, 'Percentage');
   ```

3. **Error Context**: Add meaningful context to error messages:

```typescript
const dateDecoder = JsonDecoder.string().flatMap(str => {
  const date = new Date(str);
  return isNaN(date.getTime()) ? JsonDecoder.fail(`Invalid date format: ${str}`) : JsonDecoder.constant(str);
});
```
