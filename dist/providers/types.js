/**
 * Optional enhancement contracts. The base plugin imports nothing heavier than
 * these interfaces; a provider module supplies the model, the transport, and
 * its own caching. A provider is always loaded lazily and must degrade to the
 * lexical path when it fails, times out, or is absent.
 * @module dshmem/providers/types
 */
export {};
