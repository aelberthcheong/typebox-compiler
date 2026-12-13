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
    override object(c: Context<TObject>) {
        return this.apply(c);
    }

    override tuple(c: Context<TTuple>) {
        return this.apply(c);
    }

    override record(c: Context<TRecord>) {
        return this.apply(c);
    }

    override union(c: Context<TUnion>) {
        return this.apply(c);
    }

    override intersect(c: Context<TIntersect>) {
        return this.apply(c);
    }

    override array(c: Context<TArray>) {
        return this.apply(c);
    }

    override codec(c: Context<TCodec>) {
        return this.apply(c);
    }

    override string(c: Context<TString>) {
        return this.apply(c);
    }

    override number(c: Context<TNumber>) {
        return this.apply(c);
    }

    override integer(c: Context<TInteger>) {
        return this.apply(c);
    }

    override boolean(c: Context<TBoolean>) {
        return this.apply(c);
    }

    override literal(c: Context<TLiteral>) {
        return this.apply(c);
    }

    override enum(c: Context<TEnum>) {
        return this.apply(c);
    }

    override null(c: Context<TNull>) {
        return this.apply(c);
    }

    override undefined(c: Context<TUndefined>) {
        return this.apply(c);
    }

    override unknown(c: Context) {
        return this.apply(c);
    }

    /**
     * Emits a nullish-coalescing fallback for the schema default value.
     *
     * Skips optional schemas because `undefined` is valid for them.
     * Calls function defaults and clones object defaults at runtime.
     */
    private apply(c: Context) {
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
