import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AcpConnection } from '../src/connection.js';
import { MockWebSocket, installMockWebSocket } from './helpers/mock-ws.js';

const originalWs = globalThis.WebSocket;

describe('AcpConnection', () => {
  beforeEach(() => {
    MockWebSocket.reset();
    installMockWebSocket();
    vi.useFakeTimers();
  });

  afterEach(() => {
    (globalThis as Record<string, unknown>).WebSocket = originalWs;
    vi.useRealTimers();
  });

  it('starts in disconnected state', () => {
    const conn = new AcpConnection({ url: 'ws://localhost:1234' });
    expect(conn.state).toBe('disconnected');
  });

  it('transitions to connecting then connected', () => {
    const conn = new AcpConnection({ url: 'ws://test', reconnect: false });
    const states: string[] = [];
    conn.on('state', (s: unknown) => states.push(s as string));

    conn.connect();
    expect(conn.state).toBe('connecting');

    const ws = MockWebSocket.nextInstance()!;
    ws.simulateOpen();
    expect(conn.state).toBe('connected');
    expect(states).toEqual(['connecting', 'connected']);
  });

  it('sends JSON-RPC request and resolves on response', async () => {
    const conn = new AcpConnection({ url: 'ws://test', reconnect: false });
    conn.connect();
    MockWebSocket.nextInstance()!.simulateOpen();

    const promise = conn.request('initialize', { foo: 'bar' });
    const ws = MockWebSocket.nextInstance()!;
    const sent = ws.lastSent()!;
    expect(sent.method).toBe('initialize');
    expect(sent.jsonrpc).toBe('2.0');

    ws.respondToLast({ protocolVersion: '0.1' });
    const result = await promise;
    expect(result).toEqual({ protocolVersion: '0.1' });
  });

  it('rejects request on error response', async () => {
    const conn = new AcpConnection({ url: 'ws://test', reconnect: false });
    conn.connect();
    MockWebSocket.nextInstance()!.simulateOpen();

    const promise = conn.request('bad');
    const ws = MockWebSocket.nextInstance()!;
    const sent = ws.lastSent()!;

    ws.simulateMessage(JSON.stringify({
      jsonrpc: '2.0',
      id: sent.id,
      error: { code: -32601, message: 'Method not found' },
    }));

    await expect(promise).rejects.toEqual({
      code: -32601,
      message: 'Method not found',
    });
  });

  it('rejects request on timeout', async () => {
    const conn = new AcpConnection({
      url: 'ws://test',
      reconnect: false,
      requestTimeout: 5000,
    });
    conn.connect();
    MockWebSocket.nextInstance()!.simulateOpen();

    const promise = conn.request('slow');
    vi.advanceTimersByTime(5001);

    await expect(promise).rejects.toThrow('timed out');
  });

  it('emits notifications', () => {
    const conn = new AcpConnection({ url: 'ws://test', reconnect: false });
    conn.connect();
    MockWebSocket.nextInstance()!.simulateOpen();

    const notifications: unknown[] = [];
    conn.on('notification', (n: unknown) => notifications.push(n));

    const ws = MockWebSocket.nextInstance()!;
    ws.simulateMessage(JSON.stringify({
      jsonrpc: '2.0',
      method: 'stream/chunk',
      params: { delta: { type: 'text', text: 'hi' } },
    }));

    expect(notifications).toHaveLength(1);
    expect((notifications[0] as Record<string, unknown>).method).toBe('stream/chunk');
  });

  it('disconnects intentionally without reconnect', () => {
    const conn = new AcpConnection({ url: 'ws://test', reconnect: true });
    conn.connect();
    MockWebSocket.nextInstance()!.simulateOpen();

    conn.disconnect();
    expect(conn.state).toBe('disconnected');
  });

  it('attempts reconnect on unintentional close', () => {
    const conn = new AcpConnection({
      url: 'ws://test',
      reconnect: true,
      reconnectBaseDelay: 100,
      maxReconnectAttempts: 3,
    });
    conn.connect();
    const ws1 = MockWebSocket.nextInstance()!;
    ws1.simulateOpen();

    // Simulate unintentional close
    ws1.simulateClose();
    expect(conn.state).toBe('error');

    // After delay, should reconnect
    vi.advanceTimersByTime(100);
    expect(MockWebSocket.instances).toHaveLength(2);
  });

  it('rejects all pending requests on close', async () => {
    const conn = new AcpConnection({ url: 'ws://test', reconnect: false });
    conn.connect();
    MockWebSocket.nextInstance()!.simulateOpen();

    const p1 = conn.request('a');
    const p2 = conn.request('b');

    MockWebSocket.nextInstance()!.simulateClose();

    await expect(p1).rejects.toThrow('Connection closed');
    await expect(p2).rejects.toThrow('Connection closed');
  });

  it('cannot send request when not connected', async () => {
    const conn = new AcpConnection({ url: 'ws://test', reconnect: false });
    await expect(conn.request('foo')).rejects.toThrow('Cannot send request');
  });
});
