---
title: Migrating to v5
category: Guides
group: Documents
---

# Migrating from v4 to v5

This guide covers only the upgrade from v4. To upgrade from an older version, first follow the migration guide in the [documentation of v4](https://joanllenas.github.io/ts.data.json/).

## Table of Contents

- [What You Need to Do](#what-you-need-to-do)
- [Breaking Changes](#breaking-changes)
  - [1. decode() no longer throws on unusual input](#1-decode-no-longer-throws-on-unusual-input)
  - [2. Rejected values are rendered differently](#2-rejected-values-are-rendered-differently)
  - [3. discriminatedUnion rejects an object or array tag](#3-discriminatedunion-rejects-an-object-or-array-tag)
  - [4. Issues have a code](#4-issues-have-a-code)
  - [5. objectStrict adds the unknown key to the path](#5-objectstrict-adds-the-unknown-key-to-the-path)
  - [6. A Result is a plain object, not a class](#6-a-result-is-a-plain-object-not-a-class)
  - [7. parse() and decodePromise() produce a DecodingError](#7-parse-and-decodepromise-produce-a-decodingerror)
  - [8. Object decoders reject built-in types and read only own keys](#8-object-decoders-reject-built-in-types-and-read-only-own-keys)
  - [9. number() rejects NaN and Infinity](#9-number-rejects-nan-and-infinity)
  - [10. enumeration() rejects the names of a numeric enum](#10-enumeration-rejects-the-names-of-a-numeric-enum)
  - [11. Input that v4 decoded incorrectly](#11-input-that-v4-decoded-incorrectly)
  - [12. A custom decoder receives unknown](#12-a-custom-decoder-receives-unknown)
  - [13. An optional field is an optional property](#13-an-optional-field-is-an-optional-property)
  - [14. DecoderOutput is now FromDecoder](#14-decoderoutput-is-now-fromdecoder)
  - [15. succeed() is now unknown()](#15-succeed-is-now-unknown)
  - [16. fallback() takes the decoder first](#16-fallback-takes-the-decoder-first)
  - [17. oneOf(), fail() and err() have more precise types](#17-oneof-fail-and-err-have-more-precise-types)
  - [18. null() and undefined() are removed](#18-null-and-undefined-are-removed)
  - [19. Node.js 20.19 and TypeScript 5.7 are the minimum versions](#19-nodejs-2019-and-typescript-57-are-the-minimum-versions)
- [CommonJS Support Ends in v6](#commonjs-support-ends-in-v6)

## What You Need to Do

Most decoders need no change. The numbers in the tables are links to the sections of this guide.

Before you start, make sure that you have Node.js 20.19 and TypeScript 5.7, or later versions. See [section 19][19].

v5 still supports CommonJS, but it is the last major version that does. See [CommonJS Support Ends in v6](#commonjs-support-ends-in-v6).

### First, check these cases

TypeScript does not report these changes. Look for them before you upgrade.

| Check this if                                                                              | What changed                                                                               | Section       |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ------------- |
| You decode values that do not come from `JSON.parse`                                       | Object decoders reject built-in types, such as `Map` and `Date`, and ignore inherited keys | [8]           |
| `number()` can receive `NaN` or `Infinity`                                                 | They are rejected                                                                          | [9]           |
| You use `enumeration()` with a numeric enum                                                | The names of the members are rejected                                                      | [10]          |
| The tag of a `discriminatedUnion()` can be an array or an object                           | It is always rejected                                                                      | [3]           |
| You use `Object.keys`, `in` or a spread with a decoded object that has optional fields     | An absent key is now absent from the result                                                | [13]          |
| You use `succeed()` after `map()`                                                          | `constant(value)` returns the changed value, not the original input                        | [15]          |
| You log issues or send them to a client                                                    | An issue now contains the rejected value                                                   | [4]           |
| Your code reads the issues of a `oneOf()`                                                  | It reports one issue, and the others are in its `alternatives` property                    | [4]           |
| The default value of a `fallback()` is a function                                          | The function is called, and the result is what it returns                                  | [16]          |
| Your tests compare complete results or issues                                              | Both have new fields                                                                       | [4], [6]      |
| Your code compares messages or `error.name`, or uses the path of an `objectStrict()` issue | These values changed                                                                       | [2], [5], [7] |

### Then, replace these names and signatures

TypeScript reports each of these, except where a value has the type `any`. [Section 16][16] has one more exception. In a JavaScript project, search for the v4 code.

| v4                                                   | v5                                             | Section |
| ---------------------------------------------------- | ---------------------------------------------- | ------- |
| `result.isOk()`                                      | `result.ok`                                    | [6]     |
| `result.map(fn)`                                     | `mapOk(result, fn)`                            | [6]     |
| `new Ok(value)`, `new Err(issues)`                   | `ok(value)`, `err(issues)`                     | [6]     |
| `result instanceof Ok`, `result instanceof Err`      | `result.ok`, `!result.ok`                      | [6]     |
| The type `Err<T>`                                    | The type `Err`                                 | [6]     |
| `err([{ message, path }])`                           | `err([customIssue(message, path)])`            | [4]     |
| `succeed()`                                          | `unknown()`, or `constant(value)` in `flatMap` | [15]    |
| `fallback(defaultValue, decoder)`                    | `fallback(decoder, defaultValue)`              | [16]    |
| `null()`, `undefined()`                              | `nullValue()`, `undefinedValue()`              | [18]    |
| `DecoderOutput`                                      | `FromDecoder`                                  | [14]    |
| A custom decoder that uses its input without a check | Check the type of the input first              | [12]    |
| `object(fields)` with a generic `DecoderObject<T>`   | `object<T>(fields)`                            | [13]    |

### These changes need no work

| Change                                                                               | Section |
| ------------------------------------------------------------------------------------ | ------- |
| `decode()` returns an `Err` for unusual input, such as a BigInt, instead of throwing | [1]     |
| `parse()` and `decodePromise()` produce a `DecodingError`, which is still an `Error` | [7]     |
| Some input that v4 decoded incorrectly now gives the correct result                  | [11]    |
| `oneOf()`, `fail()` and `err()` have more precise types                              | [17]    |

[1]: #1-decode-no-longer-throws-on-unusual-input
[2]: #2-rejected-values-are-rendered-differently
[3]: #3-discriminatedunion-rejects-an-object-or-array-tag
[4]: #4-issues-have-a-code
[5]: #5-objectstrict-adds-the-unknown-key-to-the-path
[6]: #6-a-result-is-a-plain-object-not-a-class
[7]: #7-parse-and-decodepromise-produce-a-decodingerror
[8]: #8-object-decoders-reject-built-in-types-and-read-only-own-keys
[9]: #9-number-rejects-nan-and-infinity
[10]: #10-enumeration-rejects-the-names-of-a-numeric-enum
[11]: #11-input-that-v4-decoded-incorrectly
[12]: #12-a-custom-decoder-receives-unknown
[13]: #13-an-optional-field-is-an-optional-property
[14]: #14-decoderoutput-is-now-fromdecoder
[15]: #15-succeed-is-now-unknown
[16]: #16-fallback-takes-the-decoder-first
[17]: #17-oneof-fail-and-err-have-more-precise-types
[18]: #18-null-and-undefined-are-removed
[19]: #19-nodejs-2019-and-typescript-57-are-the-minimum-versions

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

| Rejected value                   | v4                                                                      | v5                                 |
| -------------------------------- | ----------------------------------------------------------------------- | ---------------------------------- |
| `NaN`, `Infinity`                | `null`                                                                  | `NaN`, `Infinity`                  |
| `Symbol('id')`                   | `undefined`                                                             | `Symbol(id)`                       |
| A function                       | `undefined`                                                             | `function`                         |
| Text longer than 100 characters  | The complete text, or the first 10,000 characters and `...` since 4.4.3 | The first 100 characters and `...` |
| More than 33 nested levels       | The complete text                                                       | `"..."` for the inner levels       |
| An `objectStrict` key with a `"` | The key, unescaped                                                      | The key, escaped                   |

The 100-character limit applies to each rendered value, not to the complete message.

These messages have a new text:

| Failure                         | v4                                  | v5                                                                            |
| ------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------- |
| A required key is absent        | `undefined is not a valid string`   | `missing key, expected string`                                                |
| `enumeration` rejects the value | `"green" is not a valid enum value` | `must be one of "red", "blue", but got "green"`                               |
| `oneOf` finds no match          | `no alternative matched (tried 2)`  | `no alternative matched (5 is not a valid string or 5 is not a valid object)` |

The list of failures in a `oneOf` message is cut at 1000 characters. The message of the error that `parse()` and `decodePromise()` produce is cut at 10,000 characters. In v4, it is cut at 1,000,000 characters since 4.4.3.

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
| `missing_key`        | The object decoders, when the input does not contain a required key        |
| `invalid_literal`    | `literal` and `literals`                                                   |
| `invalid_enum_value` | `enumeration`                                                              |
| `invalid_length`     | `tuple`, when the number of items is wrong                                 |
| `unknown_key`        | `objectStrict`                                                             |
| `invalid_tag`        | `discriminatedUnion`                                                       |
| `no_match`           | `oneOf`                                                                    |
| `custom`             | `fail` and `customIssue()`                                                 |

An issue with the code `missing_key` has no `received`. If your decoder for the field creates its own issue with `fail` or `customIssue()`, that issue does not change.

**`oneOf` reports one issue.** In v4, it reported a summary and then the failures of the alternatives, all in the same list. In v5 the failures are in the `alternatives` property of the summary:

```typescript
const idDecoder = JsonDecoder.oneOf([JsonDecoder.string(), JsonDecoder.object({ id: JsonDecoder.string() })]);

JsonDecoder.object({ product: idDecoder }).decode({ product: { id: 5 } });
// v4: Err({ issues: [
//   { message: 'no alternative matched (tried 2)', path: ['product'] },
//   { message: '{"id":5} is not a valid string', path: ['product'] },
//   { message: '5 is not a valid string', path: ['product', 'id'] }
// ] })
// v5: Err({ issues: [{
//   message: 'no alternative matched ({"id":5} is not a valid string; id: 5 is not a valid string)',
//   path: ['product'],
//   alternatives: [
//     { message: '{"id":5} is not a valid string', path: [] },
//     { message: '5 is not a valid string', path: ['id'] }
//   ]
// }] })
```

The paths in `alternatives` start at the value that `oneOf` received, not at the root.

When `oneOf` joins several failures at the same path into one item of `alternatives`, the item keeps their code if they all have the same one. If not, the code is `no_match`.

**If you compare messages,** compare `code` instead. The text of `message` can now change in any release.

**If you create issues yourself,** `code` is required. Use the new `customIssue()` helper:

```typescript
// v4
JsonDecoder.err([{ message: 'Expected a string', path: [] }]);

// v5
JsonDecoder.err([JsonDecoder.customIssue('Expected a string')]);
JsonDecoder.err([JsonDecoder.customIssue('Expected a string', ['user', 'name'])]);
```

**If you log issues or send them to a client,** select the fields that you need. `received` holds the rejected value itself, and `message` and `alternatives` contain it too, so an issue can contain private data. `JSON.stringify` also throws if that value is circular or contains a BigInt.

```typescript
if (!result.ok) {
  const safeIssues = result.issues.map(({ code, path, expected }) => ({ code, path, expected }));
}
```

In v4, `message` already contained the rejected value. See [Private Data in Issues](basic-usage.md#private-data-in-issues).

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

### 8. Object decoders reject built-in types and read only own keys

This section is about `object`, `objectStrict`, `record`, `emptyObject` and `discriminatedUnion`.

**They reject built-in types.** Examples are `Date`, `Map`, `Set`, `RegExp`, `Error`, `URL`, `Buffer`, and browser types such as `FormData`. In v4, `record` returned an empty object for them, so the wrong input was not reported.

```typescript
JsonDecoder.record(JsonDecoder.number()).decode(new Map([['a', 1]]));
// v4: Ok({ value: {} })
// v5: Err({ issues: [{ message: '[object Map] is not a valid object', path: [] }] })
```

They still accept the output of `JSON.parse`, object literals, objects without a prototype, class instances and `process.env`.

If you need to decode a built-in type, convert it to an object first:

```typescript
settingsDecoder.decode(Object.fromEntries(map)); // also for FormData
settingsDecoder.decode({ ...element.dataset });
```

**They read only own keys.** An inherited key is not part of the data:

- `object`, `objectStrict` and `discriminatedUnion` read an inherited key as `undefined`. This includes a getter that a class declares.
- `objectStrict` does not report an inherited key as unknown.

```typescript
class Row {
  firstName = 'Marty';
  get name() {
    return this.firstName;
  }
}
const row = new Row();
const nameDecoder = JsonDecoder.object({ name: JsonDecoder.string() });

nameDecoder.decode(row);
// v4: Ok({ value: { name: 'Marty' } })
// v5: Err({ issues: [{ message: 'missing key, expected string', path: ['name'] }] })

nameDecoder.decode({ name: row.name }); // Ok({ value: { name: 'Marty' } })
```

### 9. number() rejects NaN and Infinity

In v4, `number()` accepted `NaN`, `Infinity` and `-Infinity`. In v5 it accepts only finite numbers. JSON text can produce `Infinity`: `JSON.parse('1e999')` returns it.

```typescript
JsonDecoder.number().decode(NaN);
// v4: Ok({ value: NaN })
// v5: Err({ issues: [{ message: 'NaN is not a valid number', path: [] }] })
```

If you need these values, write a decoder that accepts them:

```typescript
const anyNumberDecoder = new JsonDecoder.Decoder<number>(json => (typeof json === 'number' ? JsonDecoder.ok(json) : JsonDecoder.err([JsonDecoder.customIssue('Expected a number')])));
```

### 10. enumeration() rejects the names of a numeric enum

At runtime, a numeric enum also contains the name of each member. In v4, `enumeration()` accepted these names as if they were values. In v5 it accepts only the values. String enums do not change.

```typescript
enum Priority {
  Low = 1,
  High = 2
}

const priorityDecoder = JsonDecoder.enumeration(Priority);

priorityDecoder.decode(1); // Ok({ value: 1 })
priorityDecoder.decode('Low');
// v4: Ok({ value: 'Low' })
// v5: Err({ issues: [{ message: 'must be one of 1, 2, but got "Low"', path: [] }] })
```

If your JSON contains the names, convert each name to its value:

```typescript
const priorityNameDecoder = JsonDecoder.enumeration({ Low: 'Low', High: 'High' }).map(name => Priority[name]);

priorityNameDecoder.decode('Low'); // Ok({ value: 1 })
```

**The types are stricter.** Most code needs no change, because `enumeration<Priority>(Priority)` still compiles. TypeScript now reports an error in these cases:

- The type argument does not match the enum, such as `enumeration<Priority>(Color)`.
- The object contains a value that is not a string or a number.
- The argument has a wider type, such as a parameter of the type `object`.

The type argument is now optional. `enumeration(Priority)` returns a `Decoder<Priority>`. In v4 it returned a `Decoder<unknown>`.

### 11. Input that v4 decoded incorrectly

These inputs now give the correct result. You need no change, unless your code depends on the old result.

| Input                                                                       | v4                                                                      | v5                                      |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------- |
| A `__proto__` key from `JSON.parse`                                         | The value became the prototype of the result                            | The value is a normal key of the result |
| An array of another realm, such as an iframe, in `array` or `tuple`         | Rejected                                                                | Accepted                                |
| `process.env`, a class instance or an object without a prototype in `allOf` | Each decoder after the first one received only the result of the others | Each decoder receives all keys          |

If a result can contain a `__proto__` key, copy it with `{ ...result.value }`. `Object.assign` sets the prototype of the copy instead.

### 12. A custom decoder receives unknown

This is a change of types only. It affects you if you write your own decode functions, with `new JsonDecoder.Decoder(...)` or as a `Decoder<T>` of `ts.data.json/mini`.

In v4, the input of a decode function had the type `any`, so TypeScript did not check how you used it. In v5 it has the type `unknown`.

```typescript
const lengthDecoder = new JsonDecoder.Decoder<number>(json => JsonDecoder.ok(json.length));
// v4: compiles, and decode(null) throws a TypeError
// v5: compile error, 'json' is of type 'unknown'
```

Check the type before you use the value:

```typescript
const lengthDecoder = new JsonDecoder.Decoder<number>(json => (typeof json === 'string' ? JsonDecoder.ok(json.length) : JsonDecoder.err([JsonDecoder.customIssue('Expected a string')])));
```

If you only transform a value, use `map` on an existing decoder instead:

```typescript
const lengthDecoder = JsonDecoder.string().map(text => text.length);
```

A decode function whose parameter has another type, such as `(json: string) => ...`, is also a compile error. A decoder can receive any input, so declare the parameter as `unknown`.

`decode()`, `parse()` and `decodePromise()` also take `unknown`. They accept the same arguments as before, so calls to them do not change.

`FromDecoder` now returns `never` for an object that is not a decoder. In v4 it also accepted an object that only had a similar `decode` method.

### 13. An optional field is an optional property

This section is about `object` and `objectStrict`.

**An absent key stays absent.** In v4, the result contained a key for every field, with the value `undefined` when the key was not in the input. In v5 the result does not contain that key.

```typescript
const userDecoder = JsonDecoder.object({
  name: JsonDecoder.string(),
  age: JsonDecoder.optional(JsonDecoder.number())
});

userDecoder.decode({ name: 'Marty' });
// v4: Ok({ value: { name: 'Marty', age: undefined } })
// v5: Ok({ value: { name: 'Marty' } })
```

`user.age` is `undefined` in both versions, and `JSON.stringify` returns the same text. Your code is affected if it uses the keys of the result:

- `Object.keys(user)` does not contain `age`, and `'age' in user` is `false`.
- `{ ...defaults, ...user }` keeps the value of `defaults.age`. In v4, `undefined` replaced it.
- A strict comparison in a test, such as `toStrictEqual`, fails if it expects `age: undefined`.

The rule is the same for every decoder that returns `undefined` for an absent key, such as `undefinedValue()` or `unknown()`. If the input contains the key with the value `undefined`, the result contains it too. This is not possible in JSON text.

If you need the key in every result, add it with `map`:

```typescript
const userWithAgeDecoder = userDecoder.map(user => ({ ...user, age: user.age }));

userWithAgeDecoder.decode({ name: 'Marty' }); // Ok({ value: { name: 'Marty', age: undefined } })
```

**The inferred type is optional.** If you use `object<User>(...)` with an explicit type argument, the output type is still `User`. Without it, a field with `optional()` now gives an optional property:

```typescript
type User = JsonDecoder.FromDecoder<typeof userDecoder>;
// v4: { name: string; age: number | undefined }
// v5: { name: string; age?: number }
```

You do not need an interface only to make the property optional.

TypeScript now reports an error in these two cases:

- You assign the result to a type that requires the key, such as `{ name: string; age: number | undefined }`. Change the type to `age?: number`.
- A generic function passes its parameter `fields: DecoderObject<T>` to `object(fields)` and returns a `Decoder<T>`. Write `object<T>(fields)`.

With an explicit type argument, TypeScript cannot report the first case. If your `User` has `age: number | undefined`, change it to `age?: number`.

Only `optional()` makes the property optional. The type of `optional(...).map(...)` does not change. To make that property optional, call `map` inside `optional()`:

```typescript
const eventDecoder = JsonDecoder.object({
  endsAt: JsonDecoder.optional(JsonDecoder.string().map(text => new Date(text)))
});
// Decoder<{ endsAt?: Date }>
```

### 14. DecoderOutput is now FromDecoder

v4 exported two names for the same type. v5 keeps only `FromDecoder`, in both entry points. If you use `DecoderOutput`, replace the name:

```typescript
// v4
type User = JsonDecoder.DecoderOutput<typeof userDecoder>;

// v5
type User = JsonDecoder.FromDecoder<typeof userDecoder>;
```

### 15. succeed() is now unknown()

`unknown()` accepts any input, as `succeed()` did. Only the name and the output type change. The output type is `unknown` instead of `any`, so TypeScript now requires you to check the value before you use it.

```typescript
// v4
const eventDecoder = JsonDecoder.object({ name: JsonDecoder.string(), payload: JsonDecoder.succeed() });
// Decoder<{ name: string; payload: any }>

// v5
const eventDecoder = JsonDecoder.object({ name: JsonDecoder.string(), payload: JsonDecoder.unknown() });
// Decoder<{ name: string; payload: unknown }>
```

With an explicit type argument, such as `object<AppEvent>(...)`, TypeScript reports an error if the property has another type than `unknown` or `any`. In v4 the value was not checked. Write a decoder for that property.

**If you use `succeed()` in `flatMap` to accept a value,** replace it with `constant(value)`, which keeps the type:

```typescript
// v4
const ageDecoder = JsonDecoder.number().flatMap(age => (age >= 0 ? JsonDecoder.succeed() : JsonDecoder.fail('Invalid age')));
// Decoder<any>

// v5
const ageDecoder = JsonDecoder.number().flatMap(age => (age >= 0 ? JsonDecoder.constant(age) : JsonDecoder.fail('Invalid age')));
// Decoder<number>
```

The two are different if a `map` comes before the `flatMap`. `succeed()` returned the original input, without the change that `map` made. `constant(value)` returns the changed value:

```typescript
const trimmedDecoder = JsonDecoder.string().map(text => text.trim());

trimmedDecoder.flatMap(text => JsonDecoder.unknown()).decode(' Marty '); // Ok({ value: ' Marty ' }), the same as succeed() in v4
trimmedDecoder.flatMap(text => JsonDecoder.constant(text)).decode(' Marty '); // Ok({ value: 'Marty' })
```

### 16. fallback() takes the decoder first

```typescript
// v4
JsonDecoder.fallback(0, JsonDecoder.number());

// v5
JsonDecoder.fallback(JsonDecoder.number(), 0);
```

TypeScript reports the old order, with two exceptions. Search for `fallback(` if one of them applies to your code:

- The default value has the type `any`.
- The default value is `null` or `undefined`, and the project does not use `strictNullChecks`.

At runtime, the old order throws a `TypeError`.

**A default value that is a function is now called.** It receives the issues, and `fallback` returns its result. See [Error Recovery](basic-usage.md#error-recovery). This affects you only if the decoder produces functions. In that case, return the function from another one:

```typescript
JsonDecoder.fallback(formatterDecoder, () => defaultFormatter);
```

### 17. oneOf(), fail() and err() have more precise types

Most code needs no change, because the new types fit where the old ones did.

**`oneOf` always infers the union of all its alternatives.** In v4, an alternative that extends another one was missing from the type:

```typescript
const contactDecoder = JsonDecoder.oneOf([JsonDecoder.object({ name: JsonDecoder.string(), email: JsonDecoder.string() }), JsonDecoder.object({ name: JsonDecoder.string() })]);
// v4: Decoder<{ name: string }>
// v5: Decoder<{ name: string; email: string } | { name: string }>
```

**`fail()` and `err()` have the type `never`** when you do not pass a type argument. They no longer change the type of the other branch or the other alternatives:

```typescript
const evenDecoder = JsonDecoder.number().flatMap(n => (n % 2 === 0 ? JsonDecoder.constant(n) : JsonDecoder.fail('Expected an even number')));
// v4: Decoder<unknown>
// v5: Decoder<number>
```

`fail<User>('...')` and `err<User>([...])` still compile, but you can remove the type argument.

`fail()` also accepts a list of issues now. See [Compare two fields](advanced-usage.md#compare-two-fields).

### 18. null() and undefined() are removed

These two names were deprecated in v4. Only the names change:

| v4                        | v5                             |
| ------------------------- | ------------------------------ |
| `JsonDecoder.null()`      | `JsonDecoder.nullValue()`      |
| `JsonDecoder.undefined()` | `JsonDecoder.undefinedValue()` |

`ts.data.json/mini` does not change, because it has only the new names since 4.3.0.

### 19. Node.js 20.19 and TypeScript 5.7 are the minimum versions

v4 did not state minimum versions.

- **Node.js:** `package.json` now declares 20.19 or later. When you install the package with an earlier version, npm shows a warning, and some other package managers stop with an error.
- **TypeScript:** 4.4 already needed 5.7. In an ES module project with `moduleResolution: nodenext`, an earlier version does not find the decoders. It reports errors such as `Property 'object' does not exist`.

## CommonJS Support Ends in v6

v5 is the last major version that contains a CommonJS build. v6 will contain only ES modules. In v5, you do not need to change how you load the library.

v6 affects you if your code loads the library with `require()`. This includes TypeScript code that is compiled to CommonJS. You can still use `require()` with v6, but it will need these versions and settings:

- **Node.js:** 20.19 or later in the 20.x line, or 22.12 or later. Other versions cannot load an ES module with `require()`.
- **TypeScript:** 5.8 or later with `module: nodenext`. TypeScript 5.7, or a setting such as `module: node16`, reports the error TS1479.
- **Jest:** a configuration that supports ES modules. See [ECMAScript Modules](https://jestjs.io/docs/ecmascript-modules) in the Jest documentation.
