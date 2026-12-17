/**
 * Automatic recall decision. Pure apart from the memory service it queries: it
 * finds the fresh user input in an admitted step, asks for budget-trimmed
 * matches, and reports what to inject. The host message is created by the
 * caller, which keeps this module testable without a DSH runtime.
 * @module dshmem/host/prestep
 */
import { normalizeContent } from '../memory/record.js';
/**
 * Concatenate the text blocks of a message.
 * @param content - message content blocks.
 * @returns whitespace-normalized text.
 */
export function textOfContent(content) {
    if (content === undefined)
        return '';
    const parts = [];
    for (const block of content) {
        if (block.type === 'text' && 'text' in block && typeof block.text === 'string')
            parts.push(block.text);
    }
    return normalizeContent(parts.join('\n'));
}
/**
 * Find the newest genuine user input in a step's messages. Injected context,
 * tool results, and this plugin's own snapshots are skipped, so a tool loop
 * cannot re-trigger recall.
 * @param messages - messages admitted into the step.
 * @returns the user message, or `undefined` when the step carries no fresh input.
 */
export function findUserInput(messages) {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index];
        if (message === undefined)
            continue;
        if (message.role !== 'user')
            continue;
        if (message.source?.kind !== 'user')
            continue;
        return message;
    }
    return undefined;
}
/**
 * Decide whether this step gets a memory snapshot.
 * @param input - admitted messages, identity, service, configuration, and dedupe state.
 * @returns the injection plan, or `undefined` when nothing should be added.
 */
export async function planInjection(input) {
    const message = findUserInput(input.messages);
    if (message === undefined)
        return undefined;
    if (input.delivered.has(message.id))
        return undefined;
    const query = textOfContent(message.content);
    if ([...query].length < 2)
        return undefined;
    const result = await input.service.recall(input.identity, {
        query,
        topK: input.config.injectTopK,
        maxTokens: input.config.injectTokens,
        sessionWindow: input.config.sessionWindow,
        minScore: input.config.autoRecallMinScore,
        mode: 'inject',
        signal: input.signal,
        ...input.config.autoProfile ? { includeProfile: true, profileTopK: input.config.profileTopK } : {},
    });
    if (result.hits.length === 0 || result.text === '')
        return undefined;
    return {
        inputId: message.id,
        text: result.text,
        records: result.hits.length,
        tokens: result.usage.tokens,
        viewId: result.view.id,
        view: {
            id: result.view.id,
            limit: result.view.budget.limit,
            used: result.view.budget.used,
            estimator: result.view.budget.estimator,
            layers: result.view.layers.map(layer => ({ name: layer.name, records: layer.records })),
            diagnostics: result.view.diagnostics.map(diagnostic => diagnostic.code),
            dropped: result.view.dropped,
            stubbed: result.view.stubbed,
        },
    };
}
