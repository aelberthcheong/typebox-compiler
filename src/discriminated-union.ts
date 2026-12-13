import type { TSchema } from "typebox";

/**
 * Discriminator data that maps tag values to schema resolvers.
 */
export interface TDiscriminator<
    Key extends string = string,
    Variants extends Record<string, () => TSchema> = Record<string, () => TSchema>,
> {
    /**
     * Property name that selects the active variant.
     */
    key: Key;

    /**
     * Map of tag values to functions that return variant schemas.
     */
    variants: Variants;
}

/**
 * Schema that holds discriminator data for a tagged union.
 */
export interface TDiscriminatedUnion<
    Key extends string = string,
    Variants extends Record<string, () => TSchema> = Record<string, () => TSchema>,
> extends TSchema {
    "~discriminator": TDiscriminator<Key, Variants>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Checks whether a value is a `TDiscriminatedUnion` schema.
 */
export function isDiscriminatedUnion(value: unknown): value is TDiscriminatedUnion {
    if (!isRecord(value) || !("~discriminator" in value)) {
        return false;
    }

    const discriminator = value["~discriminator"];
    if (!isRecord(discriminator)) {
        return false;
    }

    if (typeof discriminator.key !== "string" || discriminator.key.length === 0) {
        return false;
    }

    if (!isRecord(discriminator.variants)) {
        return false;
    }

    return Object.values(discriminator.variants).every((resolve) => typeof resolve === "function");
}
