/**
 * Newline-delimited JSON-RPC transport for MCP over stdio. Standard output is
 * reserved for protocol messages; diagnostics go through `warn` (stderr).
 * @module dshmem/mcp/stdio
 */
/**
 * Serve one MCP connection over newline-delimited JSON.
 * @param server - protocol server to dispatch messages to.
 * @param options - streams and diagnostics override (defaults: process stdio).
 */
export function startStdioSession(server, options = {}) {
    const input = options.input ?? process.stdin;
    const output = options.output ?? process.stdout;
    const warn = options.warn ?? ((message) => { process.stderr.write(`${message}\n`); });
    let buffer = '';
    let inputEnded = false;
    let finished = false;
    let resolveDone = () => { };
    const done = new Promise(resolve => { resolveDone = resolve; });
    const pending = new Set();
    const finish = () => {
        if (finished)
            return;
        finished = true;
        input.off('data', onData);
        input.off('end', onEnd);
        input.off('close', onEnd);
        input.off('error', onError);
        output.off('error', onOutputError);
        if (typeof input.pause === 'function')
            input.pause();
        resolveDone();
    };
    const checkFinished = () => {
        if (inputEnded && pending.size === 0)
            finish();
    };
    const writeResponse = (response) => new Promise(resolve => {
        if (finished) {
            resolve();
            return;
        }
        const line = `${JSON.stringify(response)}\n`;
        try {
            output.write(line, (error) => {
                if (error !== undefined && error !== null) {
                    warn(`dshmem mcp: cannot write response: ${error.message}`);
                    finish();
                }
                resolve();
            });
        }
        catch (error) {
            warn(`dshmem mcp: cannot write response: ${error instanceof Error ? error.message : String(error)}`);
            finish();
            resolve();
        }
    });
    const dispatchLine = (line) => {
        const task = (async () => {
            const response = await server.handleLine(line);
            if (response !== undefined)
                await writeResponse(response);
        })().catch((error) => {
            warn(`dshmem mcp: request handling failed: ${error instanceof Error ? error.message : String(error)}`);
        }).finally(() => {
            pending.delete(task);
            checkFinished();
        });
        pending.add(task);
    };
    const onData = (chunk) => {
        buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
        let newline = buffer.indexOf('\n');
        while (newline >= 0) {
            const line = buffer.slice(0, newline).replace(/\r$/u, '');
            buffer = buffer.slice(newline + 1);
            if (line.trim() !== '')
                dispatchLine(line);
            newline = buffer.indexOf('\n');
        }
    };
    const onEnd = () => {
        if (inputEnded)
            return;
        inputEnded = true;
        const tail = buffer.replace(/\r$/u, '').trim();
        buffer = '';
        if (tail !== '')
            dispatchLine(tail);
        checkFinished();
    };
    const onError = (error) => {
        warn(`dshmem mcp: input stream error: ${error.message}`);
        finish();
    };
    const onOutputError = (error) => {
        if (!finished)
            warn(`dshmem mcp: output stream error: ${error.message}`);
        finish();
    };
    input.setEncoding?.('utf8');
    input.on('data', onData);
    input.on('end', onEnd);
    input.on('close', onEnd);
    input.on('error', onError);
    output.on('error', onOutputError);
    return {
        done,
        close() {
            server.abortPending();
            finish();
        },
    };
}
