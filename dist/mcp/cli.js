#!/usr/bin/env node
/**
 * `engram-mcp` entrypoint: run Engram as a standalone MCP server over stdio.
 * @module dshmem/mcp/cli
 */
import { McpUsageError, mcpUsage, resolveMcpOptions } from './options.js';
import { createEngramMcpRuntime, engramPackageVersion } from './runtime.js';
import { startStdioSession } from './stdio.js';
async function main() {
    let options;
    try {
        options = resolveMcpOptions(process.argv.slice(2));
    }
    catch (error) {
        if (error instanceof McpUsageError) {
            process.stderr.write(`engram-mcp: ${error.message}\n\n${mcpUsage()}\n`);
            process.exitCode = 2;
            return;
        }
        throw error;
    }
    if (options.help) {
        process.stdout.write(`${mcpUsage()}\n`);
        return;
    }
    if (options.version) {
        process.stdout.write(`${engramPackageVersion()}\n`);
        return;
    }
    const warn = (message) => { process.stderr.write(`${message}\n`); };
    let runtime;
    try {
        runtime = await createEngramMcpRuntime({
            config: options.config,
            cwd: options.cwd,
            sessionId: options.sessionId,
            warn,
        });
    }
    catch (error) {
        process.stderr.write(`engram-mcp: ${error instanceof Error ? error.message : String(error)}\n`);
        process.exitCode = 1;
        return;
    }
    const session = startStdioSession(runtime.server, { warn });
    let closing = false;
    const shutdown = async (code, force = false) => {
        if (closing)
            return;
        closing = true;
        session.close();
        try {
            await runtime.close();
        }
        catch (error) {
            warn(`engram-mcp: shutdown failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        if (force) {
            process.exit(code);
        }
        process.exitCode = code;
    };
    process.once('SIGINT', () => { void shutdown(130, true); });
    process.once('SIGTERM', () => { void shutdown(0, true); });
    await session.done;
    await shutdown(0);
}
main().catch((error) => {
    process.stderr.write(`engram-mcp: fatal: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
    process.exitCode = 1;
});
