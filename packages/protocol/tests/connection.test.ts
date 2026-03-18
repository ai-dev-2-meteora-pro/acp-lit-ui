import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AcpConnection } from '../src/connection.js';
import { MockWsServer, MockWebSocket } from './helpers/mock-ws.js';

describe('AcpConnection', () => {
  let server: MockWsServer;

  beforeEach(() => {
    server = new MockWsServer();
  });

  function makeConnection(overrides?: Partial<ConstructorParameters<typeof AcpConnection>[0]>) {
    return new AcpConnection({
      url: 'ws://mock',
      requestTimeoutMs: 1000,
      reconnectDelayMs: 50,
      reconnectBackoffFactor: 2,
      maxReconnectDelayMs: 500,
      createWebSocket: () => server.createClient() as unknown as WebSocket,
      ...overrides,
    });
  }

  // ── connect/disconnect state transitions ────────────────────────────────────

  it('transitions connecting → connected on socket open', async () => {
    const conn = makeConnection();
    const states: string[] = [];
    conn.addEventListener('connection:state', (ev) => {
      states.push((ev as CustomEvent<{ state: string }>).detail.state);
    });

    conn.connect();
    expect(conn.state).toBe('connecting');

    await server.waitForConnection();
    // State should now be connected
    expect(conn.state).toBe('connected');
    expect(states).toContain('connecting');
    expect(states).toContain('connected');
  });

  it('stays disconnected when already connected (no double-connect)', async () => {
    const conn = makeConnection();
    conn.connect();
    await server.waitForConnection();
    const statesBefore = conn.state;
    conn.connect(); // should no-op
    expect(conn.state).toBe(statesBefore);
  });

  it('transitions connected → disconnected on disconnect()', async () => {
    const conn = makeConnection();
    conn.connect();
    await server.waitForConnection();
    conn.disconnect();
    expect(conn.state).toBe('disconnected');
  });

  // ── request/response matching ───────────────────────────────────────────────

  it('sends request and resolves with response', async () => {
    const conn = makeConnection();
    conn.connect();
    const serverConn = await server.waitForConnection();

    const resultPromise = conn.request<{ pong: boolean }>('ping', { n: 1 });

    const raw = await serverConn.nextMessage();
    const req = JSON.parse(raw);
    expect(req.method).toBe('ping');
    expect(req.jsonrpc).toBe('2.0');
    expect(typeof req.id).toBe('number');

    // Send response
    serverConn.send({ jsonrpc: '2.0', id: req.id, result: { pong: true } });

    const result = await resultPromise;
    expect(result.pong).toBe(true);
  });

  it('rejects on error response', async () => {
    const conn = makeConnection();
    conn.connect();
    const serverConn = await server.waitForConnection();

    const resultPromise = conn.request('fail');
    const raw = await serverConn.nextMessage();
    const req = JSON.parse(raw);

    serverConn.send({
      jsonrpc: '2.0',
      id: req.id,
      error: { code: -32601, message: 'Method not found' },
    });

    await expect(resultPromise).rejects.toThrow('Method not found');
  });

  it('times out requests after requestTimeoutMs', async () => {
    const conn = makeConnection({ requestTimeoutMs: 50 });
    conn.connect();
    await server.waitForConnection();

    const resultPromise = conn.request('slow');
    await expect(resultPromise).rejects.toThrow(/timeout/i);
  });

  it('rejects pending requests on disconnect', async () => {
    const conn = makeConnection();
    conn.connect();
    await server.waitForConnection();

    const p = conn.request('pending');
    conn.disconnect();
    await expect(p).rejects.toBeDefined();
  });

  // ── notifications ───────────────────────────────────────────────────────────

  it('dispatches incoming notifications to handler', async () => {
    const conn = makeConnection();
    conn.connect();
    const serverConn = await server.waitForConnection();

    const notifications: Array<{ method: string; params: unknown }> = [];
    conn.onNotification((method, params) => {
      notifications.push({ method, params });
    });

    serverConn.send({ jsonrpc: '2.0', method: 'message/chunk', params: { text: 'hello' } });

    // Allow microtask to process
    await new Promise<void>((r) => setTimeout(r, 10));
    expect(notifications).toHaveLength(1);
    expect(notifications[0].method).toBe('message/chunk');
  });

  it('buffers notifications for replay', async () => {
    const conn = makeConnection();
    conn.connect();
    const serverConn = await server.waitForConnection();

    serverConn.send({ jsonrpc: '2.0', method: 'turn/done', params: {} });
    await new Promise<void>((r) => setTimeout(r, 10));

    expect(conn.buffer.size).toBe(1);
    const drained = conn.buffer.drain();
    expect(drained).toHaveLength(1);
    expect(drained[0].method).toBe('turn/done');
  });

  // ── reconnect ───────────────────────────────────────────────────────────────

  it('reconnects with exponential backoff on unexpected close', async () => {
    const conn = makeConnection({
      reconnectDelayMs: 20,
      reconnectBackoffFactor: 2,
      maxReconnectAttempts: 3,
    });

    conn.connect();
    const serverConn1 = await server.waitForConnection();
    expect(conn.state).toBe('connected');

    // Server closes unexpectedly
    serverConn1.close(1006, 'Abnormal');
    // Should transition to reconnecting
    await new Promise<void>((r) => setTimeout(r, 10));
    expect(conn.state).toBe('reconnecting');

    // Second connection should arrive
    const serverConn2 = await server.waitForConnection();
    expect(conn.state).toBe('connected');
    conn.disconnect();
  });

  it('stops reconnecting after maxReconnectAttempts', async () => {
    // After the initial connection, all subsequent connections immediately fail
    // (simulate a server that stays down after first disconnect)
    let connectionCount = 0;
    const initialServer = new MockWsServer();

    const conn = new AcpConnection({
      url: 'ws://mock',
      reconnectDelayMs: 10,
      reconnectBackoffFactor: 1,
      maxReconnectAttempts: 2,
      createWebSocket: () => {
        connectionCount++;
        if (connectionCount === 1) {
          // First connection succeeds
          return initialServer.createClient() as unknown as WebSocket;
        }
        // All subsequent attempts: immediately close (server unavailable)
        const client = new MockWebSocket('ws://mock');
        Promise.resolve().then(() => client._triggerClose(1006, 'Server unavailable'));
        return client as unknown as WebSocket;
      },
    });

    conn.connect();
    // Accept and close the first (successful) connection
    const c = await initialServer.waitForConnection();
    c.close(1006, 'Disconnected');

    // Wait for maxReconnectAttempts (2) × delay (10ms) + buffer
    await new Promise<void>((r) => setTimeout(r, 200));
    expect(conn.state).toBe('disconnected');
  });
});
