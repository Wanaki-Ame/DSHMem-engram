/**
 * Host wiring: tool registration, the pre-step injection, lifecycle cleanup,
 * repeated-failure observation, and the turn-ending distillation hand-off. All
 * per-session state lives here and dies with the session.
 * @module dshmem/host/runtime
 */
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { fingerprintOf } from '../memory/record.js';
import { parseExplicitCapture } from './capture.js';
import { createMemoryTools } from '../tools/definitions.js';
import { findUserInput, planInjection, textOfContent } from './prestep.js';
/** Largest number of remembered input ids per session. */
const MAX_DELIVERED_INPUTS = 64;
/** Owns every hook and tool registration of one plugin activation. */
export class MemoryRuntime {
    options;
    sessions = new Map();
    activeSessions = new Set();
    disposed = false;
    /** @param options - context, configuration, service, audit, and optional distiller. */
    constructor(options) {
        this.options = options;
    }
    /** Register the memory and task continuity tools. */
    registerTools() {
        const tools = createMemoryTools({
            service: this.options.service,
            resolver: this.options.resolver,
            config: this.options.config,
            audit: this.options.audit,
        });
        for (const tool of tools)
            this.options.ctx.tools.register(tool);
    }
    /** Install every lifecycle listener. */
    installHooks() {
        const { ctx } = this.options;
        ctx.on('agent/pre-step', async (payload, next) => {
            const decision = await next();
            if (decision.kind === 'reject' || payload.signal.aborted)
                return decision;
            const state = this.stateFor(payload.agent.session.id);
            this.activeSessions.add(payload.agent.session.id);
            const userInput = findUserInput(decision.messages);
            if (userInput !== undefined) {
                state.userText = textOfContent(userInput.content);
                state.assistantText = '';
                state.turn = payload.turn;
            }
            const extra = [];
            if (userInput !== undefined && !state.deliveredInputs.has(userInput.id)) {
                // Evaluate automatic recall before saving an explicit capture so the
                // snapshot cannot echo the record this very step is about to add.
                // Both messages are appended together, with the confirmation last.
                if (this.options.config.autoRecall) {
                    try {
                        const plan = await planInjection({
                            messages: decision.messages,
                            identity: this.options.resolver.resolve(payload.agent),
                            service: this.options.service,
                            config: this.options.config,
                            delivered: state.deliveredInputs,
                            signal: payload.signal,
                        });
                        if (plan !== undefined) {
                            extra.push(createUserMessage({
                                content: [{ type: 'text', text: plan.text }],
                                source: {
                                    kind: 'dshmem',
                                    form: 'snapshot',
                                    sections: [{ name: 'dshmem', text: plan.text }],
                                    inputId: plan.inputId,
                                    view: plan.view,
                                },
                            }));
                            this.options.audit.record({
                                action: 'inject',
                                result: 'injected',
                                count: plan.records,
                                sessionId: payload.agent.session.id,
                                viewId: plan.viewId,
                            });
                        }
                    }
                    catch (error) {
                        // Recall is an enhancement: a failure must never block the step.
                        this.options.ctx.logger.warn(`dshmem: automatic recall skipped: ${describe(error)}`);
                    }
                }
                if (this.options.config.autoCaptureExplicit) {
                    const capture = parseExplicitCapture(state.userText);
                    if (capture !== undefined) {
                        try {
                            const identity = this.options.resolver.resolve(payload.agent);
                            const result = await this.options.service.remember(identity, {
                                content: capture.content,
                                kind: capture.kind,
                                source: 'user',
                                sessionId: identity.sessionId,
                                signal: payload.signal,
                            });
                            extra.push(createUserMessage({
                                content: [{
                                        type: 'text',
                                        text: `记忆插件已按你的明确请求保存该条记忆（${capture.kind}，${result.scope}，${result.id}@${result.rev}）。请在回复中简短确认。`,
                                    }],
                                source: {
                                    kind: 'dshmem',
                                    form: 'snapshot',
                                    sections: [{ name: 'dshmem', text: `已保存 ${capture.kind} 记忆 ${result.id}@${result.rev}（${result.scope}）` }],
                                    inputId: userInput.id,
                                },
                            }));
                        }
                        catch (error) {
                            // An explicit capture failure must not block the user's turn. The
                            // model can still save it through memory_remember if appropriate.
                            this.options.ctx.logger.warn(`dshmem: explicit memory capture failed: ${describe(error)}`);
                            extra.push(createUserMessage({
                                content: [{
                                        type: 'text',
                                        text: '记忆插件未能自动保存这条明确指令。请尝试调用 memory_remember，并在确认工具成功后再回复用户。',
                                    }],
                                source: {
                                    kind: 'dshmem',
                                    form: 'snapshot',
                                    sections: [{ name: 'dshmem', text: '显式记忆保存失败，需由工具重试' }],
                                    inputId: userInput.id,
                                },
                            }));
                        }
                    }
                }
            }
            if (extra.length === 0)
                return decision;
            return { ...decision, messages: [...decision.messages, ...extra] };
        }, { prepend: true });
        ctx.on('session/event', (session, event) => {
            this.activeSessions.add(session.id);
            this.observeSessionEvent(session, event);
        });
        ctx.on('agent/turn-stopping', ({ agent, turn }) => {
            const distiller = this.options.distiller;
            if (distiller === undefined)
                return;
            const state = this.sessions.get(agent.session.id);
            if (state === undefined || state.userText === '')
                return;
            distiller.submit({
                sessionId: agent.session.id,
                turn,
                userText: state.userText,
                identity: this.options.resolver.resolve(agent),
                ...state.assistantText === '' ? {} : { assistantText: state.assistantText },
            });
        });
        ctx.on('tools/result', (exec, result) => {
            this.observeToolResult(exec, result);
        });
        ctx.on('session/flush', async () => {
            await this.options.service.flush();
            await this.options.audit.flush();
        });
        ctx.on('session/disposed', (session) => {
            this.dropSession(session);
        });
    }
    /** Stop accepting work, wait for the distiller and the service, release the store. */
    async dispose() {
        if (this.disposed)
            return;
        this.disposed = true;
        this.sessions.clear();
        this.activeSessions.clear();
        await this.options.distiller?.close();
        await this.options.audit.flush();
        await this.options.service.close();
    }
    observeSessionEvent(session, event) {
        if (event.type === 'user/message') {
            const data = asRecord(event.data);
            const source = asRecord(data?.['source']);
            const kind = source?.['kind'];
            if (kind === 'dshmem') {
                const inputId = source?.['inputId'];
                if (typeof inputId === 'string' && inputId !== '') {
                    const state = this.stateFor(session.id);
                    state.deliveredInputs.add(inputId);
                    while (state.deliveredInputs.size > MAX_DELIVERED_INPUTS) {
                        const oldest = state.deliveredInputs.values().next();
                        if (oldest.done === true)
                            break;
                        state.deliveredInputs.delete(oldest.value);
                    }
                }
                return;
            }
            if (kind === 'user') {
                const state = this.stateFor(session.id);
                state.userText = textOfContent(asBlocks(data?.['content']));
                state.assistantText = '';
            }
            return;
        }
        if (event.type === 'assistant/message') {
            const data = asRecord(event.data);
            const message = asRecord(data?.['message']);
            const state = this.stateFor(session.id);
            state.assistantText = textOfContent(asBlocks(message?.['content']));
        }
    }
    /** Turn repeated identical tool failures into one advisory notice. */
    observeToolResult(exec, result) {
        const config = this.options.config;
        if (!config.observe.toolErrors || !result.isError)
            return;
        const agent = exec.agent;
        if (agent === undefined)
            return;
        const message = result.error?.message ?? textOfContent(asBlocks(result.content));
        if (message === '')
            return;
        const key = `${exec.name}|${fingerprintOf(message)}`;
        const state = this.stateFor(agent.session.id);
        if (state.noticed.has(key))
            return;
        const count = (state.errorCounts.get(key) ?? 0) + 1;
        state.errorCounts.set(key, count);
        if (count < config.observe.threshold)
            return;
        state.noticed.add(key);
        const text = `Tool "${exec.name}" failed ${count} times with the same error. `
            + 'If this taught you a rule that would help next time, save it with memory_remember (kind "lesson").';
        try {
            agent.inject?.(createUserMessage({
                content: [{ type: 'text', text }],
                source: { kind: 'dshmem-observer', form: 'notice', summary: `repeated ${exec.name} failure` },
            }));
            this.options.audit.record({ action: 'inject', result: 'observed-error', sessionId: agent.session.id });
        }
        catch (error) {
            this.options.ctx.logger.warn(`dshmem: repeated-failure notice skipped: ${describe(error)}`);
        }
    }
    stateFor(sessionId) {
        let state = this.sessions.get(sessionId);
        if (state === undefined) {
            state = { deliveredInputs: new Set(), userText: '', assistantText: '', errorCounts: new Map(), noticed: new Set() };
            this.sessions.set(sessionId, state);
        }
        return state;
    }
    dropSession(session) {
        this.sessions.delete(session.id);
        this.activeSessions.delete(session.id);
        const removed = this.options.service.forgetSession(session.id);
        if (removed > 0)
            this.options.ctx.logger.debug?.(`dshmem: cleared ${removed} session memories`);
    }
    /**
     * Whether a session may still receive distilled records.
     * @param sessionId - session under consideration.
     * @returns true while the session is known and has not been disposed.
     */
    isSessionActive(sessionId) {
        return !this.disposed && this.activeSessions.has(sessionId);
    }
}
/** Narrow an unknown value to a record. */
function asRecord(value) {
    return typeof value === 'object' && value !== null ? value : undefined;
}
/** Narrow an unknown value to content blocks. */
function asBlocks(value) {
    return Array.isArray(value) ? value : undefined;
}
/** Short error description for a log line. */
function describe(error) {
    return error instanceof Error ? error.message : String(error);
}
