import { type TSchema, Type } from "typebox";
import { describe, expect, test } from "vitest";
import { Check, Decode, Default, Parse } from "../src/index.js";

describe("primitive schemas", () => {
    test("validates string length, pattern, and built-in formats", () => {
        const schema = Type.Object({
            code: Type.String({ minLength: 3, maxLength: 5, pattern: "^[A-Z]+$" }),
            email: Type.String({ format: "email" }),
            id: Type.String({ format: "uuid" }),
        });

        expect(
            Check(schema, {
                code: "ABC",
                email: "ada@example.com",
                id: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
            }),
        ).toBe(true);

        expect(
            Check(schema, {
                code: "AB",
                email: "ada@example.com",
                id: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
            }),
        ).toBe(false);
        expect(
            Check(schema, {
                code: "ABCDEF",
                email: "ada@example.com",
                id: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
            }),
        ).toBe(false);
        expect(
            Check(schema, {
                code: "abc",
                email: "ada@example.com",
                id: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
            }),
        ).toBe(false);
        expect(
            Check(schema, {
                code: "ABC",
                email: "not-an-email",
                id: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
            }),
        ).toBe(false);
        expect(Check(schema, { code: "ABC", email: "ada@example.com", id: "not-a-uuid" })).toBe(
            false,
        );
    });

    test("throws TypeError for unknown string formats at root and nested paths", () => {
        expect(() => Check(Type.String({ format: "bogus" }), "x")).toThrow(
            "Unknown format \"bogus\" at 'root'",
        );
        expect(() =>
            Check(Type.Object({ user: Type.Object({ site: Type.String({ format: "bogus" }) }) }), {
                user: { site: "x" },
            }),
        ).toThrow("Unknown format \"bogus\" at 'user.site'");
    });

    test("validates number and integer bounds, finiteness, and multipleOf", () => {
        const numSchema = Type.Number({
            exclusiveMinimum: 0,
            exclusiveMaximum: 1,
            multipleOf: 0.1,
        });
        const intSchema = Type.Integer({
            minimum: -10,
            maximum: 10,
            multipleOf: 5,
        });

        expect(Check(numSchema, 0.3)).toBe(true);
        expect(Check(numSchema, 0)).toBe(false);
        expect(Check(numSchema, 1)).toBe(false);
        expect(Check(numSchema, 0.35)).toBe(false);
        expect(Check(numSchema, Number.NaN)).toBe(false);
        expect(Check(numSchema, Number.POSITIVE_INFINITY)).toBe(false);

        expect(Check(intSchema, -10)).toBe(true);
        expect(Check(intSchema, 0)).toBe(true);
        expect(Check(intSchema, 10)).toBe(true);
        expect(Check(intSchema, 5.5)).toBe(false);
        expect(Check(intSchema, 7)).toBe(false);
        expect(Check(intSchema, 15)).toBe(false);
    });

    test("validates boolean, literal, enum, null, and undefined", () => {
        expect(Check(Type.Boolean(), true)).toBe(true);
        expect(Check(Type.Boolean(), "true")).toBe(false);

        expect(Check(Type.Literal("ok"), "ok")).toBe(true);
        expect(Check(Type.Literal("ok"), "no")).toBe(false);
        expect(Check(Type.Literal(42), 42)).toBe(true);

        const mixedEnum = Type.Enum(["a", "b", 1]);
        expect(Check(mixedEnum, "a")).toBe(true);
        expect(Check(mixedEnum, 1)).toBe(true);
        const enumResult = Decode(mixedEnum, "c");
        expect(enumResult.success).toBe(false);
        if (!enumResult.success) {
            expect(enumResult.issues[0]?.message).toBe("expected one of ['a', 'b', 1]");
        }

        expect(Check(Type.Null(), null)).toBe(true);
        expect(Check(Type.Null(), undefined)).toBe(false);

        expect(Check(Type.Undefined(), undefined)).toBe(true);
        expect(Check(Type.Undefined(), null)).toBe(false);
    });
});

