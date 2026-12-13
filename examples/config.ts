import type t from "typebox";
import { Parse } from "../src/index.js";
import { config } from "./schema.js";

export type Config = t.Static<typeof config>;

export function createConfig(): Config {
    const env: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(process.env)) {
        env[k] = v === "" ? undefined : v;
    }

    const res = Parse(config, env);
    if (!res.success) {
        // Invalid config must panic loudly on startup
        const lines = res.issues.map((i) => `    ${i.name.join(".")}: ${i.message}`);
        console.error("Invalid config(s): ");
        console.error(`${lines.join("\n")}`);
        process.exit(1);
    }

    return res.data;
}

const conf = createConfig();
console.log(conf);
