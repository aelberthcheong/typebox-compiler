import t from "typebox";

export const config = {
    DB_APP_URL: t.String({ format: "url", pattern: "^postgres(ql)?://" }),
    HOST: t.String({ format: "hostname" }),
    PORT: t.Integer({ minimum: 1, maximum: 65535 }),
    NODE_ENV: t.Enum(["development", "production", "test"]),
    LOG_LEVEL: t.Enum(["debug", "info", "warn", "error"]),
    N_REVERSE_PROXY: t.Integer({ minimum: 0, maximum: 3 }),
    GEMINI_API_KEY: t.Optional(t.String({ minLength: 10, maxLength: 200 })),
    GEMINI_MODEL: t.Optional(t.String({ pattern: "^[a-z0-9][a-z0-9.-]{2,60}$" })),
    ML_API_URL: t.Optional(t.String({ format: "url", pattern: "^https?://" })),
};
