/** Ring buffer for ACP notifications — stores recent items with TTL */

export interface BufferItem<T> {
  data: T;
  timestamp: number;
}

export class NotificationBuffer<T> {
  private items: (BufferItem<T> | undefined)[];
  private head = 0;
  private count = 0;

  constructor(
    private capacity: number = 1000,
    private ttlMs: number = 5 * 60 * 1000,
  ) {
    this.items = new Array(capacity);
  }

  push(data: T): void {
    this.items[this.head] = { data, timestamp: Date.now() };
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  drain(): T[] {
    const now = Date.now();
    const result: T[] = [];
    const start = (this.head - this.count + this.capacity) % this.capacity;

    for (let i = 0; i < this.count; i++) {
      const idx = (start + i) % this.capacity;
      const item = this.items[idx];
      if (item && now - item.timestamp < this.ttlMs) {
        result.push(item.data);
      }
      this.items[idx] = undefined;
    }

    this.count = 0;
    this.head = 0;
    return result;
  }

  get size(): number {
    return this.count;
  }

  clear(): void {
    this.items = new Array(this.capacity);
    this.head = 0;
    this.count = 0;
  }
}
