/**
 * Compile-time assertions for the inference of both entry points.
 *
 * `tsconfig.json` excludes `*.spec.ts`, so a type assertion written in a spec file is never checked.
 * This file is not a spec, so `tsc --noEmit` checks it.
 * Nothing imports it, so it is not part of either bundle.
 *
 * A wrong inference makes this file fail to compile.
 *
 * @module
 * @internal
 */

import * as J from './index';
import * as M from './mini';

/** True only when `A` and `B` are the same type, in both directions. */
type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

// --- object -----------------------------------------------------------------

export const miniObject = M.object({ id: M.number(), name: M.string() });
export const miniObjectInfers: Exact<
  M.FromDecoder<typeof miniObject>,
  { id: number; name: string }
> = true;

export const classObject = J.object({ id: J.number(), name: J.string() });
export const classObjectInfers: Exact<
  J.FromDecoder<typeof classObject>,
  { id: number; name: string }
> = true;

// --- object: an optional() field is an optional property ----------------------

// `| undefined` is necessary with `exactOptionalPropertyTypes`, because an input key with the value `undefined` stays in the result.
type Profile = {
  id: number;
  age?: number | undefined;
  nickName?: string | undefined;
};

export const classOptionalField = J.object({
  id: J.number(),
  age: J.optional(J.number()),
  nickName: { fromKey: 'nick', decoder: J.optional(J.string()) }
});
export const classOptionalFieldInfers: Exact<
  J.FromDecoder<typeof classOptionalField>,
  Profile
> = true;

export const miniOptionalField = M.object({
  id: M.number(),
  age: M.optional(M.number()),
  nickName: { fromKey: 'nick', decoder: M.optional(M.string()) }
});
export const miniOptionalFieldInfers: Exact<
  M.FromDecoder<typeof miniOptionalField>,
  Profile
> = true;

export const classStrictOptionalField = J.objectStrict({
  id: J.number(),
  age: J.optional(J.number()),
  nickName: J.optional(J.string())
});
export const classStrictOptionalFieldInfers: Exact<
  J.FromDecoder<typeof classStrictOptionalField>,
  Profile
> = true;

export const miniStrictOptionalField = M.objectStrict({
  id: M.number(),
  age: M.optional(M.number()),
  nickName: M.optional(M.string())
});
export const miniStrictOptionalFieldInfers: Exact<
  M.FromDecoder<typeof miniStrictOptionalField>,
  Profile
> = true;

// `Exact` alone cannot detect this: `any` is equal to every type.
// @ts-expect-error the property can be absent
export const optionalFieldIsNotAny: { age: number | undefined } =
  classOptionalField.parse({});

// Only `optional()` makes a property optional.
export const requiredFields = J.object({
  either: J.oneOf([J.string(), J.undefinedValue()]),
  mapped: J.optional(J.string()).map(text => text?.length),
  nothing: J.nullable(J.string()),
  unchecked: J.unknown()
});
export const requiredFieldsInfer: Exact<
  J.FromDecoder<typeof requiredFields>,
  {
    either: string | undefined;
    mapped: number | undefined;
    nothing: string | null;
    unchecked: unknown;
  }
> = true;

// An explicit type argument states the output, so it stays exactly the same type.
type WithRequiredKey = { age: number | undefined };
export const explicitOutputs: [
  J.Decoder<WithRequiredKey>,
  J.Decoder<WithRequiredKey>,
  M.Decoder<WithRequiredKey>,
  M.Decoder<WithRequiredKey>
] = [
  J.object<WithRequiredKey>({ age: J.optional(J.number()) }),
  J.objectStrict<WithRequiredKey>({ age: J.optional(J.number()) }),
  M.object<WithRequiredKey>({ age: M.optional(M.number()) }),
  M.objectStrict<WithRequiredKey>({ age: M.optional(M.number()) })
];

// The README says this about `object<User>(...)`.
interface WithOptionalKey {
  name: string;
  age?: number;
}
// @ts-expect-error the optional field has no decoder
export const classMissingField = J.object<WithOptionalKey>({
  name: J.string()
});
// @ts-expect-error the optional field has no decoder
export const miniMissingField = M.object<WithOptionalKey>({
  name: M.string()
});

