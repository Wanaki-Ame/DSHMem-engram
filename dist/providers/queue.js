/**
 * Bounded background queue for optional work. Enqueue is synchronous and never
 * rejects, so an agent turn-ending hook cannot be blocked or failed by a slow
 * provider; a full queue simply drops the item and counts it.
 * @module dshmem/providers/queue
 */
/** Drop-in background queue with a hard pending bound. */
export class BoundedTaskQueue {
    options;
    pending = [];
    running = new Set();
    closed = false;
    dropped = 0;
    /**
     * @param options - bounds and diagnostics sink.
     */
    constructor(options) {
        this.options = options;
    }
    /** Items currently waiting for a slot. */
    get pendingCount() {
        return this.pending.length;
    }
    /** Items dropped because the queue was full or closed. */
    get droppedCount() {
        return this.dropped;
    }
    /**
     * Submit one task.
     * @param task - work to run when a slot frees up.
     * @returns whether the task was accepted.
     */
    enqueue(task) {
        if (this.closed || this.pending.length >= this.options.maxPending) {
            this.dropped += 1;
            return false;
        }
        this.pending.push(task);
        this.pump();
        return true;
    }
    /**
     * Stop accepting work and wait for started tasks.
     * @returns resolution after every running task settles.
     */
    async close() {
        this.closed = true;
        this.pending.length = 0;
        await Promise.allSettled([...this.running]);
    }
    pump() {
        while (!this.closed && this.running.size < this.options.concurrency && this.pending.length > 0) {
            const task = this.pending.shift();
            if (task === undefined)
                return;
            const run = task()
                .catch((error) => {
                this.options.warn?.(`dshmem: background task failed: ${error instanceof Error ? error.message : String(error)}`);
            })
                .finally(() => {
                this.running.delete(run);
                this.pump();
            });
            this.running.add(run);
        }
    }
}
