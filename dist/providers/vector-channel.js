/**
 * Vector recall channel. Embeddings are cached by provider, model-dimension, and
 * content fingerprint; a slow or failing provider degrades to the lexical
 * channel because the service catches the rejection.
 * @module dshmem/providers/vector-channel
 */
import { fingerprintOf } from '../memory/record.js';
/** Cosine-similarity recall over an embedding provider. */
export class VectorChannel {
    provider;
    options;
    name = 'vector';
    cache = new Map();
    /**
     * @param provider - embedding provider.
     * @param options - timeout, bounds, and thresholds.
     */
    constructor(provider, options) {
        this.provider = provider;
        this.options = options;
    }
    /**
     * Rank documents by cosine similarity to the query.
     * @param query - query text.
     * @param documents - visible candidate documents, best first.
     * @param signal - caller cancellation.
     * @returns ranked candidates above the similarity floor.
     * @throws when the provider fails or exceeds its deadline; the service degrades.
     */
    async rank(query, documents, signal, options) {
        const candidates = documents.slice(0, this.options.maxCandidates);
        if (candidates.length === 0 || query.trim() === '')
            return [];
        const texts = [query, ...candidates.map(document => document.text)];
        const vectors = await this.embed(texts, signal, options?.deadlineMs ?? this.options.timeoutMs);
        const queryVector = vectors[0];
        if (queryVector === undefined)
            return [];
        const queryNorm = norm(queryVector);
        if (queryNorm === 0)
            return [];
        const ranked = [];
        for (let index = 0; index < candidates.length; index += 1) {
            const document = candidates[index];
            const vector = vectors[index + 1];
            if (document === undefined || vector === undefined)
                continue;
            const documentNorm = norm(vector);
            if (documentNorm === 0)
                continue;
            const score = dot(queryVector, vector) / (queryNorm * documentNorm);
            if (score >= (options?.minScore ?? this.options.minScore))
                ranked.push({ id: document.id, score });
        }
        return ranked.sort((left, right) => right.score - left.score || left.id.localeCompare(right.id)).slice(0, this.options.topK);
    }
    /** Embed texts through the cache, one provider call for the missing ones. */
    async embed(texts, signal, deadlineMs) {
        const keys = texts.map(text => this.keyFor(text));
        const missing = [];
        for (let index = 0; index < texts.length; index += 1) {
            const key = keys[index];
            const text = texts[index];
            if (key === undefined || text === undefined)
                continue;
            if (!this.cache.has(key) && !missing.includes(text))
                missing.push(text);
        }
        if (missing.length > 0) {
            const requestController = new AbortController();
            const relayAbort = () => requestController.abort(signal.reason);
            if (signal.aborted)
                relayAbort();
            else
                signal.addEventListener('abort', relayAbort, { once: true });
            const work = this.provider.embed(missing, requestController.signal);
            let embedded;
            try {
                embedded = await withDeadline(work, deadlineMs, 'vector provider timed out');
            }
            catch (error) {
                // Degrade this turn without cancelling the request: let it finish and
                // fill the cache so the next recall is warm instead of timing out again.
                void work.then(vectors => {
                    missing.forEach((text, index) => {
                        const vector = vectors[index];
                        if (vector !== undefined)
                            this.remember(this.keyFor(text), vector);
                    });
                }).catch(() => { });
                throw error;
            }
            finally {
                signal.removeEventListener('abort', relayAbort);
            }
            missing.forEach((text, index) => {
                const vector = embedded[index];
                if (vector === undefined)
                    return;
                this.remember(this.keyFor(text), vector);
            });
        }
        return keys.map(key => (key === undefined ? [] : this.cache.get(key) ?? []));
    }
    keyFor(text) {
        return `${this.provider.id}:${this.provider.dimension ?? '?'}:${fingerprintOf(text)}`;
    }
    remember(key, vector) {
        this.cache.set(key, vector);
        while (this.cache.size > this.options.cacheLimit) {
            const oldest = this.cache.keys().next();
            if (oldest.done === true)
                break;
            this.cache.delete(oldest.value);
        }
    }
}
/** Squared Euclidean norm. */
function norm(vector) {
    let sum = 0;
    for (const value of vector)
        sum += value * value;
    return Math.sqrt(sum);
}
/** Dot product of two vectors of equal length. */
function dot(left, right) {
    const length = Math.min(left.length, right.length);
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
        const leftValue = left[index] ?? 0;
        const rightValue = right[index] ?? 0;
        sum += leftValue * rightValue;
    }
    return sum;
}
/**
 * Await a promise with an independent deadline. The caller's signal aborts the
 * wait as well, so cancellation never leaves the channel hanging.
 * @param promise - work to bound.
 * @param timeoutMs - maximum wall time.
 * @param message - rejection message on timeout.
 * @returns the work's result.
 */
export async function withDeadline(promise, timeoutMs, message, controller) {
    let timer;
    const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(() => {
            controller?.abort();
            reject(new Error(message));
        }, timeoutMs);
    });
    try {
        return await Promise.race([promise, timeout]);
    }
    finally {
        if (timer !== undefined)
            clearTimeout(timer);
    }
}
