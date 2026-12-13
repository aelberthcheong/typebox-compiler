import type { TBoolean, TInteger, TNumber } from "typebox";
import { coerceNumber } from "../runtime.js";
import type { Context } from "../types.js";
import { Emitter } from "./emitter.js";

/**
 * Emits coercion expressions that convert string values to numbers and booleans.
 */
export class CoerceEmitter extends Emitter {
    override number(_: Context<TNumber>): string {
        const $coerce = this.register(coerceNumber);
        return `(v => typeof v === "string" ? ${$coerce}(v) : v)`;
    }

    override integer(_: Context<TInteger>): string {
        const $coerce = this.register(coerceNumber);
        return `(v => typeof v === "string" ? ${$coerce}(v) : v)`;
    }

    override boolean(_: Context<TBoolean>): string {
        return '(v => v === "true" ? true : v === "false" ? false : v)';
    }
}