// @ts-expect-error without the type argument, the key can be absent
export const classRequiredKey: J.Decoder<WithRequiredKey> = J.object({
  age: J.optional(J.number())
});
// @ts-expect-error without the type argument, the key can be absent
export const miniRequiredKey: M.Decoder<WithRequiredKey> = M.object({
  age: M.optional(M.number())
});

// The type of the variable still reaches the callbacks and the constants.
type Theme = {
  mode: 'dark' | 'light';
  tags: string[];
  accent?: 'red' | undefined;
};
export const classAnnotated: J.Decoder<Theme> = J.object({
  mode: J.string().map(text => (text === 'dark' ? 'dark' : 'light')),
  tags: J.constant([]),
  accent: J.optional(J.string().map(() => 'red'))
});
export const miniAnnotated: M.Decoder<Theme> = M.object({
  mode: M.map(M.string(), text => (text === 'dark' ? 'dark' : 'light')),
  tags: M.constant([]),
  accent: M.optional(M.map(M.string(), () => 'red'))
});

// In a generic function, TypeScript must still resolve the type of the object.
type Page<T> = { items: T[]; first: T; next?: T | undefined };
export const classGeneric = <T>(item: J.Decoder<T>): J.Decoder<Page<T>> =>
  J.object({ items: J.array(item), first: item, next: J.optional(item) });
export const miniGeneric = <T>(item: M.Decoder<T>): M.Decoder<Page<T>> =>
  M.object({ items: M.array(item), first: item, next: M.optional(item) });
export const genericFirst = <T>(item: J.Decoder<T>): J.Decoder<T> =>
  J.object({ first: item, next: J.optional(item) }).map(page => page.first);
export const genericFields = <T>(
  fields: J.DecoderObject<T>
): J.Decoder<T | null> => J.nullable(J.object<T>(fields));

// --- oneOf: infers the union of its alternatives -----------------------------

export const miniOneOf = M.oneOf([M.string(), M.number()]);
export const miniOneOfInfers: Exact<
  M.FromDecoder<typeof miniOneOf>,
  string | number
> = true;

export const classOneOf = J.oneOf([J.string(), J.number()]);
export const classOneOfInfers: Exact<
  J.FromDecoder<typeof classOneOf>,
  string | number
> = true;

// An alternative that extends another one stays in the union.
type Named = { name: string } | { name: string; age: number };
export const classOneOfObjects = J.oneOf([
  J.object({ name: J.string() }),
  J.object({ name: J.string(), age: J.number() })
]);
export const classOneOfObjectsAge = (
  value: J.FromDecoder<typeof classOneOfObjects>
): number => ('age' in value ? value.age : 0);
export const classOneOfObjectsInfers: Exact<
  J.FromDecoder<typeof classOneOfObjects>,
  Named
> = true;
export const miniOneOfObjects = M.oneOf([
  M.object({ name: M.string() }),
  M.object({ name: M.string(), age: M.number() })
]);
export const miniOneOfObjectsAge = (
  value: M.FromDecoder<typeof miniOneOfObjects>
): number => ('age' in value ? value.age : 0);

// The expected type still reaches the alternatives, so a constant keeps its literal type.
type Mode = 'dark' | 'light';
export const classOneOfAnnotated: J.Decoder<Mode> = J.oneOf([
  J.literal('dark'),
  J.constant('light')
]);
export const miniOneOfAnnotated: M.Decoder<Mode> = M.oneOf([
  M.literal('dark'),
  M.constant('light')
]);
export const classOneOfField: J.Decoder<{ mode: Mode; tags: string[] }> =
  J.object({
    mode: J.oneOf([J.literal('dark'), J.string().map(() => 'light')]),
    tags: J.oneOf([J.array(J.string()), J.constant([])])
  });

export const classOneOfGeneric = <T>(item: J.Decoder<T>): J.Decoder<T | null> =>
  J.oneOf([item, J.nullValue()]);
export const miniOneOfGeneric = <T>(item: M.Decoder<T>): M.Decoder<T | null> =>
  M.oneOf([item, M.nullValue()]);
export const oneOfList = (
  list: ReadonlyArray<J.Decoder<string>>
): J.Decoder<string> => J.oneOf(list);

// @ts-expect-error an alternative does not have the expected type
export const classOneOfWrong: J.Decoder<Mode> = J.oneOf([J.string()]);

