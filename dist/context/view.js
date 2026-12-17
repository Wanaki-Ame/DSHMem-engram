/**
 * The context view: one immutable description of what a recall or an
 * automatic injection actually put in front of the model.
 *
 * The plugin keeps its own single store, so a view here is not a multi-source
 * composition — it is an auditable envelope around one compiled block. It
 * answers four questions without re-deriving anything at call time:
 *
 * - which budget was applied, and by which estimator;
 * - which layers contributed (`profile`, `recall`) and how many records each;
 * - what was dropped, stubbed, or degraded on the way;
 * - which exact records (id and revision) the block refers to.
 *
 * `id` is a digest of those inputs plus the rendered text, so two runs of the
 * same query against the same store and policy produce the same id, and any
 * change — a revision, a budget, a dropped record — produces a different one.
 * That is what makes the view usable as a dedupe key, an audit id, and a
 * regression-test fixture at once.
 * @module dshmem/context/view
 */
import { createHash } from 'node:crypto';
/** Digest helper: stable JSON of the fields that define a view. */
function digestOf(input) {
    const payload = JSON.stringify({
        v: 1,
        kind: input.kind,
        query: input.query,
        limit: input.limit,
        used: input.used,
        estimator: input.estimator,
        layers: input.layers.map(layer => [layer.name, layer.records]),
        diagnostics: input.diagnostics.map(diagnostic => diagnostic.code),
        dropped: input.dropped,
        stubbed: input.stubbed,
        refs: input.refs,
        text: input.text,
    });
    return createHash('sha256').update(payload, 'utf8').digest('hex').slice(0, 12);
}
/**
 * Build the immutable view envelope for one compiled block.
 * @param input - what was selected, priced, dropped, and rendered.
 * @returns a frozen view with a stable id.
 */
export function createMemoryView(input) {
    return Object.freeze({
        id: `view:${digestOf(input)}`,
        kind: input.kind,
        budget: Object.freeze({ limit: input.limit, used: input.used, estimator: input.estimator }),
        layers: Object.freeze(input.layers.map(layer => Object.freeze({ ...layer }))),
        diagnostics: Object.freeze(input.diagnostics.map(diagnostic => Object.freeze({ ...diagnostic }))),
        dropped: input.dropped,
        stubbed: input.stubbed,
    });
}
/**
 * Serialize one diagnostic without leaking record bodies. Kept in this module so
 * call sites cannot drift in wording.
 * @param code - documented code.
 * @param message - short, body-free explanation.
 * @returns the diagnostic.
 */
export function viewDiagnostic(code, message) {
    return { code, message };
}
