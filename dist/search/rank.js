/**
 * Rank fusion and ordering. Several recall channels (lexical, vector) produce
 * independent rankings; reciprocal rank fusion merges them without calibrating
 * their scores against each other.
 * @module dshmem/search/rank
 */
/** Default RRF constant from the original TREC work. */
export const RRF_K = 60;
/**
 * Fuse ranked lists with reciprocal rank fusion.
 *
 * `score(d) = Σ_channels 1 / (k + rank_channel(d))`. Ranks are 1-based, so the
 * first item of each channel contributes most. Candidates keep their best raw
 * score for thresholding and the channel names for diagnostics.
 * @param channels - ranked lists in priority order.
 * @param k - rank constant; larger values flatten the difference between ranks.
 * @returns candidates ordered by fused score, then by id for determinism.
 */
export function reciprocalRankFusion(channels, k = RRF_K) {
    const fused = new Map();
    for (const channel of channels) {
        const seen = new Set();
        channel.items.forEach((candidate, index) => {
            if (seen.has(candidate.id))
                return;
            seen.add(candidate.id);
            const contribution = 1 / (k + index + 1);
            const entry = fused.get(candidate.id);
            if (entry === undefined) {
                fused.set(candidate.id, { rrf: contribution, best: candidate.score, channels: [channel.name] });
                return;
            }
            entry.rrf += contribution;
            entry.best = Math.max(entry.best, candidate.score);
            entry.channels.push(channel.name);
        });
    }
    return [...fused.entries()]
        .map(([id, entry]) => ({ id, rrf: entry.rrf, best: entry.best, channels: entry.channels }))
        .sort((left, right) => right.rrf - left.rrf || left.id.localeCompare(right.id));
}
/**
 * Deterministic ordering for equally fused candidates: importance, then most
 * recently updated, then the most specific scope, then the record id.
 * @param left - first record.
 * @param right - second record.
 * @returns negative when `left` should come first.
 */
export function compareOrderable(left, right) {
    if (left.importance !== right.importance)
        return right.importance - left.importance;
    const leftTime = Date.parse(left.updatedAt);
    const rightTime = Date.parse(right.updatedAt);
    if (leftTime !== rightTime)
        return rightTime - leftTime;
    if (left.specificity !== right.specificity)
        return right.specificity - left.specificity;
    return left.id.localeCompare(right.id);
}
/**
 * Jaccard similarity of two token sets, used for near-duplicate warnings.
 * @param left - first feature set.
 * @param right - second feature set.
 * @returns similarity in `[0, 1]`; 0 when either side is empty.
 */
export function jaccard(left, right) {
    if (left.size === 0 || right.size === 0)
        return 0;
    let intersection = 0;
    const [small, large] = left.size <= right.size ? [left, right] : [right, left];
    for (const token of small) {
        if (large.has(token))
            intersection += 1;
    }
    return intersection / (left.size + right.size - intersection);
}
