import t from "typebox";

export const config = t.Object({
    DB_APP_URL: t.String({ format: "url", pattern: "^postgres(ql)?://" }),
    HOST: t.String({ format: "hostname" }),
    PORT: t.Integer({ minimum: 1, maximum: 65535 }),
    NODE_ENV: t.Enum(["development", "production", "test"]),
    LOG_LEVEL: t.Enum(["debug", "info", "warn", "error"]),
    N_REVERSE_PROXY: t.Integer({ minimum: 0, maximum: 3 }),
});
