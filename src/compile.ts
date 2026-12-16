import { type TCodec, type TSchema, Type } from "typebox";
import { isDiscriminatedUnion } from "./discriminated-union.js";
import { CheckEmitter } from "./emitters/check.js";
import { DecodeEmitter } from "./emitters/codec.js";
import type { Emitter, EmitterConstructor } from "./emitters/emitter.js";
import { StructuralEmitter } from "./emitters/structural.js";
import { Registry } from "./registry.js";
import type { Context, PipelineFunction, Result, Step, TypeboxIssue } from "./types.js";

type EmitMethod = (c: Context) => string | undefined;

/**
 * Maps a TypeBox schema node to its matching {@link Emitter} method name.
 */
function kindOf(node: TSchema): keyof Emitter {
    switch (true) {
        case isDiscriminatedUnion(node):
            return "union";

        case Type.IsRecord(node):
            return "record";

        case Type.IsObject(node):
            return "object";

        case Type.IsArray(node):
            return "array";

        case Type.IsTuple(node):
            return "tuple";

        case Type.IsUnion(node):
            return "union";

        case Type.IsIntersect(node):
            return "intersect";

        case Type.IsString(node):
            return "string";

        case Type.IsInteger(node):
            return "integer";

        case Type.IsNumber(node):
            return "number";

        case Type.IsBoolean(node):
            return "boolean";

        case Type.IsLiteral(node):
            return "literal";

        case Type.IsEnum(node):
            return "enum";

        case Type.IsNull(node):
            return "null";

        case Type.IsUndefined(node):
            return "undefined";

        default:
            return "unknown";
    }
}

export interface CompileOptions {
    /**
     * Skips object and array reconstruction and stops on the first issue.
     * Use this option only when you discard the output data.
     */
    check: boolean;
}

/**
 * Compiles a schema and emitter list into one {@link PipelineFunction}.
 *
 * Walks the schema tree once and hoists step functions into a `Function` body.
 * Runtime values pass as function parameters instead of inline source strings.
 * Appends `StructuralEmitter` last for recursive traversal.
 *
 * @param schema Root schema to compile.
 * @param constructors Emitter classes applied in order from first to last.
 * @param options Optional compiler settings.
 */
export function Compile(
    schema: TSchema,
    constructors: EmitterConstructor[],
    options?: CompileOptions,
): PipelineFunction {
    const registry = new Registry();
    const emitters = [...constructors, StructuralEmitter].map(
        (EmitterClass) => new EmitterClass((v) => registry.register(v), traverse),
    );

    for (const emitter of emitters) {
        if (emitter instanceof StructuralEmitter) {
            emitter.validates = emitters.some((other) => other instanceof CheckEmitter);
            emitter.readOnly = options?.check === true;
        }
    }

    // Named steps let recursive unions call themselves and prevent closure allocation in loops.
    const open: { id: unknown[]; name: string; used: boolean }[] = [];
    const decl: string[] = [];
    const stepIndex = new Map<string, string>();
    let recCount = 0;
    let stepCount = 0;

    function hoist(code: string): string {
        const existing = stepIndex.get(code);
        if (existing !== undefined) {
            return existing;
        }

        const name = `$s${stepCount++}`;
        stepIndex.set(code, name);
        decl.push(`const ${name} = ${code};`);
        return name;
    }

    function compose(phases: (string | undefined)[]): string | undefined {
        const active = phases.filter((phase): phase is string => Boolean(phase));

        if (active.length === 0) return undefined;
        if (active.length === 1) return active[0];

        // Hoist each phase once so the composed step allocates no closures at runtime.
        const [first, ...rest] = active.map(hoist);
        const next = rest
            .map((phase) => `if (e.length > n) return v; v = ${phase}(v, p, e);`)
            .join(" ");

        return `((v, p, e) => { const n = e.length; v = ${first}(v, p, e); ${next} return v; })`;
    }

    function traverse(node: TSchema, path: string[]): string | undefined {
        if (!isDiscriminatedUnion(node)) {
            const code = emit(node, path);
            return code ? hoist(code) : undefined;
        }

        // Copies such as `Type.Optional` preserve the same variant resolver functions.
        const id = [
            ...Object.values(node["~discriminator"].variants),
            Type.IsOptional(node),
            (node as { default?: unknown }).default,
        ];
        const parent = open.find(
            (o) => o.id.length === id.length && o.id.every((part, i) => part === id[i]),
        );

        if (parent) {
            parent.used = true;
            return parent.name;
        }

        const entry = { id, name: `$r${recCount++}`, used: false };
        open.push(entry);
        const code = emit(node, path);
        open.pop();

        if (!code) return undefined;
        if (!entry.used) return hoist(code);

        decl.push(`const ${entry.name} = ${code};`);
        return entry.name;
    }

    function emit(node: TSchema, path: string[]): string | undefined {
        const kind = kindOf(node);
        const context: Context = { schema: node, path };

        if (!Type.IsCodec(node)) {
            return compose(emitters.map((emitter) => (emitter[kind] as EmitMethod)(context)));
        }

        const before: (string | undefined)[] = [];
        const after: (string | undefined)[] = [];

        for (const emitter of emitters) {
            if (emitter instanceof DecodeEmitter) {
                after.push(emitter.codec(context as Context<TCodec>));
                continue;
            }
            before.push(
                emitter.codec(context as Context<TCodec>) ?? (emitter[kind] as EmitMethod)(context),
            );
        }

        return compose([...before, ...after]);
    }

    const root = traverse(schema, []) ?? "(v => v)";

    const compiled = new Function(...registry.keys(), `${decl.join(" ")} return ${root}`)(
        ...registry.values(),
    ) as Step;

    const run = (value?: unknown): Result<unknown> => {
        const issues: TypeboxIssue[] = [];
        const data = compiled(value, [], issues);
        return issues.length === 0 ? { success: true, data } : { success: false, issues };
    };

    return Object.assign(run, { compiled });
}

/**
 * Creates a schema-keyed `WeakMap` cache around {@link Compile}.
 *
 * Compiles each schema once on first use and reuses the compiled function.
 *
 * @param emitters Emitter classes that define the pipeline phases.
 * @param instance Function instance to omit from compile error stack traces.
 * @param options Optional compiler settings.
 */
export function Pipeline(
    emitters: EmitterConstructor[],
    instance: (...args: never[]) => unknown,
    options?: CompileOptions,
): (schema: TSchema, value: unknown) => Result<unknown> {
    const memo = new WeakMap<TSchema, PipelineFunction>();

    return (schema: TSchema, value: unknown): Result<unknown> => {
        let m = memo.get(schema);
        if (!m) {
            try {
                m = Compile(schema, emitters, options);
            } catch (error) {
                Error.captureStackTrace(error as Error, instance);
                throw error;
            }
            memo.set(schema, m);
        }
        return m(value);
    };
}
