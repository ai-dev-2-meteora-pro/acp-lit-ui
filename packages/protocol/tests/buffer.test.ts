import { describe, it, expect, vi } from 'vitest';
import { NotificationBuffer } from '../src/buffer.js';

describe('NotificationBuffer', () => {
  it('stores and drains items', () => {
    const buf = new NotificationBuffer<string>(10);
    buf.push('a');
    buf.push('b');
    buf.push('c');
    expect(buf.size).toBe(3);

    const drained = buf.drain();
    expect(drained).toEqual(['a', 'b', 'c']);
    expect(buf.size).toBe(0);
  });

  it('overwrites oldest items on overflow (ring buffer)', () => {
    const buf = new NotificationBuffer<number>(3);
    buf.push(1);
    buf.push(2);
    buf.push(3);
    buf.push(4); // overwrites 1

    expect(buf.size).toBe(3);
    const drained = buf.drain();
    expect(drained).toEqual([2, 3, 4]);
  });

  it('expires items by TTL', () => {
    vi.useFakeTimers();
    const buf = new NotificationBuffer<string>(10, 1000); // 1s TTL

    buf.push('old');
    vi.advanceTimersByTime(1500);
    buf.push('new');

    const drained = buf.drain();
    expect(drained).toEqual(['new']); // 'old' expired
    vi.useRealTimers();
  });

  it('clear resets the buffer', () => {
    const buf = new NotificationBuffer<string>(10);
    buf.push('a');
    buf.push('b');
    buf.clear();
    expect(buf.size).toBe(0);
    expect(buf.drain()).toEqual([]);
  });

  it('drain on empty buffer returns empty array', () => {
    const buf = new NotificationBuffer<string>(10);
    expect(buf.drain()).toEqual([]);
  });
});
