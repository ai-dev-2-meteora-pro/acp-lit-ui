// ─────────────────────────────────────────────────────────────────────────────
// Ring buffer for ACP notifications — stores notifications during disconnection
// so they can be replayed / drained on reconnect
// ─────────────────────────────────────────────────────────────────────────────

export interface BufferedNotification {
  method: string;
  params: unknown;
  timestamp: number;
}

export interface NotificationBufferOptions {
  /** Maximum number of entries to keep. Oldest entries are dropped when full. */
  capacity?: number;
  /** Time-to-live in milliseconds. Entries older than this are discarded on drain. */
  ttlMs?: number;
}

export class NotificationBuffer {
  private readonly capacity: number;
  private readonly ttlMs: number;
  private buffer: BufferedNotification[] = [];

  constructor(options: NotificationBufferOptions = {}) {
    this.capacity = options.capacity ?? 512;
    this.ttlMs = options.ttlMs ?? 60_000;
  }

  /** Push a notification into the ring buffer. Drops oldest if at capacity. */
  push(method: string, params: unknown): void {
    if (this.buffer.length >= this.capacity) {
      this.buffer.shift();
    }
    this.buffer.push({ method, params, timestamp: Date.now() });
  }

  /**
   * Drain all buffered notifications that are still within TTL.
   * Clears the buffer and returns valid entries in insertion order.
   */
  drain(): BufferedNotification[] {
    const now = Date.now();
    const valid = this.buffer.filter((n) => now - n.timestamp <= this.ttlMs);
    this.buffer = [];
    return valid;
  }

  /** Remove all entries without returning them. */
  clear(): void {
    this.buffer = [];
  }

  get size(): number {
    return this.buffer.length;
  }

  /** Peek at all buffered items (without clearing). */
  peek(): ReadonlyArray<BufferedNotification> {
    return this.buffer;
  }
}
