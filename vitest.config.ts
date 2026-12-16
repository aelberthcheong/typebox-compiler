import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
    resolve: {
        alias: [
            {
                find: /^test$/,
                replacement: fileURLToPath(new URL("./tests/upstream/test.ts", import.meta.url)),
            },
        ],
    },
    test: {
        environment: "node",
        globals: false,
        include: [
            "tests/**/*.test.ts",
            "tests/upstream/check/[!~]*.ts",
            "tests/upstream/check/~{context,refine}.ts",
        ],
        exclude: ["dist/**", "node_modules/**", "examples/**"],
        coverage: { provider: "v8" },
        benchmark: {
            include: ["benchmarks/**/*.bench.ts"],
        },
    },
});
