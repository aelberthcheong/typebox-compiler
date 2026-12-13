import type { TSchema } from "typebox";

/**
 * One validation failure and the location of the value that causes it.
 */
export interface TypeboxIssue {
    name: (string | number)[];
    message: string;
}

/**
 * The result of a validation. Read `success` before you use `data` or `issues`.
 */
export type Result<T> = { success: true; data: T } | { success: false; issues: TypeboxIssue[] };

/**
 * Signature of each generated step function.
 * It returns the output value and adds failures to `issues`.
 */
export type Step = (value: unknown, name: TypeboxIssue["name"], issues: TypeboxIssue[]) => unknown;

/**
 * Schema context for emitter methods during compilation.
 */
export interface Context<T extends TSchema = TSchema> {
    /**
     * The current schema node.
     */
    schema: T;

    /**
     * Property path from the root schema to the current node.
     */
    path: string[];
}

/**
 * Options for {@link Compile} and {@link Pipeline}.
 */
export interface CompileOptions {
    /**
     * Skips object and array reconstruction and stops on the first issue.
     * Use this option only when you discard the output data.
     */
    readOnly?: boolean;
}

/**
 * Compiled pipeline that runs a generated `Function`.
 */
export interface PipelineFunction {
    (value?: unknown): Result<unknown>;

    /**
     * Raw generated `Function` for source inspection.
     */
    compiled: Step;
}
