import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AcpConnection } from '../src/connection.js';
import { AcpSession } from '../src/session.js';
import { MockWebSocket, installMockWebSocket } from './helpers/mock-ws.js';

const originalWs = globalThis.WebSocket;

function setupConnected() {
  const conn = new AcpConnection({ url: 'ws://test', reconnect: false });
  const session = new AcpSession(conn);
  conn.connect();
  const ws = MockWebSocket.nextInstance()!;
  ws.simulateOpen();
  return { conn, session, ws };
}

/** Helper: respond to next request automatically */
function autoRespond(ws: MockWebSocket, result: unknown) {
  // Wait a tick for the request to be sent
  setTimeout(() => ws.respondToLast(result), 0);
}

describe('AcpSession', () => {
  beforeEach(() => {
    MockWebSocket.reset();
    installMockWebSocket();
    vi.useFakeTimers();
  });

  afterEach(() => {
    (globalThis as Record<string, unknown>).WebSocket = originalWs;
    vi.useRealTimers();
  });

  it('starts in none state', () => {
    const conn = new AcpConnection({ url: 'ws://test', reconnect: false });
    const session = new AcpSession(conn);
    expect(session.state).toBe('none');
  });

  it('initialize fetches server info', async () => {
    const { session, ws } = setupConnected();

    const promise = session.initialize();
    vi.advanceTimersByTime(1);
    ws.respondToLast({
      protocolVersion: '0.1',
      serverInfo: { name: 'test', version: '1.0', capabilities: {} },
      capabilities: { prompting: true, streaming: true },
    });

    const result = await promise;
    expect(result.protocolVersion).toBe('0.1');
    expect(session.capabilities.prompting).toBe(true);
  });

  it('createSession transitions creating → idle', async () => {
    const { session, ws } = setupConnected();
    const states: string[] = [];
    session.on('session:state', (s: unknown) => states.push(s as string));

    const promise = session.createSession();
    vi.advanceTimersByTime(1);
    ws.respondToLast({ sessionId: 'sess-1' });

    const id = await promise;
    expect(id).toBe('sess-1');
    expect(session.sessionId).toBe('sess-1');
    expect(states).toEqual(['creating', 'idle']);
  });

  it('prompt transitions idle → prompting, emits user message', async () => {
    const { session, ws } = setupConnected();

    // Create session first
    const createPromise = session.createSession();
    vi.advanceTimersByTime(1);
    ws.respondToLast({ sessionId: 'sess-1' });
    await createPromise;

    const messages: unknown[] = [];
    session.on('message', (m: unknown) => messages.push(m));

    const promptPromise = session.prompt('Hello');
    vi.advanceTimersByTime(1);

    // Should have emitted user message
    expect(messages).toHaveLength(1);
    expect((messages[0] as Record<string, unknown>).role).toBe('user');
    expect(session.state).toBe('prompting');

    ws.respondToLast({ ok: true });
    await promptPromise;
  });

  it('stream/chunk → streaming state, stream/end → idle with agent message', async () => {
    const { session, ws } = setupConnected();

    // Setup session
    const createP = session.createSession();
    vi.advanceTimersByTime(1);
    ws.respondToLast({ sessionId: 'sess-1' });
    await createP;

    const chunks: unknown[] = [];
    const messages: unknown[] = [];
    session.on('stream:chunk', (c: unknown) => chunks.push(c));
    session.on('message', (m: unknown) => messages.push(m));

    const promptP = session.prompt('Hi');
    vi.advanceTimersByTime(1);
    ws.respondToLast({ ok: true });
    await promptP;

    // Simulate streaming
    ws.simulateMessage(JSON.stringify({
      jsonrpc: '2.0',
      method: 'stream/chunk',
      params: { sessionId: 'sess-1', delta: { type: 'text', text: 'Hello' } },
    }));
    expect(session.state).toBe('streaming');
    expect(chunks).toHaveLength(1);

    ws.simulateMessage(JSON.stringify({
      jsonrpc: '2.0',
      method: 'stream/chunk',
      params: { sessionId: 'sess-1', delta: { type: 'text', text: ' world' } },
    }));

    // End stream
    ws.simulateMessage(JSON.stringify({
      jsonrpc: '2.0',
      method: 'stream/end',
      params: { sessionId: 'sess-1' },
    }));

    expect(session.state).toBe('idle');
    // User message + agent message
    expect(messages).toHaveLength(2);
    const agentMsg = messages[1] as { role: string; content: Array<{ type: string; text: string }> };
    expect(agentMsg.role).toBe('agent');
    expect(agentMsg.content).toHaveLength(2);
    expect(agentMsg.content[0].text).toBe('Hello');
    expect(agentMsg.content[1].text).toBe(' world');
  });

  it('tool/call and tool/update emit events', async () => {
    const { session, ws } = setupConnected();

    const createP = session.createSession();
    vi.advanceTimersByTime(1);
    ws.respondToLast({ sessionId: 's1' });
    await createP;

    const toolCalls: unknown[] = [];
    const toolUpdates: unknown[] = [];
    session.on('tool:call', (tc: unknown) => toolCalls.push(tc));
    session.on('tool:update', (tc: unknown) => toolUpdates.push(tc));

    ws.simulateMessage(JSON.stringify({
      jsonrpc: '2.0',
      method: 'tool/call',
      params: { toolCallId: 'tc1', name: 'read', input: {} },
    }));
    expect(toolCalls).toHaveLength(1);

    ws.simulateMessage(JSON.stringify({
      jsonrpc: '2.0',
      method: 'tool/update',
      params: { toolCallId: 'tc1', status: 'done', output: 'result' },
    }));
    expect(toolUpdates).toHaveLength(1);
    expect((toolUpdates[0] as Record<string, unknown>).status).toBe('done');
  });

  it('permission/request emits event', () => {
    const { session, ws } = setupConnected();

    const perms: unknown[] = [];
    session.on('permission:request', (p: unknown) => perms.push(p));

    ws.simulateMessage(JSON.stringify({
      jsonrpc: '2.0',
      method: 'permission/request',
      params: { permissionId: 'p1', toolCallId: 'tc1', toolName: 'exec', input: {} },
    }));
    expect(perms).toHaveLength(1);
  });

  it('cancel sends session/cancel and transitions to idle', async () => {
    const { session, ws } = setupConnected();

    const createP = session.createSession();
    vi.advanceTimersByTime(1);
    ws.respondToLast({ sessionId: 's1' });
    await createP;

    const promptP = session.prompt('Hi');
    vi.advanceTimersByTime(1);
    ws.respondToLast({ ok: true });
    await promptP;

    // Start streaming
    ws.simulateMessage(JSON.stringify({
      jsonrpc: '2.0', method: 'stream/chunk',
      params: { sessionId: 's1', delta: { type: 'text', text: 'partial' } },
    }));
    expect(session.state).toBe('streaming');

    const cancelP = session.cancel();
    vi.advanceTimersByTime(1);
    ws.respondToLast({ ok: true });
    await cancelP;

    expect(session.state).toBe('idle');
  });

  it('connection drop → suspended state', async () => {
    const { conn, session, ws } = setupConnected();

    const createP = session.createSession();
    vi.advanceTimersByTime(1);
    ws.respondToLast({ sessionId: 's1' });
    await createP;

    expect(session.state).toBe('idle');
    ws.simulateClose();
    expect(session.state).toBe('suspended');
  });

  it('cannot prompt when not idle', async () => {
    const { session, ws } = setupConnected();

    const createP = session.createSession();
    vi.advanceTimersByTime(1);
    ws.respondToLast({ sessionId: 's1' });
    await createP;

    const promptP = session.prompt('first');
    vi.advanceTimersByTime(1);
    ws.respondToLast({ ok: true });
    await promptP;

    // Now in prompting state, can't prompt again
    await expect(session.prompt('second')).rejects.toThrow('Cannot prompt');
  });
});