describe("composite schemas", () => {
    test("validates array length and deep uniqueItems", () => {
        const schema = Type.Array(Type.Object({ id: Type.Integer() }), {
            minItems: 1,
            maxItems: 3,
            uniqueItems: true,
        });

        expect(Check(schema, [{ id: 1 }, { id: 2 }])).toBe(true);
        expect(Check(schema, [])).toBe(false);
        expect(Check(schema, [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }])).toBe(false);
        expect(Check(schema, [{ id: 1 }, { id: 1 }])).toBe(false);
        expect(Check(schema, "not-an-array")).toBe(false);
    });

    test("validates tuple length and item types with index paths", () => {
        const schema = Type.Tuple([Type.String(), Type.Integer({ minimum: 0 })]);

        expect(Decode(schema, ["ok", 5])).toStrictEqual({ success: true, data: ["ok", 5] });
        expect(Check(schema, ["ok"])).toBe(false);
        expect(Check(schema, ["ok", 5, true])).toBe(false);

        const result = Decode(schema, ["ok", -1]);
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.issues[0]?.name).toStrictEqual([1]);
        }
    });

    test("validates object property counts, optional keys, and __proto__ keys", () => {
        const schema = Type.Object(
            {
                a: Type.String(),
                b: Type.Optional(Type.Integer()),
            },
            { minProperties: 1, maxProperties: 2 },
        );

        const decoded = Decode(schema, { a: "hi", extra: "stripped" });
        expect(decoded).toStrictEqual({ success: true, data: { a: "hi" } });
        if (decoded.success) {
            expect("b" in decoded.data).toBe(false);
        }

        expect(Check(schema, null)).toBe(false);
        expect(Check(schema, [])).toBe(false);
        expect(Check(schema, { a: "hi", b: 1, c: 2 })).toBe(false);

        const protoKey = "__proto__";
        const protoSchema = Type.Object({ [protoKey]: Type.String() });
        const protoResult = Decode(protoSchema, JSON.parse('{"__proto__":"safe"}'));
        expect(protoResult.success).toBe(true);
        if (protoResult.success) {
            expect(Object.hasOwn(protoResult.data, protoKey)).toBe(true);
            expect(Object.getOwnPropertyDescriptor(protoResult.data, protoKey)?.value).toBe("safe");
            expect(Object.getPrototypeOf(protoResult.data)).toBe(Object.prototype);
        }
    });

    test("supports additionalProperties as boolean and as schema", () => {
        const passthrough = Type.Object({ a: Type.String() }, { additionalProperties: true });
        expect(Decode(passthrough, { a: "x", b: 123 })).toStrictEqual({
            success: true,
            data: { a: "x", b: 123 },
        });

        const strict = Type.Object(
            { a: Type.String(), b: Type.Optional(Type.Integer()) },
            { additionalProperties: false },
        );
        expect(Decode(strict, { a: "x" })).toStrictEqual({ success: true, data: { a: "x" } });
        expect(Decode(strict, { a: "x", b: 2 })).toStrictEqual({
            success: true,
            data: { a: "x", b: 2 },
        });
        expect(Check(strict, { a: "x" })).toBe(true);
        expect(Check(strict, { a: "x", extra: 1 })).toBe(false);
        expect(Check(strict, { a: "x", extra: undefined })).toBe(false);
        expect(Default(strict, { a: "x", extra: 1 })).toStrictEqual({ a: "x" });

        const strictInvalid = Decode(strict, { a: 123, extra1: 1, extra2: undefined });
        expect(strictInvalid.success).toBe(false);
        if (!strictInvalid.success) {
            expect(strictInvalid.issues.map((issue) => issue.name)).toStrictEqual([
                ["a"],
                ["extra1"],
                ["extra2"],
            ]);
            expect(strictInvalid.issues[1]?.message).toBe("unexpected property");
        }

        const emptyStrict = Type.Object({}, { additionalProperties: false });
        expect(Check(emptyStrict, {})).toBe(true);
        expect(Check(emptyStrict, { extra: 1 })).toBe(false);
        expect(Decode(emptyStrict, { extra: 1 }).success).toBe(false);

        const nestedStrict = Type.Object({
            user: Type.Object({ name: Type.String() }, { additionalProperties: false }),
        });
        const nestedInvalid = Parse(nestedStrict, { user: { name: "Ada", role: "admin" } });
        expect(nestedInvalid.success).toBe(false);
        if (!nestedInvalid.success) {
            expect(nestedInvalid.issues).toStrictEqual([
                { name: ["user", "role"], message: "unexpected property" },
            ]);
        }

        const strictUnion = Type.Union([
            Type.Object({ a: Type.String() }, { additionalProperties: false }),
            Type.Object({ a: Type.String(), b: Type.Integer() }),
        ]);
        expect(Decode(strictUnion, { a: "ok", b: 2 })).toStrictEqual({
            success: true,
            data: { a: "ok", b: 2 },
        });

        const typedExtra = Type.Object(
            { a: Type.String() },
            { additionalProperties: Type.Integer({ minimum: 0 }) },
        );
        expect(Decode(typedExtra, { a: "x", extra: 5 })).toStrictEqual({
            success: true,
            data: { a: "x", extra: 5 },
        });

        const invalidExtra = Decode(typedExtra, { a: "x", extra: -2 });
        expect(invalidExtra.success).toBe(false);
        if (!invalidExtra.success) {
            expect(invalidExtra.issues[0]?.name).toStrictEqual(["extra"]);
        }
    });

    test("validates record schemas and reports failing key paths", () => {
        const schema = Type.Record(Type.String(), Type.Integer({ minimum: 1 }));

        expect(Decode(schema, { a: 1, b: 2 })).toStrictEqual({
            success: true,
            data: { a: 1, b: 2 },
        });
        expect(Check(schema, null)).toBe(false);

        const result = Decode(schema, { ok: 1, bad: 0 });
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.issues[0]?.name).toStrictEqual(["bad"]);
        }

        const strictRecord = Type.Record(Type.Integer(), Type.String(), {
            additionalProperties: false,
        });
        expect(Decode(strictRecord, { 0: "a", 1: "b" })).toStrictEqual({
            success: true,
            data: { 0: "a", 1: "b" },
        });
        expect(Check(strictRecord, { 0: "a", bad: "b" })).toBe(false);
        const strictRecordResult = Decode(strictRecord, { 0: "a", bad: "b" });
        expect(strictRecordResult.success).toBe(false);
        if (!strictRecordResult.success) {
            expect(strictRecordResult.issues).toStrictEqual([
                { name: ["bad"], message: "unexpected property" },
            ]);
        }

        const strictAnyRecord = Type.Record(Type.Integer(), Type.Any(), {
            additionalProperties: false,
        });
        expect(Check(strictAnyRecord, { 0: "anything" })).toBe(true);
        expect(Check(strictAnyRecord, { bad: "anything" })).toBe(false);
    });

    test("validates standard unions including fallback when a variant codec throws", () => {
        const throwingVariant = Type.Codec(Type.String())
            .Decode(() => {
                throw new Error("boom");
            })
            .Encode((v) => String(v));

        const schema = Type.Union([throwingVariant, Type.String({ minLength: 2 }), Type.Integer()]);

        expect(Decode(schema, "ok")).toStrictEqual({ success: true, data: "ok" });
        expect(Decode(schema, 42)).toStrictEqual({ success: true, data: 42 });

        const invalid = Decode(schema, true);
        expect(invalid.success).toBe(false);
        if (!invalid.success) {
            expect(invalid.issues[0]?.message).toBe("no matching union variant");
        }
    });

    test("merges object intersections and handles non-object intersections", () => {
        const objIntersect = Type.Intersect([
            Type.Object({ a: Type.String() }),
            Type.Object({ b: Type.Integer() }),
        ]);

        expect(Decode(objIntersect, { a: "hi", b: 2 })).toStrictEqual({
            success: true,
            data: { a: "hi", b: 2 },
        });
        expect(Check(objIntersect, { a: "hi", b: "bad" })).toBe(false);

        const scalarIntersect = Type.Intersect([
            Type.String({ minLength: 2 }),
            Type.String({ maxLength: 4 }),
        ]);
        expect(Decode(scalarIntersect, "abc")).toStrictEqual({ success: true, data: "abc" });
        expect(Check(scalarIntersect, "a")).toBe(false);
        expect(Check(scalarIntersect, "abcde")).toBe(false);
    });

    test("allows Any and Unknown and rejects unsupported schema definitions", () => {
        expect(Check(Type.Any(), Symbol("x"))).toBe(true);
        expect(Check(Type.Unknown(), { anything: [1, 2] })).toBe(true);

        expect(() => Check(null as unknown as TSchema, "x")).toThrow(TypeError);
        expect(() => Check([] as unknown as TSchema, "x")).toThrow(TypeError);
        expect(() => Check({} as unknown as TSchema, "x")).toThrow(TypeError);
        expect(() => Check({ port: Type.Integer() } as unknown as TSchema, { port: 3000 })).toThrow(
            "Unsupported schema at 'root'",
        );
        expect(() =>
            Check(Type.Object({ nested: { port: Type.Integer() } as unknown as TSchema }), {
                nested: { port: 3000 },
            }),
        ).toThrow("Unsupported schema at 'nested'");
        expect(() => Check({ type: "unsupported_custom" } as unknown as TSchema, "x")).toThrow(
            TypeError,
        );
        expect(() => Check(Type.Never(), "x")).toThrow(TypeError);
        expect(() => Check(Type.BigInt(), 1n)).toThrow(TypeError);
    });
});
