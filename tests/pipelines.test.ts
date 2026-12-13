import { Type } from "typebox";
import { describe, expect, test, vi } from "vitest";
import { Assert, Check, Create, Decode, Default, Encode, Parse } from "../src/index.js";

const dateCodec = Type.Codec(Type.String({ format: "date-time" }))
    .Decode((value) => new Date(value))
    .Encode((value) => value.toISOString());

const prefixCodec = (pre: string) =>
    Type.Codec(Type.String({ minLength: 1 }))
        .Decode((v) => pre + v)
        .Encode((v) => v.slice(pre.length));

describe("Decode", () => {
    test("applies defaults, validates constraints, and decodes codecs", () => {
        const schema = Type.Object({
            createdAt: dateCodec,
            role: Type.String({ default: "member" }),
            note: Type.Optional(prefixCodec("note:")),
        });

        const result = Decode(schema, { createdAt: "2026-01-02T03:04:05.000Z" });

        expect(result.success).toBe(true);
        if (result.success) {
            expect(result.data.createdAt).toBeInstanceOf(Date);
            expect(result.data.createdAt.toISOString()).toBe("2026-01-02T03:04:05.000Z");
            expect(result.data.role).toBe("member");
            expect("note" in result.data).toBe(false);
        }
    });

    test("decodes present optional codecs and skips undefined optional codecs", () => {
        const decodeSpy = vi.fn((value: string) => value.toUpperCase());
        const optionalCodec = Type.Optional(
            Type.Codec(Type.String())
                .Decode(decodeSpy)
                .Encode((value) => value.toLowerCase()),
        );
        const schema = Type.Object({ tag: optionalCodec });

        expect(Decode(schema, { tag: undefined })).toStrictEqual({
            success: true,
            data: { tag: undefined },
        });
        expect(decodeSpy).not.toHaveBeenCalled();

        expect(Decode(schema, { tag: "alpha" })).toStrictEqual({
            success: true,
            data: { tag: "ALPHA" },
        });
        expect(decodeSpy).toHaveBeenCalledTimes(1);
    });

    test("collects all validation issues across nested objects and arrays", () => {
        const schema = Type.Object({
            name: Type.String({ minLength: 2 }),
            tags: Type.Array(Type.String({ minLength: 1 })),
            profile: Type.Object({ age: Type.Integer({ minimum: 0 }) }),
        });

        const result = Decode(schema, {
            name: "a",
            tags: ["ok", ""],
            profile: { age: -5 },
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.issues.map((issue) => issue.name)).toStrictEqual([
                ["name"],
                ["tags", 1],
                ["profile", "age"],
            ]);
        }
    });
});

describe("Encode and Assert", () => {
    test("encodes codecs and validates the wire output", () => {
        const schema = Type.Object({
            createdAt: dateCodec,
            id: prefixCodec("id_"),
            optional: Type.Optional(prefixCodec("opt_")),
        });

        const date = new Date("2026-05-06T07:08:09.000Z");
        expect(Encode(schema, { createdAt: date, id: "id_99" })).toStrictEqual({
            success: true,
            data: {
                createdAt: "2026-05-06T07:08:09.000Z",
                id: "99",
            },
        });

        expect(Encode(schema, { createdAt: date, id: "id_99", optional: undefined })).toStrictEqual(
            {
                success: true,
                data: {
                    createdAt: "2026-05-06T07:08:09.000Z",
                    id: "99",
                    optional: undefined,
                },
            },
        );
    });

    test("fails Encode when the encoded value violates wire constraints", () => {
        const schema = Type.Object({ id: prefixCodec("id_") });
        const result = Encode(schema, { id: "id_" });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.issues[0]?.name).toStrictEqual(["id"]);
        }
    });

    test("runs a full encode-validate-decode round trip with Assert", () => {
        const schema = Type.Object({ id: prefixCodec("id_") });

        expect(Assert(schema, { id: "id_42" })).toStrictEqual({
            success: true,
            data: { id: "id_42" },
        });
        expect(Assert(schema, { id: "id_" }).success).toBe(false);
    });
});

