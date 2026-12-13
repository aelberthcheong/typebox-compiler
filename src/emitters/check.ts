import {
    type TArray,
    type TArrayOptions,
    type TBoolean,
    type TEnum,
    type TInteger,
    type TLiteral,
    type TNull,
    type TNumber,
    type TNumberOptions,
    type TObject,
    type TObjectOptions,
    type TRecord,
    type TSchema,
    type TString,
    type TStringOptions,
    type TTuple,
    type TUndefined,
    type TUnion,
    Type,
} from "typebox";
import Format from "typebox/format";
import { isDiscriminatedUnion } from "../discriminated-union.js";
import { isMultiple, isUnique, report } from "../runtime.js";
import type { Context } from "../types.js";
import { Emitter } from "./emitter.js";

/**
 * Builder that collects validation rules before code generation.
 */
export class Checks {
    /**
     * Collected validation rules as condition and message tuples.
     */
    private readonly errors: [condition: string, message: string, actual?: string][] = [];

    /**
     * Adds a validation rule when `predicate` is true.
     *
     * @param predicate Includes this check when true.
     * @param condition JavaScript expression that must evaluate to `true`.
     * @param message Error message for a failed condition.
     * @param actual JavaScript expression that the generated code appends to the message.
     */
    when(predicate: boolean, condition: string, message: string, actual?: string): this {
        if (predicate) this.errors.push([condition, message, actual]);
        return this;
    }

    /**
     * Yields collected rules in insertion order.
     */
    *[Symbol.iterator](): IterableIterator<[condition: string, message: string, actual?: string]> {
        yield* this.errors;
    }
}

/**
 * Emits runtime validation guards that record constraint failures into the issue list.
 */
export class CheckEmitter extends Emitter {
    /**
     * Builder class for validation rules.
     */
    static Checks = Checks;

    override array(c: Context<TArray & TArrayOptions>): string {
        const checks = new CheckEmitter.Checks()
            .when(true, "Array.isArray(v)", "expected an array, got ", "typeof v")
            .when(
                "minItems" in c.schema,
                `v.length >= ${c.schema.minItems}`,
                `must have at least ${c.schema.minItems} items`,
            )
            .when(
                "maxItems" in c.schema,
                `v.length <= ${c.schema.maxItems}`,
                `must have at most ${c.schema.maxItems} items`,
            )
            .when(
                c.schema.uniqueItems === true,
                `${this.register(isUnique)}(v)`,
                "must have unique items",
            );

        return this.guard(c, checks);
    }

    override object(c: Context<TObject & TObjectOptions>): string {
        const checks = new CheckEmitter.Checks()
            .when(
                true,
                'typeof v === "object" && v !== null && !Array.isArray(v)',
                "must be an object, non-nullish and not an array",
            )
            .when(
                "minProperties" in c.schema,
                `Object.keys(v).length >= ${c.schema.minProperties}`,
                `must have at least ${c.schema.minProperties} properties`,
            )
            .when(
                "maxProperties" in c.schema,
                `Object.keys(v).length <= ${c.schema.maxProperties}`,
                `must have at most ${c.schema.maxProperties} properties`,
            );

        return this.guard(c, checks);
    }

    override tuple(c: Context<TTuple>): string {
        const { length } = c.schema.items as TSchema[];
        const checks = new CheckEmitter.Checks()
            .when(true, "Array.isArray(v)", "expected an array, got ", "typeof v")
            .when(true, `v.length === ${length}`, `must have exactly ${length} items`);

        return this.guard(c, checks);
    }

    override record(c: Context<TRecord>): string {
        return this.object(c as unknown as Context<TObject & TObjectOptions>);
    }

    /**
     * Rejects unsupported schemas so invalid input does not pass without a check.
     */
    override unknown(c: Context): undefined {
        if (Type.IsAny(c.schema) || Type.IsUnknown(c.schema)) return undefined;

        const location = c.path.join(".") || "root";

        if (typeof c.schema !== "object" || c.schema === null || Array.isArray(c.schema)) {
            throw new TypeError(
                `Unsupported schema ${c.schema} at '${location}': Pass a TypeBox schema.`,
            );
        }

        if ("type" in c.schema && typeof c.schema.type === "string") {
            throw new TypeError(
                `Unsupported type ${c.schema.type} at '${location}': Use a different type, currently unsupported`,
            );
        }

        if ("~kind" in c.schema && typeof c.schema["~kind"] === "string") {
            throw new TypeError(
                `Unsupported type ${c.schema["~kind"]} at '${location}': Use a different type, currently unsupported`,
            );
        }

        throw new TypeError(`Unsupported schema at '${location}': Pass a TypeBox schema.`);
    }

