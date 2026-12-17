/**
 * Lazy provider loading. A specifier is imported once, its default export is
 * shape-checked, and every failure degrades the optional channel instead of the
 * plugin.
 * @module dshmem/providers/loader
 */
/** Resolves provider modules named in configuration. */
export class ProviderLoader {
    warn;
    cache = new Map();
    /**
     * @param warn - sink for load and shape failures.
     */
    constructor(warn) {
        this.warn = warn;
    }
    /**
     * Import one provider module and validate its default export.
     * @param specifier - module specifier or absolute path from configuration.
     * @param label - human-readable capability name for diagnostics.
     * @param validate - shape check for the default export.
     * @returns the provider, or `undefined` when it cannot be loaded.
     */
    async load(specifier, label, validate) {
        const trimmed = specifier.trim();
        if (trimmed === '')
            return undefined;
        let pending = this.cache.get(trimmed);
        if (pending === undefined) {
            pending = import(trimmed);
            this.cache.set(trimmed, pending);
        }
        try {
            const module = await pending;
            const exported = isRecord(module) && 'default' in module ? module.default : module;
            if (!validate(exported)) {
                this.warn(`dshmem: ${label} provider "${trimmed}" does not export the expected interface`);
                return undefined;
            }
            return exported;
        }
        catch (error) {
            this.cache.delete(trimmed);
            this.warn(`dshmem: cannot load ${label} provider "${trimmed}": ${error instanceof Error ? error.message : String(error)}`);
            return undefined;
        }
    }
}
/** Narrow a module namespace or export to a record. */
function isRecord(value) {
    return typeof value === 'object' && value !== null;
}
