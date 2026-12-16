import {
    type TArray,
    type TIntersect,
    type TObject,
    type TObjectOptions,
    type TRecord,
    type TSchema,
    type TTuple,
    type TUnion,
    Type,
} from "typebox";
import { isDiscriminatedUnion } from "../discriminated-union.js";
import {
    checkEntries,
    entries,
    firstMatch,
    identity,
    merge,
    rejectExtra,
    rejectProperty,
} from "../runtime.js";
import type { Context } from "../types.js";
import { Emitter } from "./emitter.js";

/**
 * Emits recursive traversal code for composite schema types.
 *
 * The compiler adds this emitter last so structural descent runs after other emitters.
 *
 * @internal
 */
export class StructuralEmitter extends Emitter {
    /**
     * Enables standard union matching when a validator emitter exists in the pipeline.
     */
    validates = false;

    /**
     * Skips container reconstruction and stops on the first issue when true.
     */
    readOnly = false;

    override tuple(c: Context<TTuple>) {
        const items = c.schema.items as TSchema[];

        if (this.readOnly) {
            const statements: string[] = [];
            for (let i = 0; i < items.length; i++) {
                const child = this.traverse(items[i], [...c.path, String(i)]);
                if (child) {
                    statements.push(
                        `p.push(${i}); ${child}(v[${i}], p, e); p.pop(); if (e.length > 0) return v;`,
                    );
                }
            }
            if (statements.length === 0) return undefined;
            return this.block(
                c,
                `if (!Array.isArray(v)) return v; ${statements.join(" ")} return v;`,
            );
        }

        const statements: string[] = [`const o = new Array(${items.length});`];
        for (let i = 0; i < items.length; i++) {
            const child = this.traverse(items[i], [...c.path, String(i)]);
            if (child) {
                statements.push(`p.push(${i}); o[${i}] = ${child}(v[${i}], p, e); p.pop();`);
            } else {
                statements.push(`o[${i}] = v[${i}];`);
            }
        }

        return this.block(c, `if (!Array.isArray(v)) return v; ${statements.join(" ")} return o;`);
    }

    override object(c: Context<TObject & TObjectOptions>) {
        const propEntries = Object.entries(c.schema.properties);
        const known = Object.keys(c.schema.properties);

        if (this.readOnly) {
            const statements: string[] = [];
            for (const [key, prop] of propEntries) {
                const child = this.traverse(prop, [...c.path, key]);
                if (!child) continue;
                const propKey = JSON.stringify(key);
                const call = `p.push(${propKey}); ${child}(v[${propKey}], p, e); p.pop(); if (e.length > 0) return v;`;
                statements.push(
                    Type.IsOptional(prop) ? `if (Object.hasOwn(v, ${propKey})) { ${call} }` : call,
                );
            }

            const restCheck =
                this.validates && c.schema.additionalProperties === false
                    ? `${this.register(rejectExtra)}(v, p, e, ${this.register(new Set(known))}, true);`
                    : this.restCheck(known, [], this.extraStep(c));
            if (restCheck) statements.push(restCheck);
            if (statements.length === 0) return undefined;

            return this.block(
                c,
                `if (typeof v !== "object" || v === null) return v; ${statements.join(" ")} return v;`,
            );
        }

        const preStatements: string[] = [];
        const literalFields: string[] = [];
        const optionalStatements: string[] = [];
        let varIndex = 0;

        const reject =
            this.validates && c.schema.additionalProperties === false
                ? `${this.register(rejectExtra)}(v, p, e, ${this.register(new Set(known))}, false);`
                : undefined;
        const rest = reject ? undefined : this.rest(c, known, []);
        if (rest) literalFields.push(rest);

        for (const [key, prop] of propEntries) {
            const child = this.traverse(prop, [...c.path, key]);
            const propKey = JSON.stringify(key);
            const literalKey = key === "__proto__" ? `[${propKey}]` : propKey;

            if (Type.IsOptional(prop)) {
                if (child) {
                    const tmp = `_${varIndex++}`;
                    const assign =
                        key === "__proto__"
                            ? `Object.defineProperty(o, ${propKey}, { value: ${tmp}, enumerable: true, writable: true, configurable: true });`
                            : `o[${propKey}] = ${tmp};`;
                    optionalStatements.push(
                        `if (Object.hasOwn(v, ${propKey})) { p.push(${propKey}); const ${tmp} = ${child}(v[${propKey}], p, e); p.pop(); ${assign} }`,
                    );
                } else {
                    const assign =
                        key === "__proto__"
                            ? `Object.defineProperty(o, ${propKey}, { value: v[${propKey}], enumerable: true, writable: true, configurable: true });`
                            : `o[${propKey}] = v[${propKey}];`;
                    optionalStatements.push(`if (Object.hasOwn(v, ${propKey})) { ${assign} }`);
                }
            } else if (child) {
                const tmp = `_${varIndex++}`;
                preStatements.push(
                    `p.push(${propKey}); const ${tmp} = ${child}(v[${propKey}], p, e); p.pop();`,
                );
                literalFields.push(`${literalKey}: ${tmp}`);
            } else {
                literalFields.push(`${literalKey}: v[${propKey}]`);
            }
        }

        const literal = `{ ${literalFields.join(", ")} }`;
        const buildParts =
            optionalStatements.length > 0
                ? [
                      `const o = ${literal};`,
                      ...optionalStatements,
                      ...(reject ? [reject] : []),
                      "return o;",
                  ]
                : [...(reject ? [reject] : []), `return ${literal};`];

        return this.block(
            c,
            `if (typeof v !== "object" || v === null) return v; ${preStatements.join(" ")} ${buildParts.join(" ")}`,
        );
    }

