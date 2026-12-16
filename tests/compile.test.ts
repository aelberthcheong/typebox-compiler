import { type TSchema, type TString, Type } from "typebox";
import { describe, expect, test, vi } from "vitest";
import {
    CheckEmitter,
    CoerceEmitter,
    Compile,
    type Context,
    DecodeEmitter,
    Emitter,
    Pipeline,
} from "../src/index.js";
import { Registry } from "../src/registry.js";

const prefix = (pre: string) =>
    Type.Codec(Type.String())
        .Decode((v) => pre + v)
        .Encode((v) => v.slice(pre.length));

describe("Registry", () => {
    test("assigns sequential names and deduplicates identical values", () => {
        const registry = new Registry();
        const fn = () => 1;
        const other = () => 1;

        expect(registry.register(fn)).toBe("$0");
        expect(registry.register(fn)).toBe("$0");
        expect(registry.register(other)).toBe("$1");
        expect(registry.get(fn)).toBe("$0");
        expect(registry.get(() => 1)).toBeUndefined();
        expect(registry.size).toBe(2);
    });

    test("supports set() returning the registry instance", () => {
        const registry = new Registry();
        const value = /abc/;

        expect(registry.set(value)).toBe(registry);
        expect(registry.get(value)).toBe("$0");
    });
});

describe("Compile", () => {
    test("exposes the raw compiled function", () => {
        const run = Compile(Type.String(), [CheckEmitter]);

        expect(typeof run.compiled).toBe("function");
        expect(run("hello")).toStrictEqual({ success: true, data: "hello" });
    });

    test("keeps distinct captured values for separate codecs", () => {
        const schema = Type.Object({ user: prefix("user: "), order: prefix("order: ") });
        const run = Compile(schema, [CheckEmitter, DecodeEmitter]);

        expect(run({ user: "1", order: "2" })).toStrictEqual({
            success: true,
            data: {
                user: "user: 1",
                order: "order: 2",
            },
        });
    });

    test("runs custom emitters in left-to-right order", () => {
        class TrimEmitter extends Emitter {
            override string(_: Context<TString>) {
                return '(v => typeof v === "string" ? v.trim() : v)';
            }
        }

        const schema = Type.Object({
            name: Type.String({ minLength: 2 }),
            count: Type.Integer({ minimum: 1 }),
        });
        const run = Compile(schema, [TrimEmitter, CoerceEmitter, CheckEmitter]);

        expect(run({ name: "  Ada  ", count: " 42 " })).toStrictEqual({
            success: true,
            data: { name: "Ada", count: 42 },
        });
        expect(run({ name: "   ", count: "42" }).success).toBe(false);
    });

    test("short-circuits later phases on a value after a validation failure", () => {
        const decodeSpy = vi.fn((value: string) => value.toUpperCase());
        const schema = Type.Codec(Type.String({ minLength: 3 }))
            .Decode(decodeSpy)
            .Encode((value) => value.toLowerCase());

        const run = Compile(schema, [CheckEmitter, DecodeEmitter]);
        const result = run("a");

        expect(result.success).toBe(false);
        expect(decodeSpy).not.toHaveBeenCalled();
    });

    test("passes values through unchanged when no emitter produces code", () => {
        const run = Compile(Type.Unknown(), []);
        const input = { a: 1 };

        expect(run(input)).toStrictEqual({ success: true, data: input });
    });

    test("keeps distinct issue path snapshots after push/pop traversal and throwing unions", () => {
        const throwingBranch = Type.Object({
            nested: Type.Codec(Type.String())
                .Decode(() => {
                    throw new Error("boom");
                })
                .Encode((v) => String(v)),
        });
        const schema = Type.Object({
            first: Type.Union([throwingBranch, Type.Object({ nested: Type.Integer() })]),
            items: Type.Array(Type.Object({ score: Type.Integer({ minimum: 0 }) })),
            tail: Type.String({ minLength: 3 }),
        });

        const run = Compile(schema, [CheckEmitter, DecodeEmitter]);
        const result = run({
            first: { nested: "bad" },
            items: [{ score: -1 }, { score: -2 }],
            tail: "x",
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.issues.map((issue) => issue.name)).toStrictEqual([
                ["first"],
                ["items", 0, "score"],
                ["items", 1, "score"],
                ["tail"],
            ]);
        }
    });

    test("validates in place without cloning containers when readOnly is enabled", () => {
        const schema = Type.Object(
            {
                pair: Type.Tuple([Type.String(), Type.Integer()]),
                list: Type.Array(Type.Object({ id: Type.Integer({ minimum: 0 }) })),
                dict: Type.Record(Type.String(), Type.Integer({ minimum: 0 })),
                merged: Type.Intersect([
                    Type.Object({ a: Type.Boolean() }),
                    Type.Object({ b: Type.String() }),
                ]),
            },
            { additionalProperties: Type.Integer({ minimum: 0 }) },
        );

        const run = Compile(schema, [CheckEmitter], { check: true });
        const valid = {
            pair: ["ok", 1],
            list: [{ id: 1 }, { id: 2 }],
            dict: { x: 5 },
            merged: { a: true, b: "yes" },
            extra: 10,
        };

        const ok = run(valid);
        expect(ok.success).toBe(true);
        if (ok.success) {
            expect(ok.data).toBe(valid);
        }

        expect(run({ ...valid, extra: -1 }).success).toBe(false);
        expect(run({ ...valid, list: [{ id: 1 }, { id: -5 }] }).success).toBe(false);
        expect(run({ ...valid, dict: { x: -1 } }).success).toBe(false);
    });
});

describe("Pipeline", () => {
    test("caches compilation per schema reference and recompiles new references", () => {
        let compileCount = 0;

        class CountingEmitter extends Emitter {
            constructor(
                register: (value: unknown) => string,
                traverse: (schema: TSchema, path: string[]) => string | undefined,
            ) {
                super(register, traverse);
                compileCount += 1;
            }
        }

        function publicWrapper(schema: TSchema, value: unknown) {
            return run(schema, value);
        }

        const run = Pipeline([CountingEmitter, CheckEmitter], publicWrapper);
        const sharedSchema = Type.Object({ id: Type.Integer() });

        expect(run(sharedSchema, { id: 1 })).toStrictEqual({ success: true, data: { id: 1 } });
        expect(run(sharedSchema, { id: 2 })).toStrictEqual({ success: true, data: { id: 2 } });
        expect(compileCount).toBe(1);

        const inlineSchema = Type.Object({ id: Type.Integer() });
        expect(run(inlineSchema, { id: 3 })).toStrictEqual({ success: true, data: { id: 3 } });
        expect(compileCount).toBe(2);
    });

    test("omits the entry wrapper frame from compile error stack traces", () => {
        function publicWrapper(schema: TSchema, value: unknown) {
            return run(schema, value);
        }

        const run = Pipeline([CheckEmitter], publicWrapper);
        const badSchema = Type.String({ format: "unknown-format-xyz" });

        try {
            publicWrapper(badSchema, "hello");
            expect.unreachable("expected TypeError");
        } catch (error) {
            expect(error).toBeInstanceOf(TypeError);
            expect((error as Error).stack).not.toContain("publicWrapper");
        }
    });
});