// An explicit type argument still states the target type.
// @ts-expect-error the type argument does not contain every alternative
export const classOneOfIncomplete = J.oneOf<string>([J.string(), J.number()]);
export const classOneOfExplicit = J.oneOf<string | number>([
  J.string(),
  J.number()
]);
export const classOneOfExplicitHolds: Exact<
  J.FromDecoder<typeof classOneOfExplicit>,
  string | number
> = true;

// --- literals: infers the union of its values --------------------------------

export const classLiterals = J.literals(['dark', 1, null]);
export const classLiteralsInfers: Exact<
  J.FromDecoder<typeof classLiterals>,
  'dark' | 1 | null
> = true;
export const miniLiterals = M.literals(['dark', 'light']);
export const miniLiteralsInfers: Exact<
  M.FromDecoder<typeof miniLiterals>,
  Mode
> = true;

const MODES = ['dark', 'light'] as const;
export const classLiteralsOfConst = J.literals(MODES);
export const classLiteralsOfConstInfers: Exact<
  J.FromDecoder<typeof classLiteralsOfConst>,
  Mode
> = true;
export const miniLiteralsOfConst: M.Decoder<Mode> = M.literals(MODES);

export const classLiteralsExplicit = J.literals<Mode>(['dark', 'light']);
// @ts-expect-error a value is not a member of the union
export const classLiteralsWrong = J.literals<Mode>(['dark', 'blue']);
// @ts-expect-error an object is compared by reference, so it can never match
export const classLiteralsOfObjects = J.literals([{ a: 1 }]);

// --- enumeration: infers the enum type from its argument ---------------------

enum Color {
  Red = 'red',
  Blue = 'blue'
}
enum Suit {
  Hearts = 'hearts'
}
enum Priority {
  Low = 1,
  High = 2
}
enum Level {
  Low = 1
}
enum Mixed {
  One = 1,
  Two = 'two'
}

export const miniStringEnum = M.enumeration(Color);
export const miniStringEnumInfers: Exact<
  M.FromDecoder<typeof miniStringEnum>,
  Color
> = true;

export const classStringEnum = J.enumeration(Color);
export const classStringEnumInfers: Exact<
  J.FromDecoder<typeof classStringEnum>,
  Color
> = true;

// A numeric enum has an index signature for its member names. The names must not become part of the type.
export const miniNumericEnum = M.enumeration(Priority);
export const miniNumericEnumInfers: Exact<
  M.FromDecoder<typeof miniNumericEnum>,
  Priority
> = true;

export const classNumericEnum = J.enumeration(Priority);
export const classNumericEnumInfers: Exact<
  J.FromDecoder<typeof classNumericEnum>,
  Priority
> = true;

export const classMixedEnum = J.enumeration(Mixed);
export const classMixedEnumInfers: Exact<
  J.FromDecoder<typeof classMixedEnum>,
  Mixed
> = true;

export const miniConstObject = M.enumeration({ Red: 'red', One: 1 });
export const miniConstObjectInfers: Exact<
  M.FromDecoder<typeof miniConstObject>,
  'red' | 1
> = true;

export const classConstObject = J.enumeration({ Red: 'red', One: 1 });
export const classConstObjectInfers: Exact<
  J.FromDecoder<typeof classConstObject>,
  'red' | 1
> = true;

// An explicit type argument still states the target type.
export const explicitEnums: [
  J.Decoder<Color>,
  J.Decoder<Priority>,
  J.Decoder<Mixed>,
  M.Decoder<Color>,
  M.Decoder<Priority>,
  M.Decoder<Mixed>
] = [
  J.enumeration<Color>(Color),
  J.enumeration<Priority>(Priority),
  J.enumeration<Mixed>(Mixed),
  M.enumeration<Color>(Color),
  M.enumeration<Priority>(Priority),
  M.enumeration<Mixed>(Mixed)
];

// @ts-expect-error the type argument is another string enum
export const classWrongStringEnum = J.enumeration<Color>(Suit);
// @ts-expect-error the type argument is another string enum
export const miniWrongStringEnum = M.enumeration<Color>(Suit);
// @ts-expect-error the type argument is another numeric enum
export const classWrongNumericEnum = J.enumeration<Priority>(Level);
// @ts-expect-error the type argument is another numeric enum
export const miniWrongNumericEnum = M.enumeration<Priority>(Level);
// @ts-expect-error the type argument is a numeric enum, and the argument is a string enum
export const classWrongEnumKind = J.enumeration<Priority>(Color);
// @ts-expect-error the type argument is a numeric enum, and the argument is a string enum
export const miniWrongEnumKind = M.enumeration<Priority>(Color);
// @ts-expect-error the type argument does not contain every value
export const classIncompleteEnum = J.enumeration<Color.Red>(Color);
// @ts-expect-error a value must be a string or a number
export const classNoEnum = J.enumeration({ yes: true });
// @ts-expect-error a value must be a string or a number
export const miniNoEnum = M.enumeration({ yes: true });