describe("Parse", () => {
    test("coerces valid numeric and boolean strings and preserves typed values", () => {
        const schema = Type.Object({
            port: Type.Integer({ minimum: 1, maximum: 65535 }),
            ratio: Type.Number(),
            scientific: Type.Number(),
            negative: Type.Number(),
            enabled: Type.Boolean(),
            disabled: Type.Boolean(),
            host: Type.String({ default: "localhost" }),
        });

        expect(
            Parse(schema, {
                port: " 8080 ",
                ratio: ".5",
                scientific: "1.5e2",
                negative: "-42.25",
                enabled: "true",
                disabled: "false",
            }),
        ).toStrictEqual({
            success: true,
            data: {
                port: 8080,
                ratio: 0.5,
                scientific: 150,
                negative: -42.25,
                enabled: true,
                disabled: false,
                host: "localhost",
            },
        });
    });

    test("rejects invalid coerced strings for integers, numbers, and booleans", () => {
        const schema = Type.Object({
            intVal: Type.Integer(),
            floatAsInt: Type.Integer(),
            numVal: Type.Number(),
            emptyNum: Type.Number(),
            boolVal: Type.Boolean(),
        });

        const result = Parse(schema, {
            intVal: "abc",
            floatAsInt: "1.5",
            numVal: "Infinity",
            emptyNum: "   ",
            boolVal: "yes",
        });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.issues.map((issue) => issue.name)).toStrictEqual([
                ["intVal"],
                ["floatAsInt"],
                ["numVal"],
                ["emptyNum"],
                ["boolVal"],
            ]);
        }
    });

    test("runs codec Decode after coercion and validation", () => {
        const schema = Type.Object({
            id: Type.Codec(Type.Integer({ minimum: 1 }))
                .Decode((n) => `user-${n}`)
                .Encode((s) => Number(s.replace("user-", ""))),
        });

        expect(Parse(schema, { id: "7" })).toStrictEqual({
            success: true,
            data: { id: "user-7" },
        });
        expect(Parse(schema, { id: "0" }).success).toBe(false);
    });
});

describe("Default and Create", () => {
    test("clones mutable defaults, invokes factory defaults, and preserves falsy values", () => {
        let counter = 0;
        const schema = Type.Object({
            tags: Type.Array(Type.String(), { default: ["a"] }),
            meta: Type.Object({ active: Type.Boolean() }, { default: { active: true } }),
            id: Type.Integer({ default: () => ++counter }),
            count: Type.Integer({ default: 10 }),
            flag: Type.Boolean({ default: true }),
            label: Type.String({ default: "fallback" }),
            opt: Type.Optional(Type.String({ default: "ignored" })),
        });

        const first = Default(schema, { count: 0, flag: false, label: "" });
        const second = Default(schema, {});

        expect(first).toStrictEqual({
            tags: ["a"],
            meta: { active: true },
            id: 1,
            count: 0,
            flag: false,
            label: "",
        });
        expect(second).toStrictEqual({
            tags: ["a"],
            meta: { active: true },
            id: 2,
            count: 10,
            flag: true,
            label: "fallback",
        });
        expect(first.tags).not.toBe(second.tags);
        expect(first.meta).not.toBe(second.meta);
        expect("opt" in first).toBe(false);
    });

    test("creates a default instance from undefined", () => {
        const schema = Type.Object(
            {
                host: Type.String({ default: "127.0.0.1" }),
                port: Type.Integer({ default: 3000 }),
            },
            { default: {} },
        );

        expect(Create(schema)).toStrictEqual({
            success: true,
            data: { host: "127.0.0.1", port: 3000 },
        });
    });
});

describe("Check", () => {
    test("returns a boolean without throwing on invalid input", () => {
        const schema = Type.Object({ name: Type.String({ minLength: 1 }) });

        expect(Check(schema, { name: "Ada" })).toBe(true);
        expect(Check(schema, { name: "" })).toBe(false);
        expect(Check(schema, null)).toBe(false);
    });
});
