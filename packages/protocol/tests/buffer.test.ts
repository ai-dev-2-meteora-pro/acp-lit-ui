import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NotificationBuffer } from '../src/buffer.js';

describe('NotificationBuffer', () => {
  it('stores and drains notifications in order', () => {
    const buf = new NotificationBuffer();
    buf.push('turn/done', { sessionId: 'a' });
    buf.push('message/chunk', { text: 'hi' });

    const drained = buf.drain();
    expect(drained).toHaveLength(2);
    expect(drained[0].method).toBe('turn/done');
    expect(drained[1].method).toBe('message/chunk');
    expect(buf.size).toBe(0);
  });

  it('discards oldest entries when over capacity (ring buffer)', () => {
    const buf = new NotificationBuffer({ capacity: 3 });
    buf.push('a', {});
    buf.push('b', {});
    buf.push('c', {});
    buf.push('d', {}); // should evict 'a'

    const drained = buf.drain();
    expect(drained).toHaveLength(3);
    expect(drained.map((n) => n.method)).toEqual(['b', 'c', 'd']);
  });

  it('discards expired entries on drain (TTL)', async () => {
    const buf = new NotificationBuffer({ ttlMs: 10 });
    buf.push('old', {});
    await new Promise<void>((r) => setTimeout(r, 20));
    buf.push('new', {});

    const drained = buf.drain();
    expect(drained).toHaveLength(1);
    expect(drained[0].method).toBe('new');
  });

  it('clear() removes all entries', () => {
    const buf = new NotificationBuffer();
    buf.push('x', {});
    buf.push('y', {});
    buf.clear();
    expect(buf.size).toBe(0);
    expect(buf.drain()).toHaveLength(0);
  });

  it('peek() returns entries without clearing', () => {
    const buf = new NotificationBuffer();
    buf.push('a', { v: 1 });
    const peeked = buf.peek();
    expect(peeked).toHaveLength(1);
    expect(buf.size).toBe(1);
  });

  it('handles empty buffer drain gracefully', () => {
    const buf = new NotificationBuffer();
    expect(buf.drain()).toEqual([]);
  });
});