// --- tuple ------------------------------------------------------------------

export const miniTuple = M.tuple([M.number(), M.string()]);
export const miniTupleInfers: Exact<
  M.FromDecoder<typeof miniTuple>,
  [number, string]
> = true;

export const classTuple = J.tuple([J.number(), J.string()]);
export const classTupleInfers: Exact<
  J.FromDecoder<typeof classTuple>,
  [number, string]
> = true;

// --- allOf ------------------------------------------------------------------

export const miniAllOf = M.allOf([
  M.object({ a: M.number() }),
  M.object({ b: M.string() })
]);
export const miniAllOfInfers: Exact<
  M.FromDecoder<typeof miniAllOf>,
  { a: number } & { b: string }
> = true;

export const classAllOf = J.allOf([
  J.object({ a: J.number() }),
  J.object({ b: J.string() })
]);
export const classAllOfInfers: Exact<
  J.FromDecoder<typeof classAllOf>,
  { a: number } & { b: string }
> = true;

// --- discriminatedUnion -----------------------------------------------------

export const miniDiscriminated = M.discriminatedUnion('kind', {
  circle: M.object({ kind: M.literal('circle'), r: M.number() }),
  square: M.object({ kind: M.literal('square'), s: M.string() })
});
export const miniDiscriminatedInfers: Exact<
  M.FromDecoder<typeof miniDiscriminated>,
  { kind: 'circle'; r: number } | { kind: 'square'; s: string }
> = true;

// --- fromKey ----------------------------------------------------------------

export const miniFromKey = M.object<{ firstName: string }>({
  firstName: { fromKey: 'first_name', decoder: M.string() }
});
export const miniFromKeyInfers: Exact<
  M.FromDecoder<typeof miniFromKey>,
  { firstName: string }
> = true;

// --- Result -----------------------------------------------------------------

// `ok` narrows a result in both branches.
export const readResult = (
  result: J.Result<number>
): number | ReadonlyArray<J.DecodingIssue> =>
  result.ok ? result.value : result.issues;

// The two entry points share one Result type.
export const sameResult: Exact<J.Result<number>, M.Result<number>> = true;

export const numberResult = J.number().decode(1);

export const mappedResult = J.mapOk(numberResult, value => String(value));
export const mapOkInfers: Exact<typeof mappedResult, J.Result<string>> = true;

// An Err has no type parameter, so it fits a result of any type.
export const convertError = (
  result: J.Result<number>
): J.Result<{ id: number }> =>
  result.ok ? J.ok({ id: result.value }) : result;

export const numberOrDefault = J.getOrElse(numberResult, 0);
export const getOrElseInfers: Exact<typeof numberOrDefault, number> = true;

export const numberOrNull = J.getOrElse(numberResult, null);
export const getOrElseAcceptsNull: Exact<typeof numberOrNull, number | null> =
  true;

// @ts-expect-error the default value must have the type of the result
export const wrongDefault = J.getOrElse(numberResult, 'none');

export const foldedResult = J.fold(
  numberResult,
  value => value > 0,
  () => false
);
export const foldInfers: Exact<typeof foldedResult, boolean> = true;

// --- input positions: unknown, not any ----------------------------------------

export const classCustomDecoder = new J.Decoder<number>(json =>
  typeof json === 'string' ? J.ok(json.length) : J.err([J.customIssue('')])
);
export const miniCustomDecoder: M.Decoder<number> = json =>
  typeof json === 'string' ? M.ok(json.length) : M.err([M.customIssue('')]);

// @ts-expect-error the input has no known type
export const classUncheckedInput = new J.Decoder(json => J.ok(json.length));
// @ts-expect-error the input has no known type
export const miniUncheckedInput: M.Decoder<number> = json => M.ok(json.length);

