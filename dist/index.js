/**
 * DSHMem plugin entry: resolve configuration, open the record store, build the
 * memory service, register the memory tools, install the hooks, and release
 * everything when the plugin unloads.
 * @module dshmem
 */
import { resolveConfig } from './config.js';
import { AuditLog } from './governance/audit.js';
import { createEstimator } from './search/budget.js';
import { MemoryService } from './memory/service.js';
import { openRecordStore } from './storage/open-store.js';
import { IdentityResolver } from './host/identity.js';
import { MemoryRuntime } from './host/runtime.js';
import { registerMemoryRpc } from './host/rpc.js';
import { registerCaptureGuidance } from './host/capture-guidance.js';
import { ProviderLoader } from './providers/loader.js';
import { buildVectorChannels } from './providers/vector-setup.js';
import { Distiller } from './providers/distill.js';
export { Config } from './config-schema.js';
/**
 * Cordis plugin name used by loader diagnostics and by the settings namespace.
 * It intentionally stays `dshmem` after the 0.3.0 rename: the browser half, the
 * profile entry id, and the storage domain all key on this identity, so changing
 * it would orphan saved settings. The package is published as `dsh-engram`.
 */
export const name = 'dshmem';
/** The tools registry is the one service this plugin cannot work without. */
export const inject = ['tools'];
/**
 * Activate the plugin.
 *
 * Activation order follows the implementation plan: validate configuration,
 * open the store, load persisted records, then register tools and hooks. A
 * store failure rejects activation with a path in the message instead of
 * serving a half-working memory.
 * @param ctx - plugin context.
 * @param raw - configuration supplied by the profile patch.
 * @returns when tools and hooks are installed.
 */
export async function apply(ctx, raw) {
    const config = resolveConfig(raw);
    if (!config.enabled) {
        ctx.logger.info('dshmem: disabled by configuration; no tools or hooks registered');
        return;
    }
    const warn = (message) => {
        ctx.logger.warn(message);
    };
    const estimator = createEstimator(asHostMeter(ctx.get('tokenMeter')), config.tokenCalibration);
    const audit = new AuditLog({
        fileEnabled: config.audit.enabled && config.audit.path !== '',
        file: config.audit.path,
        maxEntries: config.audit.maxEntries,
        warn,
    });
    const store = await openRecordStore(ctx, config, warn);
    const loader = new ProviderLoader(warn);
    const { channels, vectorMode } = await buildVectorChannels(config, warn);
    const service = new MemoryService({
        store,
        config,
        audit,
        estimator,
        channels,
        warn,
    });
    await service.init();
    const resolver = new IdentityResolver({ projectId: config.projectId, warn });
    let runtime;
    let distiller;
    if (config.distill.enabled) {
        warn('dshmem: distillation is enabled; completed turn text may be sent to the configured provider');
        const provider = await loader.load(config.distill.provider, 'distillation', isDistillProvider);
        if (provider === undefined) {
            warn('dshmem: distillation is enabled but no provider loaded; turns are not distilled');
        }
        else {
            distiller = new Distiller({
                provider,
                service,
                config,
                audit,
                isSessionActive: (sessionId) => runtime?.isSessionActive(sessionId) ?? false,
                warn,
            });
        }
    }
    runtime = new MemoryRuntime({
        ctx,
        config,
        service,
        audit,
        resolver,
        ...distiller === undefined ? {} : { distiller },
    });
    runtime.registerTools();
    runtime.installHooks();
    registerMemoryRpc(ctx, service);
    registerCaptureGuidance(ctx, config);
    ctx.effect(() => () => runtime.dispose());
    ctx.logger.info(`dshmem: ready (store=${store.kind}, autoRecall=${config.autoRecall}, `
        + `vector=${vectorMode}, distill=${distiller === undefined ? 'off' : distiller.providerId})`);
}
/** Read the optional host token meter without failing when it is absent. */
function asHostMeter(value) {
    if (typeof value !== 'object' || value === null)
        return undefined;
    const candidate = value;
    return typeof candidate.estimateMessage === 'function' ? candidate : undefined;
}
/** Shape check for one distillation provider module. */
function isDistillProvider(value) {
    if (typeof value !== 'object' || value === null)
        return false;
    const candidate = value;
    return typeof candidate.id === 'string' && candidate.id !== '' && typeof candidate.extract === 'function';
}
