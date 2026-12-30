---
title: Basic Usage
category: Guides
group: Documents
---

# Basic Usage

`ts.data.json` helps you validate JSON data at runtime with compile-time type safety. This guide will show you how to use the library effectively.

## Requirements

- **TypeScript 5.7 or later**.
- **Node.js 20.19 or later**, if you use Node.js.

## Simple Types

Let's start with the basics. Here's how to decode simple JSON values:

To stay short, the examples in the guides show only the `message` and `path` of an issue. [Handling Results](#handling-results) lists all the fields.

```typescript
import * as JsonDecoder from 'ts.data.json';

// String decoder
const nameDecoder = JsonDecoder.string();
nameDecoder.decode('John'); // Ok({ value: 'John' })
nameDecoder.decode(123); // Err({ issues: [{ message: '123 is not a valid string', path: [] }] })

// Number decoder
const ageDecoder = JsonDecoder.number();
ageDecoder.decode(25); // Ok({ value: 25 })
ageDecoder.decode('25'); // Err({ issues: [{ message: '"25" is not a valid number', path: [] }] })

// Boolean decoder
const isActiveDecoder = JsonDecoder.boolean();
isActiveDecoder.decode(true); // Ok({ value: true })
isActiveDecoder.decode('true'); // Err({ issues: [{ message: '"true" is not a valid boolean', path: [] }] })
```

## Enums

Decode against a TypeScript `enum` with `enumeration`. A rejected value is
formatted with `JSON.stringify`, just like the other primitive decoders, so the
quoting depends on the value's type:

```typescript
enum Color {
  Red = 'red',
  Blue = 'blue'
}

const colorDecoder = JsonDecoder.enumeration(Color); // Decoder<Color>
colorDecoder.decode('red'); // Ok({ value: 'red' })

// A string value keeps its quotes...
colorDecoder.decode('green');
// Err({ issues: [{ message: 'must be one of "red", "blue", but got "green"', path: [] }] })

// ...while a numeric value is rendered without quotes.
enum Priority {
  Low = 1,
  High = 2
}

const priorityDecoder = JsonDecoder.enumeration(Priority);
priorityDecoder.decode(3);
// Err({ issues: [{ message: 'must be one of 1, 2, but got 3', path: [] }] })

// The member names are not values.
priorityDecoder.decode('Low');
// Err({ issues: [{ message: 'must be one of 1, 2, but got "Low"', path: [] }] })
```

## Unions of Literals

Use `literals` for a union of strings, numbers, booleans or `null`:

```typescript
const severityDecoder = JsonDecoder.literals(['error', 'warning']); // Decoder<'error' | 'warning'>
severityDecoder.decode('error'); // Ok({ value: 'error' })
severityDecoder.decode('info');
// Err({ issues: [{ message: 'must be one of "error", "warning", but got "info"', path: [] }] })
```

An array declared with `as const` works too, so the type and the decoder can use the same list:

```typescript
const THEMES = ['dark', 'light'] as const;
type Theme = (typeof THEMES)[number]; // 'dark' | 'light'

const themeDecoder = JsonDecoder.literals(THEMES); // Decoder<'dark' | 'light'>
```

For one value, use `literal`.

If the type already exists, TypeScript does not report a value that is missing from the list. See [Unions With Missing Members](advanced-usage.md#unions-with-missing-members).

## Object Decoding

Most of the time, you'll work with objects. Here's how to decode them:

```typescript
// Define your type
interface User {
  id: number;
  name: string;
  email: string;
  age?: number; // Optional field
}

// Create a decoder
const userDecoder = JsonDecoder.object<User>({
  id: JsonDecoder.number(),
  name: JsonDecoder.string(),
  email: JsonDecoder.string(),
  age: JsonDecoder.optional(JsonDecoder.number())
});

// Valid data
const validJson = {
  id: 1,
  name: 'John Doe',
  email: 'john@example.com',
  age: 30
};

const user = await userDecoder.decodePromise(validJson);
console.log(`Hello ${user.name}!`); // Hello John Doe!

// Invalid data -- all field errors are reported at once
const invalidJson = {
  id: 'not-a-number',
  name: 'John Doe',
  email: 'john@example.com'
};

try {
  await userDecoder.decodePromise(invalidJson);
} catch (error) {
  console.log(error.message); // 'id: "not-a-number" is not a valid number'
}
```

When the JSON does not contain an optional field, the result does not contain it either:

```typescript
userDecoder.decode({ id: 1, name: 'John Doe', email: 'john@example.com' });
// Ok({ value: { id: 1, name: 'John Doe', email: 'john@example.com' } })
```

`object` drops the keys that have no decoder:

```typescript
userDecoder.decode({ id: 1, name: 'John Doe', email: 'john@example.com', theme: 'dark' });
// Ok({ value: { id: 1, name: 'John Doe', email: 'john@example.com' } })
```

If your program writes the decoded value back, for example to a file, these keys are lost. To reject them instead, use [`objectStrict`](advanced-usage.md#strict-object-validation).

### Fields That Can Be Null or Absent

`optional` accepts an absent key but not `null`. `nullable` accepts `null` but not an absent key. `optional(nullable(decoder))` accepts both, and its value can be `null` or `undefined`. To get only `undefined`, convert the `null`:

```typescript
const nullish = <T>(decoder: JsonDecoder.Decoder<T>) => JsonDecoder.optional(JsonDecoder.nullable(decoder).map(value => value ?? undefined));

const profileDecoder = JsonDecoder.object({
  nickname: nullish(JsonDecoder.string())
}); // Decoder<{ nickname?: string }>

profileDecoder.decode({}); // Ok({ value: {} })
profileDecoder.decode({ nickname: null }); // Ok({ value: { nickname: undefined } })
```

`optional` must be the outer decoder. With `optional(...).map(...)`, the property is not optional in the type.

## Nested Objects

For complex objects with nested structures:

```typescript
interface Address {
  street: string;
  city: string;
  country: string;
}

interface User {
  id: number;
  name: string;
  address: Address;
}

// Create decoders for nested structures
const addressDecoder = JsonDecoder.object<Address>({
  street: JsonDecoder.string(),
  city: JsonDecoder.string(),
  country: JsonDecoder.string()
});

const userDecoder = JsonDecoder.object<User>({
  id: JsonDecoder.number(),
  name: JsonDecoder.string(),
  address: addressDecoder // Use the nested decoder
});

const json = {
  id: 1,
  name: 'John Doe',
  address: {
    street: '123 Main St',
    city: 'Boston',
    country: 'USA'
  }
};

console.log(
  await userDecoder.decodePromise(json).then(user => `${user.name} lives in ${user.address.city}`) // John Doe lives in Boston
);
```

## Arrays

Decoding arrays of values:

```typescript
// Array of strings
const tagsDecoder = JsonDecoder.array(JsonDecoder.string());
tagsDecoder.decode(['typescript', 'json', 'decoder']); // Ok({ value: ["typescript", "json", "decoder"] })
tagsDecoder.decode(['typescript', 123, 'decoder']);
// Err({ issues: [{ message: '123 is not a valid string', path: [1] }] })

// Array of objects
const usersDecoder = JsonDecoder.array(userDecoder);
await usersDecoder
  .decodePromise([
    { id: 1, name: 'John', email: 'john@example.com' },
    { id: 2, name: 'Jane', email: 'jane@example.com' }
  ])
  .then(users => users.map(user => user.id)); // [1, 2]

usersDecoder.decode([
  { id: 1, name: 'John' },
  { id: 2, name: 'Jane', email: 'jane@example.com' }
]);
// Err({ issues: [{ message: 'missing key, expected string', path: [0, 'email'] }] })
```

## Error Recovery

Use `fallback` to provide fallback values:

```typescript
const numberOrZero = JsonDecoder.fallback(JsonDecoder.number(), 0);

numberOrZero.decode('not a number'); // Ok({ value: 0 })
```

The second argument can also be a function. It receives the issues and returns the value:

```typescript
const tagsDecoder = JsonDecoder.fallback(JsonDecoder.array(JsonDecoder.string()), issues => {
  console.warn(`Used the default tags: ${issues.length} issues`);
  return [];
});
```

Use a function in these two cases:

- You want to know that the default value was used. Without a function, the issues are lost.
- The default value is an array or an object, and your code changes it. Without a function, every failure returns the same array or object.

The issues that the function receives are different from the issues in a result:

- Their paths start at the value that `fallback` received, not at the root. If you log them, add the name of the field yourself.
- When the key of the field is absent, that value is `undefined`. The code is then `invalid_type`, for example, and not `missing_key`.

To ignore a wrong value of an optional field, use `undefined` as the default value and put `optional` outside:

```typescript
const lenient = <T>(decoder: JsonDecoder.Decoder<T>) => JsonDecoder.optional(JsonDecoder.fallback(decoder, undefined));

const settingsDecoder = JsonDecoder.object({
  theme: lenient(JsonDecoder.string())
}); // Decoder<{ theme?: string }>

settingsDecoder.decode({ theme: 5 }); // Ok({ value: { theme: undefined } })
```

Without `optional`, the type is `{ theme: string | undefined }`, so the property is required.

You can use other strategies combining other decoders:

```typescript
const statusDecoder = JsonDecoder.oneOf([
  JsonDecoder.literal('active'),
  JsonDecoder.literal('inactive'),
  JsonDecoder.constant('unknown') // always succeeds with 'unknown'
]);
statusDecoder.decode('inactive'); // Ok({ value: 'inactive' })
statusDecoder.decode('zxytwqgtyb'); // Ok({ value: 'unknown' })
```

### Keep the Valid Items of an Array

`array` fails if one item fails. To keep the valid items, decode each item separately:

```typescript
function validItemsOf<T>(decoder: JsonDecoder.Decoder<T>): JsonDecoder.Decoder<T[]> {
  return JsonDecoder.array(JsonDecoder.unknown()).map(items =>
    items.flatMap((item, index) => {
      const result = decoder.decode(item);
      if (result.ok) {
        return [result.value];
      }
      console.warn(`Item ${index} is not valid: ${JsonDecoder.formatIssues(result.issues)}`);
      return [];
    })
  );
}

validItemsOf(JsonDecoder.number()).decode([1, 'x', 2]); // Ok({ value: [1, 2] })
// Logs: Item 1 is not valid: "x" is not a valid number
```

## Handling Results

`decode()` returns a `Result`, which is a plain object with one of two shapes:

- `{ ok: true, value }` on success. The guides write it as `Ok({ value })`.
- `{ ok: false, issues }` on failure. The guides write it as `Err({ issues })`.

Check `ok` to know which one you have:

```typescript
const result: JsonDecoder.Result<User> = userDecoder.decode(validUserJson);
if (result.ok) {
  console.log(result.value.email); // john@example.com
} else {
  console.log(result.issues);
}
```

These functions work with a result, and both entry points export them:

| Function                          | Returns                                                                    |
| --------------------------------- | -------------------------------------------------------------------------- |
| `mapOk(result, fn)`               | A result with the transformed value. A failed result does not change.      |
| `mapErr(result, fn)`              | A result with the transformed issues. A successful result does not change. |
| `getOrElse(result, defaultValue)` | The value, or `defaultValue` on failure.                                   |
| `fold(result, onOk, onErr)`       | What `onOk` returns for the value, or what `onErr` returns for the issues. |
| `unwrap(result)`                  | The value. Throws the same error as `parse()` on failure.                  |

```typescript
const uppercasedEmail = JsonDecoder.mapOk(result, user => user.email.toUpperCase());
// Ok({ value: 'JOHN@EXAMPLE.COM' })

const greeting = JsonDecoder.fold(
  result,
  user => `Hello, ${user.name}`,
  issues => `The user is not valid: ${issues[0].message}`
);
```

When a decode fails, the `Err` result holds an `issues` array. Each entry contains a human-readable `message` and a `path` pointing to the failing field:

```typescript
const result = userDecoder.decode({ id: 'bad', name: 42, email: 'john@example.com' });
if (!result.ok) {
  result.issues.forEach(issue => {
    console.log(JsonDecoder.formatIssue(issue));
    // id: "bad" is not a valid number
    // name: 42 is not a valid string
  });
}
```

These functions convert issues to text:

| Function                | Returns                                                                       |
| ----------------------- | ----------------------------------------------------------------------------- |
| `formatIssue(issue)`    | The location and the message. For an issue at the root, only the message.     |
| `formatIssues(issues)`  | All issues in one text. It is the message of the error that `parse()` throws. |
| `formatIssuePath(path)` | Only the location, such as `users[0].email`.                                  |

An issue has these fields:

| Field          | Content                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------- |
| `code`         | The kind of failure, such as `invalid_type` or `unknown_key`. It is stable across releases.  |
| `message`      | Text for people. It can change in any release.                                               |
| `path`         | The keys and indexes from the root to the failing field.                                     |
| `expected`     | A description of the accepted value, when the decoder has one. It can change in any release. |
| `received`     | The rejected value itself, when the decoder reports it.                                      |
| `alternatives` | Why each alternative of a `oneOf` failed. Only an issue with the code `no_match` has it.     |

Compare `code` in your program, not `message` or `expected`:

```typescript
if (!result.ok) {
  const unknownKeys = result.issues.filter(issue => issue.code === 'unknown_key');
}
```

A rejected value longer than 100 characters is cut in the message and ends with `...`. If its arrays or objects are nested very deeply, the message shows the inner ones as `"..."`. `formatIssues` cuts its text at 10,000 characters in the same way. `issues` always contains every issue.

### Private Data in Issues

`message`, `received` and `alternatives` contain the rejected value. The message of a `DecodingError` contains it too. If the input can contain private data, such as a token or an email address, log only the other fields:

```typescript
const withoutValues = ({ code, path, expected, alternatives }: JsonDecoder.DecodingIssue): object => ({
  code,
  path,
  expected,
  alternatives: alternatives?.map(withoutValues)
});

if (!result.ok) {
  console.warn(JSON.stringify(result.issues.map(withoutValues)));
  // [{"code":"invalid_type","path":["id"],"expected":"number"}]
}
```

The function calls itself for `alternatives`, because they are the only fields that say why a `oneOf` failed.

`path` contains keys of the input. With `record` and `objectStrict`, the input chooses these keys, so they can be private too.

`fail` and `customIssue` use the message that you write. Their issues have no `received`.

### Errors That parse() Throws

`parse()`, `decodePromise()` and `unwrap()` do not return a result. On failure they produce a `DecodingError`, which has the same `issues`:

```typescript
try {
  userDecoder.parse({ id: 'bad', name: 'John', email: 'john@example.com' });
} catch (error) {
  if (error instanceof JsonDecoder.DecodingError) {
    console.log(error.message); // id: "bad" is not a valid number
    console.log(error.issues[0].code); // invalid_type
  }
}
```

`instanceof` fails if your project loads two copies of the package. Examples are two versions, or one version loaded with both `import` and `require`. In that case, check `error.name === 'DecodingError'`.

`decode()` does not throw on invalid data. Only two kinds of exception reach the caller: one thrown by your own code, such as a `map` callback, and a call stack overflow when `lazy` or `allOf` reads very deeply nested or circular input.

### Name the Source of an Error

A `DecodingError` does not say which file or record contained the JSON. To add it, use `decode()` and throw your own error:

```typescript
const result = userDecoder.decode(json);
if (!result.ok) {
  throw new Error(`user-1.json: ${JsonDecoder.formatIssues(result.issues)}`);
  // user-1.json: id: "bad" is not a valid number
}
```

### Decode JSON Text

A decoder reads a value, not a text, and `JSON.parse` throws if the text is not valid JSON. This function returns an issue instead, so the caller handles only one kind of failure:

```typescript
function decodeText<T>(decoder: JsonDecoder.Decoder<T>, text: string): JsonDecoder.Result<T> {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // The message of the exception can contain a part of the text, which can be private.
    return JsonDecoder.err([JsonDecoder.customIssue('not valid JSON')]);
  }
  return decoder.decode(json);
}

decodeText(JsonDecoder.number(), '5'); // Ok({ value: 5 })
decodeText(JsonDecoder.number(), '{'); // Err({ issues: [{ message: 'not valid JSON', path: [] }] })
```

## Type Inference

You can use the `FromDecoder` type to infer types from decoders:

```typescript
import { FromDecoder } from 'ts.data.json';

const userDecoder = JsonDecoder.object({
  id: JsonDecoder.number(),
  name: JsonDecoder.string(),
  email: JsonDecoder.string(),
  age: JsonDecoder.optional(JsonDecoder.number())
});

// Instead of manually defining the User interface:
type User = JsonDecoder.FromDecoder<typeof userDecoder>;
// type User = { id: number; name: string; email: string; age?: number }
```

## Choosing an Entry Point

Everything above uses the main entry point, where a decoder is a class instance and you call methods on it. There is a second entry point, `ts.data.json/mini`, where a decoder is a plain function and the methods are standalone imports:

```typescript
import * as J from 'ts.data.json/mini';

const userDecoder = J.object({
  id: J.number(),
  name: J.string()
});

J.decode(userDecoder, json); // instead of userDecoder.decode(json)
J.parse(userDecoder, json); // instead of userDecoder.parse(json)
J.map(J.string(), s => s.trim()); // instead of .map(s => s.trim())
```

Both entry points validate identically and report the same issues. `mini` exists to drop the class wrapper, which saves about 1 kB minified: roughly 750 bytes instead of 1970 for a single decoder. Use it when you are counting bytes, and the main entry point when you prefer the chained method style.

Decoders from the two entry points are different types and cannot be mixed, so pick one per project.

## Best Practices

1. **Reuse Decoders**: Create reusable decoders for common patterns:

   ```typescript
   const numToStringDecoder = JsonDecoder.number().map(n => n.toString(10));
   numToStringDecoder.decode(123); // Ok({ value: "123" })

   const dateDecoder = JsonDecoder.string().flatMap(...);
   const emailDecoder = JsonDecoder.string().flatMap(...);
   ```

2. **Type Safety**: Let TypeScript help you by using type annotations and inference:

```typescript
   const myDecoder = JsonDecoder.object(...);
   type User = JsonDecoder.FromDecoder<typeof myDecoder>;
```
