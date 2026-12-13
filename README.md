# typebox-compiler

JIT schema compiler and validation pipeline for TypeBox schemas.

## Installation

Install the package and its `typebox` peer dependency:

```bash
npm install @aelberthcheong/typebox-compiler typebox
```

## Usage

### Built-in Pipelines

Each pipeline compiles a schema once and caches the result in a `WeakMap`.

> [!WARNING]
> Do not create a schema inline inside a function, request handler, or loop.
> Built-in pipelines cache compiled functions in a `WeakMap` by schema object reference.
> An inline schema creates a new object reference on each call, misses the cache, and recompiles with `new Function()`.
> Define each schema once at module scope and pass that reference to the pipeline.

```ts
import { Type } from "typebox";
import { Parse } from "@aelberthcheong/typebox-compiler";

// Avoid: creates a new schema object on every call and misses the cache.
function parseBad(input: unknown) {
    return Parse(Type.Object({ id: Type.Integer() }), input);
}

// Recommended: defines the schema once and reuses the compiled function.
const ParamsSchema = Type.Object({ id: Type.Integer() });

function parseGood(input: unknown) {
    return Parse(ParamsSchema, input);
}
```

```ts
import { Type } from "typebox";
import { Check, Decode, Parse } from "@aelberthcheong/typebox-compiler";

const User = Type.Object({
    name: Type.String({ minLength: 1 }),
    age: Type.Integer({ minimum: 0 }),
    role: Type.String({ default: "member" }),
});

// Applies defaults, validates constraints, and decodes codecs.
const decoded = Decode(User, { name: "Ada", age: 36 });

// Applies defaults, coerces numeric and boolean strings, validates, and decodes.
const parsed = Parse(User, { name: "Ada", age: "36" });

// Returns true when the value matches all schema constraints.
const valid = Check(User, { name: "Ada", age: 36, role: "admin" });
```

Available pipelines:

- `Decode(schema, value)` — applies defaults, validates, and decodes codecs. Returns `Result<StaticDecode<T>>`.
- `Encode(schema, value)` — encodes codecs, applies defaults, and validates. Returns `Result<StaticEncode<T>>`.
- `Assert(schema, value)` — encodes, applies defaults, validates, and decodes in one pass. Returns `Result<StaticDecode<T>>`.
- `Parse(schema, value)` — applies defaults, coerces string numbers and booleans, validates, and decodes. Returns `Result<StaticDecode<T>>`.
- `Check(schema, value)` — validates constraints and returns a boolean.
- `Default(schema, value)` — applies schema defaults without validation or codecs.
- `Create(schema)` — passes `undefined` through defaults to build a default instance.

### Discriminated Unions

Attach a `~discriminator` property to a schema to compile fast `switch`-based dispatch and recursive unions.

```ts
import { Type } from "typebox";
import { Decode, type TDiscriminatedUnion } from "@aelberthcheong/typebox-compiler";

const circle = Type.Object({
    kind: Type.Literal("circle"),
    radius: Type.Number({ minimum: 0 }),
});

const rect = Type.Object({
    kind: Type.Literal("rect"),
    width: Type.Number({ minimum: 0 }),
    height: Type.Number({ minimum: 0 }),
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

const result = Decode(shape, { kind: "circle", radius: 5 });
```

### Custom Emitters

Extend `Emitter` and pass your classes to `Compile` or `Pipeline`.

```ts
import { type TString, Type } from "typebox";
import { CheckEmitter, Compile, type Context, Emitter } from "@aelberthcheong/typebox-compiler";

class TrimEmitter extends Emitter {
    override string(_: Context<TString>) {
        return '(v => typeof v === "string" ? v.trim() : v)';
    }
}

const run = Compile(Type.Object({ name: Type.String({ minLength: 1 }) }), [
    TrimEmitter,
    CheckEmitter,
]);

const result = run({ name: "  Ada  " });
```

### Credit

Enrique Caballero -- https://gist.github.com/enriquecaballero/58a0cc87efaaec0e3028607a453b6fc8
