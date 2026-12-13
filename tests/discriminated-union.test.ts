import { Type } from "typebox";
import { describe, expect, test } from "vitest";
import {
    Check,
    Decode,
    Default,
    isDiscriminatedUnion,
    Parse,
    type TDiscriminatedUnion,
} from "../src/index.js";

describe("isDiscriminatedUnion", () => {
    const circle = Type.Object({
        kind: Type.Literal("circle"),
        radius: Type.Number({ minimum: 0 }),
    });
    const rect = Type.Object({
        kind: Type.Literal("rect"),
        width: Type.Number({ minimum: 0 }),
        height: Type.Number({ minimum: 0, default: 10 }),
    });

    const shape: TDiscriminatedUnion = Object.assign(Type.Union([circle, rect]), {
        "~discriminator": {
            key: "kind",
            variants: {
                circle: () => circle,
                rect: () => rect,
            },
        },
    });

    test("returns true for a union schema with discriminator data", () => {
        expect(isDiscriminatedUnion(shape)).toBe(true);
    });

    test("returns true for a standalone schema with discriminator data", () => {
        const standalone = {
            "~discriminator": {
                key: "type",
                variants: {
                    a: () => Type.Object({ type: Type.Literal("a") }),
                },
            },
        };

        expect(isDiscriminatedUnion(standalone)).toBe(true);
    });

    test("returns true when wrapped with Type.Optional", () => {
        expect(isDiscriminatedUnion(Type.Optional(shape))).toBe(true);
    });

    test.each([
        ["null", null],
        ["undefined", undefined],
        ["string", "union"],
        ["number", 42],
        ["boolean", true],
        ["array", []],
    ])("returns false for %s", (_, value) => {
        expect(isDiscriminatedUnion(value)).toBe(false);
    });

    test("returns false for standard schemas without discriminator data", () => {
        expect(isDiscriminatedUnion(Type.String())).toBe(false);
        expect(isDiscriminatedUnion(Type.Object({ kind: Type.String() }))).toBe(false);
        expect(isDiscriminatedUnion(Type.Union([circle, rect]))).toBe(false);
    });

    test.each([
        ["null", null],
        ["undefined", undefined],
        ["string", "kind"],
        ["array", []],
    ])("returns false when ~discriminator is %s", (_, discriminator) => {
        expect(isDiscriminatedUnion({ "~discriminator": discriminator })).toBe(false);
    });

    test.each([
        ["missing", {}],
        ["empty string", { key: "", variants: {} }],
        ["number", { key: 1, variants: {} }],
        ["null", { key: null, variants: {} }],
    ])("returns false when key is %s", (_, discriminator) => {
        expect(isDiscriminatedUnion({ "~discriminator": discriminator })).toBe(false);
    });

    test.each([
        ["missing", { key: "kind" }],
        ["null", { key: "kind", variants: null }],
        ["array", { key: "kind", variants: [() => circle] }],
        ["non-function entry", { key: "kind", variants: { circle } }],
    ])("returns false when variants is %s", (_, discriminator) => {
        expect(isDiscriminatedUnion({ "~discriminator": discriminator })).toBe(false);
    });

    test("validates, defaults, and coerces matching variants", () => {
        expect(Decode(shape, { kind: "circle", radius: 5 })).toEqual({
            success: true,
            data: { kind: "circle", radius: 5 },
        });
        expect(Decode(shape, { kind: "rect", width: 2 })).toEqual({
            success: true,
            data: { kind: "rect", width: 2, height: 10 },
        });
        expect(Parse(shape, { kind: "circle", radius: "3.5" })).toEqual({
            success: true,
            data: { kind: "circle", radius: 3.5 },
        });
        expect(Check(shape, { kind: "circle", radius: 1 })).toBe(true);
        expect(Check(shape, { kind: "circle", radius: -1 })).toBe(false);
    });

    test("reports clear issues for non-objects and unknown discriminator values", () => {
        const nonObj = Decode(shape, null);
        expect(nonObj.success).toBe(false);

        const unknownTag = Decode(shape, { kind: "triangle" });
        expect(unknownTag.success).toBe(false);
        if (!unknownTag.success) {
            expect(unknownTag.issues[0]?.message).toContain("expected kind to be one of");
            expect(unknownTag.issues[0]?.message).toContain("triangle");
        }
    });

    test("supports optional discriminated unions and Default on undefined", () => {
        const optionalShape = Type.Optional(shape);

        expect(Decode(optionalShape, undefined)).toEqual({ success: true, data: undefined });
        expect(Default(shape, undefined)).toBeUndefined();
        expect(Default(shape, { kind: "rect", width: 4 })).toEqual({
            kind: "rect",
            width: 4,
            height: 10,
        });
    });

    test("supports recursive discriminated unions and reports deep issue paths", () => {
        const node: TDiscriminatedUnion = {
            "~discriminator": {
                key: "kind",
                variants: {
                    leaf: () =>
                        Type.Object({
                            kind: Type.Literal("leaf"),
                            value: Type.Number(),
                        }),
                    branch: () =>
                        Type.Object({
                            kind: Type.Literal("branch"),
                            child: node,
                        }),
                },
            },
        };

        const validTree = {
            kind: "branch",
            child: { kind: "branch", child: { kind: "leaf", value: 42 } },
        };
        const invalidTree = {
            kind: "branch",
            child: { kind: "leaf", value: "nope" },
        };

        expect(Decode(node, validTree)).toEqual({ success: true, data: validTree });

        const result = Decode(node, invalidTree);
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.issues[0]?.name).toStrictEqual(["child", "value"]);
        }
    });
});