const lengthOf = (text: string): J.Result<number> => J.ok(text.length);
// @ts-expect-error a decoder receives any input, not only a string
export const classNarrowInput = new J.Decoder(lengthOf);
// @ts-expect-error a decoder receives any input, not only a string
export const miniNarrowInput: M.Decoder<number> = lengthOf;

export type EntryPointInput = [
  Parameters<J.Decoder<string>['decode']>[0],
  Parameters<J.Decoder<string>['parse']>[0],
  Parameters<J.Decoder<string>['decodePromise']>[0],
  Parameters<M.Decoder<string>>[0]
];
// `any` passes a comparison with `unknown`, so compare with a type that only `any` extends.
export const inputIsNotAny: EntryPointInput[number] extends string
  ? false
  : true = true;

// --- FromDecoder: only a decoder has an output type ---------------------------

// A schema of another library can have a `decode` method with a compatible result.
type ForeignSchema = { decode(json: unknown): J.Result<number> };
export const foreignSchemaIsNotDecoder: Exact<
  J.FromDecoder<ForeignSchema>,
  never
> = true;
export const narrowFunctionIsNotDecoder: Exact<
  M.FromDecoder<typeof lengthOf>,
  never
> = true;

// --- fail and err: without a type argument, the output is never ----------------

export const classTupleWithFail = J.tuple([J.number(), J.fail('')]);
export const classTupleWithFailInfers: Exact<
  J.FromDecoder<typeof classTupleWithFail>,
  [number, never]
> = true;
export const miniTupleWithFail = M.tuple([M.number(), M.fail('')]);
export const miniTupleWithFailInfers: Exact<
  M.FromDecoder<typeof miniTupleWithFail>,
  [number, never]
> = true;

// `never` removes the alternative from the union.
export const classUnionWithFail = J.discriminatedUnion('kind', {
  circle: J.object({ r: J.number() }),
  square: J.fail('')
});
export const classUnionWithFailInfers: Exact<
  J.FromDecoder<typeof classUnionWithFail>,
  { r: number }
> = true;

// The other branch gives the type.
export const classFlatMap = J.number().flatMap(age =>
  age >= 18 ? J.constant(age) : J.fail('')
);
export const classFlatMapInfers: Exact<
  J.FromDecoder<typeof classFlatMap>,
  number
> = true;
export const miniFlatMap = M.flatMap(M.number(), age =>
  age >= 18 ? M.constant(age) : M.fail('')
);
export const miniFlatMapInfers: Exact<
  M.FromDecoder<typeof miniFlatMap>,
  number
> = true;
export const customDecoder = new J.Decoder(json =>
  typeof json === 'number' ? J.ok(json) : J.err([J.customIssue('')])
);
export const customDecoderInfers: Exact<
  J.FromDecoder<typeof customDecoder>,
  number
> = true;

export const explicitFailures: [J.Decoder<string>, J.Result<string>] = [
  J.fail<string>(''),
  J.err<string>([])
];

// --- unknown: the output is unknown, not any -----------------------------------

// @ts-expect-error the value has no known type
export const classUnknownLength = J.unknown().map(value => value.length);
// @ts-expect-error the value has no known type
export const miniUnknownLength = M.map(M.unknown(), value => value.length);

// --- fallback: the decoder comes first ------------------------------------------

export const classFallback = J.fallback(J.number(), null);
export const classFallbackInfers: Exact<
  J.FromDecoder<typeof classFallback>,
  number | null
> = true;
export const classFallbackFunction = J.fallback(J.array(J.string()), issues => {
  const count: number = issues.length;
  return count > 1 ? ['many'] : [];
});
export const classFallbackFunctionInfers: Exact<
  J.FromDecoder<typeof classFallbackFunction>,
  string[]
> = true;
export const miniFallbackFunction = M.fallback(M.array(M.string()), issues =>
  issues.map(issue => issue.message)
);
export const miniFallbackFunctionInfers: Exact<
  M.FromDecoder<typeof miniFallbackFunction>,
  string[]
> = true;
export const classFallbackGeneric = <T>(
  item: J.Decoder<T>,
  value: T
): J.Decoder<T> => J.fallback(item, value);
// @ts-expect-error the function returns another type
export const classFallbackWrong = J.fallback<number>(J.number(), () => 'x');
// @ts-expect-error the v4 order of the arguments
export const classFallbackV4 = J.fallback(0, J.number());
// @ts-expect-error the v4 order of the arguments
export const miniFallbackV4 = M.fallback(0, M.number());
