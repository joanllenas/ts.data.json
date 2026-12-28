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
