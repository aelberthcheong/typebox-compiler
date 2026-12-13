import type { Static, StaticDecode, StaticEncode, TSchema } from "typebox";
import { Pipeline } from "./compile.js";
import { CheckEmitter } from "./emitters/check.js";
import { DecodeEmitter, EncodeEmitter } from "./emitters/codec.js";
import { CoerceEmitter } from "./emitters/coerce.js";
import { DefaultEmitter } from "./emitters/default.js";
import type { Result } from "./types.js";

/** @internal */
const SymbolPipeline = Symbol("Pipeline");

/**
 * Applies defaults, validates constraints, and decodes codecs in one pass.
 */
export function Decode<T extends TSchema>(schema: T, value: unknown): Result<StaticDecode<T>> {
    return Decode[SymbolPipeline](schema, value) as Result<StaticDecode<T>>;
}

Decode[SymbolPipeline] = Pipeline([DefaultEmitter, CheckEmitter, DecodeEmitter], Decode);

/**
 * Encodes codecs, applies defaults, and validates constraints in one pass.
 */
export function Encode<T extends TSchema>(schema: T, value: unknown): Result<StaticEncode<T>> {
    return Encode[SymbolPipeline](schema, value) as Result<StaticEncode<T>>;
}

Encode[SymbolPipeline] = Pipeline([EncodeEmitter, DefaultEmitter, CheckEmitter], Encode);

/**
 * Encodes, applies defaults, validates, and decodes in one round-trip pass.
 */
export function Assert<T extends TSchema>(schema: T, value: unknown): Result<StaticDecode<T>> {
    return Assert[SymbolPipeline](schema, value) as Result<StaticDecode<T>>;
}

Assert[SymbolPipeline] = Pipeline(
    [EncodeEmitter, DefaultEmitter, CheckEmitter, DecodeEmitter],
    Assert,
);

/**
 * Applies schema default values without validation or codec transforms.
 */
export function Default<T extends TSchema>(schema: T, value: unknown): Static<T> {
    const result = Default[SymbolPipeline](schema, value);
    return (result.success ? result.data : value) as Static<T>;
}

Default[SymbolPipeline] = Pipeline([DefaultEmitter], Default);

/**
 * Creates a default instance from a schema by passing `undefined` through defaults.
 */
export function Create<T extends TSchema>(schema: T): Result<Static<T>> {
    return Create[SymbolPipeline](schema, undefined) as Result<Static<T>>;
}

Create[SymbolPipeline] = Pipeline([DefaultEmitter], Create);

/**
 * Tests whether a value satisfies all schema constraints.
 */
export function Check<T extends TSchema>(schema: T, value: unknown): boolean {
    return Check[SymbolPipeline](schema, value).success;
}

Check[SymbolPipeline] = Pipeline([CheckEmitter], Check, { readOnly: true });

/**
 * Applies defaults, coerces string primitives, validates constraints, and decodes codecs.
 */
export function Parse<T extends TSchema>(schema: T, value: unknown): Result<StaticDecode<T>> {
    return Parse[SymbolPipeline](schema, value) as Result<StaticDecode<T>>;
}

Parse[SymbolPipeline] = Pipeline(
    [DefaultEmitter, CoerceEmitter, CheckEmitter, DecodeEmitter],
    Parse,
);
