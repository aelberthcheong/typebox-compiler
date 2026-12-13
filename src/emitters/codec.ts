import { type TCodec, Type } from "typebox";
import type { Context } from "../types.js";
import { Emitter } from "./emitter.js";

/**
 * Emits code that runs the decode function of codec schemas.
 */
export class DecodeEmitter extends Emitter {
    override codec(c: Context<TCodec>): string {
        const $decode = this.register(c.schema["~codec"].decode);
        if (Type.IsOptional(c.schema)) {
            return `(v => v !== undefined ? ${$decode}(v) : v)`;
        }
        return `(v => ${$decode}(v))`;
    }
}

/**
 * Emits code that runs the encode function of codec schemas.
 */
export class EncodeEmitter extends Emitter {
    override codec(c: Context<TCodec>): string {
        const $encode = this.register(c.schema["~codec"].encode);
        if (Type.IsOptional(c.schema)) {
            return `(v => v !== undefined ? ${$encode}(v) : v)`;
        }
        return `(v => ${$encode}(v))`;
    }
}