    override string(c: Context<TString & TStringOptions>): string {
        const format = "format" in c.schema ? String(c.schema.format) : undefined;

        // Throw early on an unknown format to catch spelling errors.
        if (format !== undefined && !Format.Has(format)) {
            throw new TypeError(`Unknown format "${format}" at '${c.path.join(".") || "root"}'`);
        }

        const checks = new CheckEmitter.Checks()
            .when(true, 'typeof v === "string"', "expected a string, got ", "typeof v")
            .when(
                "minLength" in c.schema,
                `v.length >= ${c.schema.minLength}`,
                `must be at least ${c.schema.minLength} characters`,
            )
            .when(
                "maxLength" in c.schema,
                `v.length <= ${c.schema.maxLength}`,
                `must be at most ${c.schema.maxLength} characters`,
            )
            .when(
                "pattern" in c.schema,
                `${this.register(new RegExp(String(c.schema.pattern)))}.test(v)`,
                "does not match the required pattern",
            )
            .when(
                format !== undefined,
                `${this.register(Format.Get(format ?? ""))}(v)`,
                `does not match format "${format}"`,
            );

        return this.guard(c, checks);
    }

    override boolean(c: Context<TBoolean>): string {
        const checks = new CheckEmitter.Checks().when(
            true,
            'typeof v === "boolean"',
            "expected a boolean, got ",
            "typeof v",
        );

        return this.guard(c, checks);
    }

    override literal(c: Context<TLiteral>): string {
        const checks = new CheckEmitter.Checks().when(
            true,
            `v === ${JSON.stringify(c.schema.const)}`,
            `expected ${JSON.stringify(c.schema.const)}`,
        );

        return this.guard(c, checks);
    }

    override enum(c: Context<TEnum>): string {
        const checks = new CheckEmitter.Checks().when(
            true,
            `${this.register(c.schema.enum)}.includes(v)`,
            `expected one of [${c.schema.enum
                .map((s: string | number) => {
                    if (typeof s === "string") return `'${s}'`;
                    return s;
                })
                .join(", ")}]`,
        );

        return this.guard(c, checks);
    }

    override null(c: Context<TNull>): string {
        const checks = new CheckEmitter.Checks().when(
            true,
            "v === null",
            "expected null, got ",
            "typeof v",
        );

        return this.guard(c, checks);
    }

    override undefined(c: Context<TUndefined>): string {
        const checks = new CheckEmitter.Checks().when(
            true,
            "v === undefined",
            "expected undefined, got ",
            "typeof v",
        );

        return this.guard(c, checks);
    }

    override union(c: Context<TUnion>): string | undefined {
        if (isDiscriminatedUnion(c.schema)) {
            const { key, variants } = c.schema["~discriminator"];
            const access = `v[${JSON.stringify(key)}]`;
            const allowed = Object.keys(variants);
            const checks = new CheckEmitter.Checks()
                .when(
                    true,
                    'typeof v === "object" && v !== null && !Array.isArray(v)',
                    "must be an object, non-nullish and not an array",
                )
                .when(
                    true,
                    `${this.register(allowed)}.includes(${access})`,
                    `expected ${key} to be one of ${JSON.stringify(allowed)}, got `,
                    access,
                );
            return this.guard(c, checks);
        }

        return undefined;
    }

    override integer(c: Context<TInteger & TNumberOptions>): string {
        return this.numeric(c, "Number.isInteger", "an integer");
    }

    override number(c: Context<TNumber & TNumberOptions>): string {
        return this.numeric(c, "Number.isFinite", "a number");
    }

    /**
     * Emits shared validation rules for number and integer schemas.
     *
     * @param c Schema context for the numeric node.
     * @param isNumeric JavaScript predicate for the type check.
     * @param label Type name for error messages.
     */
    private numeric(
        c: Context<(TNumber | TInteger) & TNumberOptions>,
        isNumeric: string,
        label: string,
    ): string {
        const checks = new CheckEmitter.Checks()
            .when(true, `${isNumeric}(v)`, `expected ${label}, got `, "typeof v")
            .when(
                "minimum" in c.schema,
                `v >= ${c.schema.minimum}`,
                `must be at least ${c.schema.minimum}`,
            )
            .when(
                "maximum" in c.schema,
                `v <= ${c.schema.maximum}`,
                `must be at most ${c.schema.maximum}`,
            )
            .when(
                "exclusiveMinimum" in c.schema,
                `v > ${c.schema.exclusiveMinimum}`,
                `must be greater than ${c.schema.exclusiveMinimum}`,
            )
            .when(
                "exclusiveMaximum" in c.schema,
                `v < ${c.schema.exclusiveMaximum}`,
                `must be less than ${c.schema.exclusiveMaximum}`,
            )
            .when(
                "multipleOf" in c.schema,
                `${this.register(isMultiple)}(v, ${c.schema.multipleOf})`,
                `must be a multiple of ${c.schema.multipleOf}`,
            );

        return this.guard(c, checks);
    }

    /**
     * Compiles rules into one step that records the first failure on the value.
     *
     * Optional schemas let `undefined` pass without checks.
     */
    private guard(c: Context, checks: Checks): string {
        const $report = this.register(report);

        const guards = [...checks].map(([condition, message, actual]) => {
            // Serialize the message as a string literal so schema text cannot run as code.
            const msg = actual ? `${JSON.stringify(message)} + ${actual}` : JSON.stringify(message);
            return `(${condition} || ${$report}(p, e, ${msg}))`;
        });

        const body = `(${guards.join(" && ")}, v)`;

        if (Type.IsOptional(c.schema)) {
            return `((v, p, e) => v === undefined ? v : ${body})`;
        }

        return `((v, p, e) => ${body})`;
    }
}
