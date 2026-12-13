import {
    type TArray,
    type TBoolean,
    type TCodec,
    type TEnum,
    type TInteger,
    type TIntersect,
    type TLiteral,
    type TNull,
    type TNumber,
    type TObject,
    type TRecord,
    type TString,
    type TTuple,
    type TUndefined,
    type TUnion,
    Type,
} from "typebox";
import Value from "typebox/value";
import type { Context } from "../types.js";
import { Emitter } from "./emitter.js";

/**
 * Emits nullish-coalescing expressions that apply schema default values.
 *
 * Supports static defaults and factory functions.
 * Calls factories and clones object defaults at runtime to prevent shared references.
 */
export class DefaultEmitter extends Emitter {
    override object(c: Context<TObject>): string | undefined {
        return this.apply(c);
    }

    override tuple(c: Context<TTuple>): string | undefined {
        return this.apply(c);
    }

    override record(c: Context<TRecord>): string | undefined {
        return this.apply(c);
    }

    override union(c: Context<TUnion>): string | undefined {
        return this.apply(c);
    }

    override intersect(c: Context<TIntersect>): string | undefined {
        return this.apply(c);
    }

    override array(c: Context<TArray>): string | undefined {
        return this.apply(c);
    }

    override codec(c: Context<TCodec>): string | undefined {
        return this.apply(c);
    }

    override string(c: Context<TString>): string | undefined {
        return this.apply(c);
    }

    override number(c: Context<TNumber>): string | undefined {
        return this.apply(c);
    }

    override integer(c: Context<TInteger>): string | undefined {
        return this.apply(c);
    }

    override boolean(c: Context<TBoolean>): string | undefined {
        return this.apply(c);
    }

    override literal(c: Context<TLiteral>): string | undefined {
        return this.apply(c);
    }

    override enum(c: Context<TEnum>): string | undefined {
        return this.apply(c);
    }

    override null(c: Context<TNull>): string | undefined {
        return this.apply(c);
    }

    override undefined(c: Context<TUndefined>): string | undefined {
        return this.apply(c);
    }

    override unknown(c: Context): string | undefined {
        return this.apply(c);
    }

    /**
     * Emits a nullish-coalescing fallback for the schema default value.
     *
     * Skips optional schemas because `undefined` is valid for them.
     * Calls function defaults and clones object defaults at runtime.
     */
    private apply(c: Context): string | undefined {
        if (
            typeof c.schema === "object"
            && c.schema !== null
            && "default" in c.schema
            && !Type.IsOptional(c.schema)
        ) {
            const value = c.schema.default;
            const $name = this.register(value);
            const fallback =
                typeof value === "function"
                    ? `${$name}()`
                    : typeof value === "object" && value !== null
                      ? `${this.register(Value.Clone)}(${$name})`
                      : $name;
            return `((v) => v ?? ${fallback})`;
        }
        return undefined;
    }
}