    override record(c: Context<TRecord>) {
        const extra = this.extraStep(c);
        const id = extra ? this.register(identity) : undefined;
        const patterns = Object.entries(c.schema.patternProperties).flatMap(([pattern, item]) => {
            const child = this.traverse(item as TSchema, c.path) ?? id;
            return child ? [`[${this.register(new RegExp(pattern))}, ${child}]`] : [];
        });

        if (this.readOnly) {
            const restCheck = this.restCheck([], patterns, extra);
            if (!restCheck) return undefined;
            return this.block(
                c,
                `if (typeof v !== "object" || v === null) return v; ${restCheck} return v;`,
            );
        }

        if (patterns.length === 0 && !extra) {
            return this.block(
                c,
                `if (typeof v !== "object" || v === null) return v; return { ...v };`,
            );
        }

        const args = `v, p, e, ${this.register([])}, [${patterns.join(", ")}], ${extra ?? "undefined"}`;
        return this.block(
            c,
            `if (typeof v !== "object" || v === null) return v; return ${this.register(entries)}(${args});`,
        );
    }

    override array(c: Context<TArray>) {
        const child = this.traverse(c.schema.items, c.path);
        if (!child) return undefined;

        if (this.readOnly) {
            return this.block(
                c,
                `if (!Array.isArray(v)) return v; for (let i = 0; i < v.length; i++) { p.push(i); ${child}(v[i], p, e); p.pop(); if (e.length > 0) return v; } return v;`,
            );
        }

        return this.block(
            c,
            `if (!Array.isArray(v)) return v; const o = new Array(v.length); for (let i = 0; i < v.length; i++) { p.push(i); o[i] = ${child}(v[i], p, e); p.pop(); } return o;`,
        );
    }

    override union(c: Context<TUnion>) {
        if (isDiscriminatedUnion(c.schema)) {
            const { key, variants } = c.schema["~discriminator"];
            // `v` can be `undefined` here because `Default` runs without checks.
            const access = `v?.[${JSON.stringify(key)}]`;

            const cases = Object.entries(variants)
                .map(([v, resolve]) => {
                    const child = this.traverse(resolve(), c.path);
                    const body = child ? `${child}(v, p, e)` : "v";
                    return `case ${JSON.stringify(v)}: return ${body};`;
                })
                .join(" ");

            return this.block(c, `switch (${access}) { ${cases} default: return v; }`);
        }

        if (!this.validates) return undefined;

        const id = this.register(identity);
        const variants = c.schema.anyOf.map((variant) => this.traverse(variant, c.path) ?? id);

        return this.step(c, `${this.register(firstMatch)}(v, p, e, [${variants.join(", ")}])`);
    }

    override intersect(c: Context<TIntersect>) {
        const members = c.schema.allOf
            .map((member) => this.traverse(member, c.path))
            .filter((result): result is string => result !== undefined);

        if (members.length === 0) return undefined;

        if (this.readOnly) {
            const calls = members
                .map((m) => `${m}(v, p, e); if (e.length > 0) return v;`)
                .join(" ");
            return this.block(c, `${calls} return v;`);
        }

        const outputs = members.map((m) => `${m}(v, p, e)`).join(", ");
        return this.step(c, `${this.register(merge)}([${outputs}])`);
    }

    /**
     * Resolves the compiled step for the `additionalProperties` schema option.
     */
    private extraStep(c: Context) {
        const { additionalProperties } = c.schema as TObjectOptions;
        if (additionalProperties === false) {
            return this.validates ? this.register(rejectProperty) : undefined;
        }
        return typeof additionalProperties === "object" && additionalProperties !== null
            ? this.traverse(additionalProperties as TSchema, c.path)
            : undefined;
    }

    /**
     * Emits the spread expression for undeclared object keys.
     */
    private rest(c: Context, known: string[], patterns: string[]) {
        const { additionalProperties } = c.schema as TObjectOptions;
        const extra = this.extraStep(c);

        if (patterns.length === 0 && !extra) {
            return additionalProperties ? "...v" : undefined;
        }

        const args = `v, p, e, ${this.register(known)}, [${patterns.join(", ")}], ${extra ?? "undefined"}`;
        return `...${this.register(entries)}(${args})`;
    }

    /**
     * Emits in-place validation for undeclared object keys in read-only mode.
     */
    private restCheck(known: string[], patterns: string[], extra?: string) {
        if (patterns.length === 0 && !extra) return undefined;

        const args = `v, p, e, ${this.register(known)}, [${patterns.join(", ")}], ${extra ?? "undefined"}`;
        return `${this.register(checkEntries)}(${args});`;
    }

    /**
     * Wraps an expression in a step function. An optional schema lets `undefined` pass.
     */
    private step(c: Context, expression: string) {
        return Type.IsOptional(c.schema)
            ? `((v, p, e) => v === undefined ? v : ${expression})`
            : `((v, p, e) => ${expression})`;
    }

    /**
     * Wraps a statement block in a step function. An optional schema lets `undefined` pass.
     */
    private block(c: Context, body: string) {
        return Type.IsOptional(c.schema)
            ? `((v, p, e) => { if (v === undefined) return v; ${body} })`
            : `((v, p, e) => { ${body} })`;
    }
}
