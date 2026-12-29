---
title: Migrating to v5
category: Guides
group: Documents
---

# Migrating from v4 to v5

This guide covers only the upgrade from v4. To upgrade from an older version, first follow the migration guide in the [documentation of v4](https://joanllenas.github.io/ts.data.json/).

## Table of Contents

- [Breaking Changes](#breaking-changes)
  - [1. decode() no longer throws on unusual input](#1-decode-no-longer-throws-on-unusual-input)
  - [2. Rejected values are rendered differently](#2-rejected-values-are-rendered-differently)
  - [3. discriminatedUnion rejects an object or array tag](#3-discriminatedunion-rejects-an-object-or-array-tag)
  - [4. Issues have a code](#4-issues-have-a-code)
  - [5. objectStrict adds the unknown key to the path](#5-objectstrict-adds-the-unknown-key-to-the-path)
  - [6. A Result is a plain object, not a class](#6-a-result-is-a-plain-object-not-a-class)
  - [7. parse() and decodePromise() produce a DecodingError](#7-parse-and-decodepromise-produce-a-decodingerror)

## Breaking Changes

### 1. decode() no longer throws on unusual input

In v4, `decode()` threw an exception for some rejected inputs instead of returning an `Err`. In v5 it returns an `Err` for all of these:

- a BigInt, or an object that contains one
- a circular object
- an object with a `toJSON` method or a getter that throws, when no decoder reads that getter
- JSON nested deeper than the call stack allows, except with `lazy` and `allOf` (see below)
- input that produces more than about 120,000 issues

```typescript
JsonDecoder.string().decode(10n);
// v4: throws TypeError: Do not know how to serialize a BigInt
// v5: Err({ issues: [{ message: '10n is not a valid string', path: [] }] })
```

You can remove a `try`/`catch` that exists only for these inputs.

`decode()` still lets two kinds of exception reach the caller:

- **An exception from code that is not part of the library.** Examples are a `map` or `flatMap` callback, and a getter that a decoder reads.
- **A call stack overflow in `lazy` or `allOf`.** A recursive decoder built with `lazy` calls itself once for each level of the input, and `allOf` merges nested objects level by level. Input nested thousands of levels deep, or circular input, can throw a `RangeError`. If you decode untrusted input with these decoders, limit its size or depth first.

### 2. Rejected values are rendered differently

The text of `message` changes for some inputs. This affects you only if you compare messages.

| Rejected value                   | v4                 | v5                                 |
| -------------------------------- | ------------------ | ---------------------------------- |
| `NaN`, `Infinity`                | `null`             | `NaN`, `Infinity`                  |
| `Symbol('id')`                   | `undefined`        | `Symbol(id)`                       |
| A function                       | `undefined`        | `function`                         |
| Text longer than 100 characters  | The complete text  | The first 100 characters and `...` |
| An `objectStrict` key with a `"` | The key, unescaped | The key, escaped                   |

The 100-character limit applies to each rendered value, not to the complete message.

### 3. discriminatedUnion rejects an object or array tag

In v4, the tag was converted to a string before it was compared. An array that contained a valid tag was therefore accepted. In v5 a tag that is an object or an array is always rejected. String, number and boolean tags work as before.

```typescript
const shapeDecoder = JsonDecoder.discriminatedUnion('kind', {
  circle: JsonDecoder.object({ radius: JsonDecoder.number() })
});

shapeDecoder.decode({ kind: ['circle'], radius: 5 });
// v4: Ok({ value: { radius: 5 } })
// v5: Err({ issues: [{ message: '"kind" must be one of "circle", but got ["circle"]', path: ['kind'] }] })
```

### 4. Issues have a code

Every `DecodingIssue` now has a `code`. Most issues also have `expected` and `received`:

```typescript
JsonDecoder.string().decode(5);
// Err({ issues: [{
//   code: 'invalid_type',
//   message: '5 is not a valid string',
//   path: [],
//   expected: 'string',
//   received: 5
// }] })
```

| Code                 | Reported by                                                                |
| -------------------- | -------------------------------------------------------------------------- |
| `invalid_type`       | Every decoder that expects one type, such as `string`, `array` or `object` |
| `invalid_literal`    | `literal`                                                                  |
| `invalid_enum_value` | `enumeration`                                                              |
| `invalid_length`     | `tuple`, when the number of items is wrong                                 |
| `unknown_key`        | `objectStrict`                                                             |
| `invalid_tag`        | `discriminatedUnion`                                                       |
| `no_match`           | `oneOf`                                                                    |
| `custom`             | `fail` and `customIssue()`                                                 |

When `oneOf` joins several failures at the same path into one issue, the issue keeps their code if they all have the same one. If not, the code is `no_match`.

**If you compare messages,** compare `code` instead. The text of `message` can now change in any release.

**If you create issues yourself,** `code` is required. Use the new `customIssue()` helper:

```typescript
// v4
JsonDecoder.err([{ message: 'Expected a string', path: [] }]);

// v5
JsonDecoder.err([JsonDecoder.customIssue('Expected a string')]);
JsonDecoder.err([JsonDecoder.customIssue('Expected a string', ['user', 'name'])]);
```

**If you log issues or send them to a client,** select the fields that you need. `received` holds the rejected value itself, so an issue can contain private data. `JSON.stringify` also throws if that value is circular or contains a BigInt.

```typescript
if (!result.ok) {
  const safeIssues = result.issues.map(({ code, message, path }) => ({ code, message, path }));
}
```

**If your tests compare complete issues,** they fail because of the new fields. Compare only the fields that you need, for example with `toMatchObject`.

### 5. objectStrict adds the unknown key to the path

In v4, the path of an unknown key was the path of its object, and the key was only in the message. In v5 the key is the last segment of the path.

```typescript
JsonDecoder.objectStrict({ id: JsonDecoder.number() }).decode({ id: 1, extra: true });
// v4: path: []
// v5: path: ['extra']
```

### 6. A Result is a plain object, not a class

The `Ok` and `Err` classes no longer exist. `decode()` returns one of these two objects:

```typescript
{ ok: true, value: 'John' }
{ ok: false, issues: [/* ... */] }
```

The methods are now a property and standalone functions. Both entry points export the functions:

| v4                                 | v5                                  |
| ---------------------------------- | ----------------------------------- |
| `result.isOk()`                    | `result.ok`                         |
| `result.map(fn)`                   | `mapOk(result, fn)`                 |
| `new Ok(value)`, `new Err(issues)` | `ok(value)`, `err(issues)`          |
| `result instanceof Ok`             | `result.ok`                         |
| `result instanceof Err`            | `!result.ok`                        |
| The type `Err<T>`                  | The type `Err`, without a parameter |

The types `Ok<T>` and `Result<T>` keep their names. `Decoder.map()` does not change, only the `map()` method of a result does. In TypeScript, each use of the old API is a compile error.

```typescript
// v4
const email = userDecoder.decode(json).map(user => user.email);
if (email.isOk()) {
  console.log(email.value);
}

// v5
const email = JsonDecoder.mapOk(userDecoder.decode(json), user => user.email);
if (email.ok) {
  console.log(email.value);
}
```

**If your tests use `instanceof` or `toBeInstanceOf`,** replace the test helpers. `ok` is part of the object, so one comparison is enough:

```typescript
import { expect } from 'vitest'; // or Jest
import { ok, type DecodingIssue, type Result } from 'ts.data.json';

// v4
const expectOk = <T>(result: Result<T>, expected: T) => {
  expect(result).toBeInstanceOf(Ok);
  expect(result).toEqual(ok(expected));
};
const expectErr = <T>(result: Result<T>, issues: Partial<DecodingIssue>[]) => {
  expect(result).toBeInstanceOf(Err);
  expect((result as Err<T>).issues).toMatchObject(issues);
};

// v5
const expectOk = <T>(result: Result<T>, expected: T) => {
  expect(result).toEqual(ok(expected));
};
const expectErr = <T>(result: Result<T>, issues: Partial<DecodingIssue>[]) => {
  expect(result).toMatchObject({ ok: false, issues });
};
```

A test that compares a result with `{ value: ... }` or `{ issues: ... }` must add `ok`.

**If your project does not use `strictNullChecks`,** TypeScript does not narrow the type in the `else` branch of `if (result.ok)`, or after `!result.ok`. Write `result.ok === false` to read `issues`. The option `strict` includes `strictNullChecks`.

There are also four new functions: `mapErr`, `getOrElse`, `fold` and `unwrap`. See [Handling Results](basic-usage.md#handling-results).

### 7. parse() and decodePromise() produce a DecodingError

In v4, `parse()` and `decodePromise()` produced a plain `Error`. In v5 they produce a `DecodingError`, which is a subclass of `Error`. Read the issues from `issues`, which has a type:

```typescript
try {
  userDecoder.parse(json);
} catch (error) {
  // v4
  if (error instanceof Error) {
    const issues = error.cause as DecodingIssue[];
  }

  // v5
  if (error instanceof JsonDecoder.DecodingError) {
    const issues = error.issues;
  }
}
```

Most code needs no change. `instanceof Error` is still true, the format of `message` is the same, and `cause` still holds the issues.

**If you compare `error.name`,** the value is now `'DecodingError'`, not `'Error'`. The text of `String(error)` and the first line of `error.stack` start with that name too.

There are also two new functions, `formatIssue` and `formatIssues`. `formatIssues(result.issues)` returns the same text as `error.message`, so you do not need `parse()` only to get that text. See [Handling Results](basic-usage.md#handling-results).
