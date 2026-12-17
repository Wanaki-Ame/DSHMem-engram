/**
 * Rendering of the memory block that enters a request. Everything here is
 * presentation: fixed fields, single-line bodies, and a header that cannot be
 * confused with record content.
 *
 * Two caps matter. An automatic snapshot keeps lines short because it competes
 * with the user's real request; an explicit `memory_recall` may show more of the
 * body because the caller asked for it. Truncation always ends in an ellipsis so
 * the model never mistakes a cut-off statement for a complete one.
 *
 * Every record is rendered twice: the full line, and a one-line stub that keeps
 * the identity prefix (`scope · kind · id@rev`) plus a short preview. When the
 * budget cannot hold the full line, the packer falls back to the stub, so a hit
 * that does not fit is still discoverable and can be read again by id.
 *
 * Records may arrive as ordered layers. A layered block lets the caller pin a
 * small "stable profile" layer to a fixed allowance while the ranked layer
 * automatically receives the remainder — the block is still one message and one
 * hard budget.
 * @module dshmem/context/block
 */
import { clampCodePoints } from '../memory/record.js';
import { packLayers } from '../search/budget.js';
/** Longest body rendered in an automatic injection, in code points. */
export const MAX_INJECTED_CONTENT = 280;
/** Longest body rendered by an explicit `memory_recall`, in code points. */
export const MAX_RECALLED_CONTENT = 1600;
/** Longest body kept in a fallback stub, in code points. */
export const DEFAULT_STUB_CHARS = 40;
const ELLIPSIS = '…';
/**
 * Make a stored body safe for a single-line fixed-field block: collapse
 * whitespace, drop control characters, and bound the length. Removing line
 * breaks is what prevents a record from forging its own source prefix. Unicode
 * normalization is deliberately absent: the stored text is what the user wrote.
 * @param content - stored body.
 * @param maxChars - code points allowed before truncation.
 * @returns one printable line, ellipsized when truncated.
 */
export function sanitizeLine(content, maxChars = MAX_INJECTED_CONTENT) {
    const collapsed = content
        // eslint-disable-next-line no-control-regex -- control characters must be removed from model-facing text
        .replace(/[\u0000-\u001f\u007f]+/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim();
    if ([...collapsed].length <= maxChars)
        return collapsed;
    return `${clampCodePoints(collapsed, Math.max(0, maxChars - 1))}${ELLIPSIS}`;
}
/**
 * Render one record as `[scope · kind · id@rev] body`.
 * @param record - record to render.
 * @param maxChars - code points allowed for the body.
 * @param showDates - prefix the line with the record date.
 * @returns the line, without a trailing newline.
 */
export function renderRecordLine(record, maxChars = MAX_INJECTED_CONTENT, showDates = false) {
    const date = showDates ? ` · ${record.updatedAt.slice(0, 10)}` : '';
    return `[${record.scope} · ${record.kind} · ${record.id}@${record.rev}${date}] ${sanitizeLine(record.content, maxChars)}`;
}
/**
 * Render the degraded form of a record: same identity prefix, a short preview,
 * and an explicit note that the body was shortened. The note is what keeps a
 * stub from being mistaken for a complete memory.
 * @param record - record to render.
 * @param stubChars - code points allowed for the preview.
 * @param showDates - prefix the line with the record date.
 * @returns the stub line, without a trailing newline.
 */
export function renderRecordStub(record, stubChars = DEFAULT_STUB_CHARS, showDates = false) {
    const date = showDates ? ` · ${record.updatedAt.slice(0, 10)}` : '';
    const preview = sanitizeLine(record.content, Math.max(8, stubChars));
    const shortened = [...record.content].length > Math.max(8, stubChars);
    return `[${record.scope} · ${record.kind} · ${record.id}@${record.rev}${date}] ${preview}${shortened ? ELLIPSIS : ''}`;
}
/** Default disclosure line; the count is computed from what the packer dropped. */
export function defaultTruncationFooter(dropped) {
    return `（另有 ${dropped} 条相关记忆未展示，可用 memory_recall 按需读取）`;
}
/**
 * Render and pack ordered record layers into one block.
 * @param header - fixed header line, for example `【记忆参考】`.
 * @param layers - ordered layers, each with its own records and allowance.
 * @param budget - token budget for the whole block.
 * @param estimator - token estimator.
 * @param maxChars - default body cap per record.
 * @param showDates - prefix each line with the record date for temporal questions.
 * @param options - optional stub, disclosure, and decay policies.
 * @returns the packed block, per-layer ids, and the flat id lists.
 */
export function renderMemoryLayers(header, layers, budget, estimator, maxChars = MAX_INJECTED_CONTENT, showDates = false, options = {}) {
    const stubChars = options.stubChars ?? DEFAULT_STUB_CHARS;
    const packLayersInput = layers.map(layer => ({
        ...layer.extraTokens === undefined ? {} : { extraTokens: layer.extraTokens },
        ...layer.firstItemRatio === undefined ? {} : { firstItemRatio: layer.firstItemRatio },
        candidates: layer.records.map((record, index) => {
            const firstMaxChars = layer.firstMaxChars ?? 0;
            const bodyChars = index === 0 && firstMaxChars > 0 ? Math.max(maxChars, firstMaxChars) : maxChars;
            const score = options.scores?.get(record.id);
            const candidate = {
                text: renderRecordLine(record, bodyChars, showDates),
                ...stubChars > 0 ? { stub: renderRecordStub(record, stubChars, showDates) } : {},
                ...score === undefined ? {} : { score },
            };
            return candidate;
        }),
    }));
    const packed = packLayers(header, packLayersInput, budget, estimator, {
        perItemRatio: options.perItemRatio ?? 1,
        firstItemRatio: options.firstItemRatio ?? 1,
        scoreDecay: options.scoreDecay ?? 0,
        disclose: options.disclose ?? false,
        footer: options.footer ?? defaultTruncationFooter,
    });
    const layerIds = packed.layers.map((layer, index) => {
        const records = layers[index]?.records ?? [];
        return {
            ids: layer.acceptedIndexes.map(position => records[position]?.id).filter((id) => id !== undefined),
            stubbedIds: layer.stubbedIndexes.map(position => records[position]?.id).filter((id) => id !== undefined),
        };
    });
    return {
        ...packed,
        ids: layerIds.flatMap(layer => layer.ids),
        stubbedIds: layerIds.flatMap(layer => layer.stubbedIds),
        layerIds,
    };
}
/**
 * Render and pack one flat record list.
 * @param header - fixed header line, for example `【记忆参考】`.
 * @param records - candidate records, best first.
 * @param budget - token budget for the whole block.
 * @param estimator - token estimator.
 * @param maxChars - body cap per record; injection and explicit recall differ.
 * @param showDates - prefix each line with the record date for temporal questions.
 * @param firstMaxChars - larger body cap allowed for the first record.
 * @param options - optional stub, disclosure, and decay policies.
 * @returns the packed block and the represented ids.
 */
export function renderMemoryBlock(header, records, budget, estimator, maxChars = MAX_INJECTED_CONTENT, showDates = false, firstMaxChars = 0, options = {}) {
    return renderMemoryLayers(header, [{ records, firstMaxChars }], budget, estimator, maxChars, showDates, options);
}
