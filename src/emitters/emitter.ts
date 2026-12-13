import type {
    TArray,
    TBoolean,
    TCodec,
    TEnum,
    TInteger,
    TIntersect,
    TLiteral,
    TNull,
    TNumber,
    TObject,
    TRecord,
    TSchema,
    TString,
    TTuple,
    TUndefined,
    TUnion,
} from "typebox";
import type { Context } from "../types.js";

/**
 * Constructor type for subclasses of {@link Emitter}.
 */
export type EmitterConstructor = new (
    register: (value: unknown) => string,
    traverse: (schema: TSchema, path: string[]) => string | undefined,
) => Emitter;

/**
 * Base class for schema-to-code emitters in the {@link Compile} pipeline.
 *
 * Subclasses override type-specific methods to emit JavaScript expression strings.
 * Return `undefined` when a schema node needs no code.
 * Each emitted step function uses the `(v, p, e)` signature for value, path, and issues.
 */
export abstract class Emitter {
    protected readonly register: (value: unknown) => string;
    protected readonly traverse: (schema: TSchema, path: string[]) => string | undefined;

    constructor(
        register: (value: unknown) => string,
        traverse: (schema: TSchema, path: string[]) => string | undefined,
    ) {
        this.register = register;
        this.traverse = traverse;
    }

    /**
     * Emits code for a tuple schema.
     */
    tuple(_: Context<TTuple>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for an object schema.
     */
    object(_: Context<TObject>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for a record schema.
     */
    record(_: Context<TRecord>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for an array schema.
     */
    array(_: Context<TArray>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for a union schema.
     */
    union(_: Context<TUnion>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for an intersect schema.
     */
    intersect(_: Context<TIntersect>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for a codec schema.
     */
    codec(_: Context<TCodec>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for a string schema.
     */
    string(_: Context<TString>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for a number schema.
     */
    number(_: Context<TNumber>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for an integer schema.
     */
    integer(_: Context<TInteger>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for a boolean schema.
     */
    boolean(_: Context<TBoolean>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for a literal schema.
     */
    literal(_: Context<TLiteral>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for an enum schema.
     */
    enum(_: Context<TEnum>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for a null schema.
     */
    null(_: Context<TNull>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for an undefined schema.
     */
    undefined(_: Context<TUndefined>): string | undefined {
        return undefined;
    }

    /**
     * Emits code for schema types that other methods do not handle.
     */
    unknown(_: Context): string | undefined {
        return undefined;
    }
}
