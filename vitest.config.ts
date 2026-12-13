import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        environment: "node",
        globals: false,
        include: ["tests/**/*.test.ts"],
        exclude: ["dist/**", "node_modules/**", "examples/**"],
        coverage: { provider: "v8" },
        benchmark: {
            include: ["benchmarks/**/*.bench.ts"],
        },
    },
});
