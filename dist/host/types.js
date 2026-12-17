/**
 * Structural views of the DSH host surfaces this plugin uses. They are declared
 * here — not imported from `@deepseek-ai/*` type packages — so the plugin
 * compiles from a checkout with no host packages installed, while the runtime
 * still imports the real host modules (the profile resolves them from the DSH
 * installation).
 * @module dshmem/host/types
 */
export {};
