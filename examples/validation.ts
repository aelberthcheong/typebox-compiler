import type { NextFunction, Request, Response } from "express";
import t, { type StaticDecode, type TObject, type TProperties } from "typebox";
import { Parse, type TypeboxIssue } from "../src/index.js";

class TypeboxError extends Error {
    readonly issues: TypeboxIssue[];
    override name = "TypeboxError";

    constructor(issues: TypeboxIssue[]) {
        super(
            issues
                .map((i) => (i.name.length ? `${i.name.join(".")}: ${i.message}` : i.message))
                .join("\n"),
        );
        this.issues = issues;
    }
}

export function withValidation<const S extends TProperties>(parts: S) {
    const schema = t.Object(parts);

    return (
        req: Request,
        res: Response<unknown, { input: StaticDecode<TObject<S>> }>,
        next: NextFunction,
    ) => {
        const input = Parse(schema, {
            params: req.params,
            body: req.body,
            query: req.query,
        });

        if (!input.success) {
            next(new TypeboxError(input.issues));
            return;
        }

        res.locals.input = input.data;
        next();
    };
}
