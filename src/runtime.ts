import Value from "typebox/value";
import type { Step, TypeboxIssue } from "./types.js";

const NUMERIC = /^\s*[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?\s*$/i;

/**
 * Returns the input value unchanged.
 */
export const identity = (value: unknown): unknown => value;

/**
 * Records one issue with a snapshot of the current path and returns `false`.
 */
export const report = (
    name: TypeboxIssue["name"],
    issues: TypeboxIssue[],
    message: string,
): false => {
    issues.push({ name: name.slice(), message });
    return false;
};

/**
 * Returns the output of the first variant that produces no issues.
 * A variant that throws does not match.
 */
export const firstMatch = (
    value: unknown,
    name: TypeboxIssue["name"],
    issues: TypeboxIssue[],
    variants: Step[],
): unknown => {
    const depth = name.length;
    for (const variant of variants) {
        const local: TypeboxIssue[] = [];
        try {
            const output = variant(value, name, local);
            if (local.length === 0) return output;
        } catch {
        } finally {
            name.length = depth;
        }
    }
    report(name, issues, "no matching union variant");
    return value;
};

/**
 * Processes object keys that `known` does not list and returns a new object.
 * Each key uses the first matched pattern step, or `extra` if no pattern matches.
 */
export const entries = (
    value: object,
    name: TypeboxIssue["name"],
    issues: TypeboxIssue[],
    known: string[],
    patterns: [RegExp, Step][],
    extra?: Step,
): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
        if (known.includes(key)) continue;
        let step = extra;
        for (let i = 0; i < patterns.length; i++) {
            if (patterns[i][0].test(key)) {
                step = patterns[i][1];
                break;
            }
        }
        let next = item;
        if (step) {
            name.push(key);
            try {
                next = step(item, name, issues);
            } finally {
                name.pop();
            }
        }
        if (key === "__proto__") {
            Object.defineProperty(out, key, {
                value: next,
                enumerable: true,
                writable: true,
                configurable: true,
            });
        } else {
            out[key] = next;
        }
    }
    return out;
};

/**
 * Validates undeclared object keys in place without creating a new object.
 */
export const checkEntries = (
    value: object,
    name: TypeboxIssue["name"],
    issues: TypeboxIssue[],
    known: string[],
    patterns: [RegExp, Step][],
    extra?: Step,
): void => {
    for (const [key, item] of Object.entries(value)) {
        if (known.includes(key)) continue;
        let step = extra;
        for (let i = 0; i < patterns.length; i++) {
            if (patterns[i][0].test(key)) {
                step = patterns[i][1];
                break;
            }
        }
        if (step) {
            name.push(key);
            try {
                step(item, name, issues);
            } finally {
                name.pop();
            }
            if (issues.length > 0) return;
        }
    }
};

/**
 * Records an issue for a disallowed property key and returns `value`.
 */
export const rejectProperty: Step = (value, name, issues) => {
    report(name, issues, "unexpected property");
    return value;
};

/**
 * Records an issue for each undeclared property key on `value`.
 * Stops on the first issue when `readOnly` is true.
 */
export const rejectExtra = (
    value: object,
    name: TypeboxIssue["name"],
    issues: TypeboxIssue[],
    known: Set<string>,
    readOnly: boolean,
): void => {
    for (const key of Object.keys(value)) {
        if (known.has(key)) continue;
        name.push(key);
        report(name, issues, "unexpected property");
        name.pop();
        if (readOnly) return;
    }
};

/**
 * Merges the outputs of intersection members.
 * If an output is not a plain object, returns the last output.
 */
export const merge = (outputs: unknown[]): unknown =>
    outputs.every((o) => Object.prototype.toString.call(o) === "[object Object]")
        ? Object.assign({}, ...outputs)
        : outputs.at(-1);

/**
 * Tests if `value` is a multiple of `divisor` within floating-point tolerance.
 */
export const isMultiple = (value: number, divisor: number): boolean => {
    const quotient = value / divisor;
    return (
        Math.abs(quotient - Math.round(quotient))
        <= Number.EPSILON * 8 * Math.max(1, Math.abs(quotient))
    );
};

/**
 * Tests if all array items differ by deep equality.
 */
export const isUnique = (items: unknown[]): boolean =>
    items.every((item, i) => items.findIndex((other) => Value.Equal(item, other)) === i);

/**
 * Converts a numeric string to a finite number, or returns the original string.
 */
export const coerceNumber = (value: string): unknown => {
    if (!NUMERIC.test(value)) {
        return value;
    }
    const num = Number(value);
    return Number.isFinite(num) ? num : value;
};
