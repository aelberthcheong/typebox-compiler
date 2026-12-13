/**
 * Maps runtime values to generated parameter names (`$0`, `$1`, ...).
 * Identical values share one parameter slot.
 *
 * @internal
 */
export class Registry extends Map<string, unknown> {
    /**
     * Reverse index from runtime value to generated variable name.
     */
    private readonly index = new Map<unknown, string>();

    /**
     * Returns the generated variable name for a registered value.
     */
    override get(value: unknown): string | undefined {
        return this.index.get(value);
    }

    /**
     * Registers a value and assigns the next sequential parameter name (`$N`).
     */
    override set(value: unknown): this {
        this.register(value);
        return this;
    }

    /**
     * Registers a value and returns its generated variable name.
     */
    register(value: unknown): string {
        const existing = this.index.get(value);
        if (existing !== undefined) {
            return existing;
        }
        const name = `$${this.size}`;
        this.index.set(value, name);
        super.set(name, value);
        return name;
    }
}
