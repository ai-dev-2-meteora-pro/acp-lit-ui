import { describe, it, expect, beforeEach } from 'vitest';
import { AcpSession } from '../src/session.js';
import { MockWsServer } from './helpers/mock-ws.js';

/** Minimal JSON-RPC server helper */
async function handleRpc(
  serverConn: Awaited<ReturnType<MockWsServer['waitForConnection']>>,
  handlers: Record<string, (params: unknown) => unknown>,
  count = 1,
): Promise<void> {
  for (let i = 0; i < count; i++) {
    const raw = await serverConn.nextMessage();
    const req = JSON.parse(raw) as { id: number; method: string; params: unknown };
    const handler = handlers[req.method];
    if (handler) {
      try {
        const result = handler(req.params);
        serverConn.send({ jsonrpc: '2.0', id: req.id, result });
      } catch (err) {
        serverConn.send({
          jsonrpc: '2.0',
          id: req.id,
          error: { code: -32000, message: String(err) },
        });
      }
    } else {
      serverConn.send({
        jsonrpc: '2.0',
        id: req.id,
        error: { code: -32601, message: `Unknown method: ${req.method}` },
      });
    }
  }
}

describe('AcpSession', () => {
  let server: MockWsServer;

  beforeEach(() => {
    server = new MockWsServer();
  });

  function makeSession(overrides: Partial<ConstructorParameters<typeof AcpSession>[0]> = {}) {
    return new AcpSession({
      url: 'ws://mock',
      requestTimeoutMs: 500,
      reconnectDelayMs: 50,
      createWebSocket: () => server.createClient() as unknown as WebSocket,
      ...overrides,
    });
  }

  // ── State machine: creating → idle ─────────────────────────────────────────

  it('transitions: connecting → creating → idle after init + session/new', async () => {
    const session = makeSession();
    const states: string[] = [];
    session.addEventListener('session:state', (ev) => {
      states.push((ev as CustomEvent<{ state: string }>).detail.state);
    });

    session.connect();
    const serverConn = await server.waitForConnection();

    // Handle initialize + session/new
    await handleRpc(
      serverConn,
      {
        initialize: () => ({ serverInfo: { name: 'test', version: '1.0' } }),
        'session/new': () => ({ sessionId: 'sess-abc' }),
      },
      2,
    );

    await new Promise<void>((r) => setTimeout(r, 20));
    expect(session.sessionState).toBe('idle');
    expect(session.sessionId).toBe('sess-abc');
    expect(states).toContain('creating');
    expect(states).toContain('idle');
  });

  // ── State machine: idle → prompting → idle ─────────────────────────────────

  it('transitions idle → prompting → idle on prompt/send + turn/done', async () => {
    const session = makeSession();
    session.connect();
    const serverConn = await server.waitForConnection();

    await handleRpc(
      serverConn,
      {
        initialize: () => ({ serverInfo: { name: 'test', version: '1.0' } }),
        'session/new': () => ({ sessionId: 'sess-1' }),
      },
      2,
    );
    await new Promise<void>((r) => setTimeout(r, 20));

    const statesAfterIdle: string[] = [];
    session.addEventListener('session:state', (ev) => {
      statesAfterIdle.push((ev as CustomEvent<{ state: string }>).detail.state);
    });

    // sendPrompt
    const promptPromise = session.sendPrompt('hello');
    const raw = await serverConn.nextMessage();
    const req = JSON.parse(raw);
    expect(req.method).toBe('prompt/send');
    serverConn.send({ jsonrpc: '2.0', id: req.id, result: {} });

    await promptPromise;
    expect(session.sessionState).toBe('prompting');

    // Server sends turn/done
    serverConn.send({
      jsonrpc: '2.0',
      method: 'turn/done',
      params: { sessionId: 'sess-1' },
    });
    await new Promise<void>((r) => setTimeout(r, 20));
    expect(session.sessionState).toBe('idle');
  });

  // ── session/load fallback ──────────────────────────────────────────────────

  it('falls back to session/new when session/load fails', async () => {
    const session = makeSession({ resumeSessionId: 'old-session' });
    session.connect();
    const serverConn = await server.waitForConnection();

    await handleRpc(
      serverConn,
      {
        initialize: () => ({ serverInfo: { name: 'test', version: '1.0' } }),
        'session/load': () => {
          throw new Error('Not supported');
        },
      },
      2,
    );

    // Fallback: session/new
    await handleRpc(
      serverConn,
      { 'session/new': () => ({ sessionId: 'new-session' }) },
      1,
    );

    await new Promise<void>((r) => setTimeout(r, 20));
    expect(session.sessionState).toBe('idle');
    expect(session.sessionId).toBe('new-session');
  });

  // ── Streaming messages ─────────────────────────────────────────────────────

  it('accumulates streaming message chunks', async () => {
    const session = makeSession();
    session.connect();
    const serverConn = await server.waitForConnection();
    await handleRpc(
      serverConn,
      {
        initialize: () => ({ serverInfo: { name: 'test', version: '1.0' } }),
        'session/new': () => ({ sessionId: 'sess-stream' }),
      },
      2,
    );
    await new Promise<void>((r) => setTimeout(r, 20));

    const chunks: string[] = [];
    session.addEventListener('message:chunk', (ev) => {
      const p = (ev as CustomEvent).detail;
      if (p.content.type === 'text') chunks.push(p.content.text);
    });

    const msgId = 'msg-1';
    const sessionId = 'sess-stream';

    serverConn.send({
      jsonrpc: '2.0',
      method: 'message/chunk',
      params: { sessionId, messageId: msgId, role: 'agent', content: { type: 'text', text: 'Hello' }, index: 0 },
    });
    serverConn.send({
      jsonrpc: '2.0',
      method: 'message/chunk',
      params: { sessionId, messageId: msgId, role: 'agent', content: { type: 'text', text: ', world!' }, index: 1 },
    });
    serverConn.send({
      jsonrpc: '2.0',
      method: 'message/done',
      params: { sessionId, messageId: msgId, role: 'agent', content: [{ type: 'text', text: 'Hello, world!' }] },
    });

    await new Promise<void>((r) => setTimeout(r, 20));
    expect(chunks).toEqual(['Hello', ', world!']);
    const msg = session.messages.find((m) => m.id === msgId);
    expect(msg?.content[0]).toMatchObject({ type: 'text', text: 'Hello, world!' });
  });

  // ── Tool call lifecycle ────────────────────────────────────────────────────

  it('tracks tool call lifecycle pending → running → done', async () => {
    const session = makeSession();
    session.connect();
    const serverConn = await server.waitForConnection();
    await handleRpc(
      serverConn,
      {
        initialize: () => ({ serverInfo: { name: 'test', version: '1.0' } }),
        'session/new': () => ({ sessionId: 'sess-tool' }),
      },
      2,
    );
    await new Promise<void>((r) => setTimeout(r, 20));

    serverConn.send({
      jsonrpc: '2.0',
      method: 'tool/call',
      params: { sessionId: 'sess-tool', callId: 'call-1', name: 'read_file', input: { path: '/etc/hosts' }, status: 'running' },
    });
    serverConn.send({
      jsonrpc: '2.0',
      method: 'tool/result',
      params: { sessionId: 'sess-tool', callId: 'call-1', name: 'read_file', output: '127.0.0.1 localhost', status: 'done' },
    });

    await new Promise<void>((r) => setTimeout(r, 20));
    const tc = session.toolCalls.find((t) => t.callId === 'call-1');
    expect(tc?.status).toBe('done');
    expect(tc?.output).toBe('127.0.0.1 localhost');
  });

  // ── Permission request ─────────────────────────────────────────────────────

  it('tracks permission requests and responds', async () => {
    const session = makeSession();
    session.connect();
    const serverConn = await server.waitForConnection();
    await handleRpc(
      serverConn,
      {
        initialize: () => ({ serverInfo: { name: 'test', version: '1.0' } }),
        'session/new': () => ({ sessionId: 'sess-perm' }),
      },
      2,
    );
    await new Promise<void>((r) => setTimeout(r, 20));

    serverConn.send({
      jsonrpc: '2.0',
      method: 'permission/request',
      params: { sessionId: 'sess-perm', permissionId: 'perm-1', description: 'Allow file read?' },
    });
    await new Promise<void>((r) => setTimeout(r, 20));

    expect(session.pendingPermissions).toHaveLength(1);
    expect(session.pendingPermissions[0].permissionId).toBe('perm-1');

    // Respond to permission
    const respondPromise = session.respondToPermission('perm-1', true);
    const raw = await serverConn.nextMessage();
    const req = JSON.parse(raw);
    expect(req.method).toBe('permission/respond');
    expect(req.params.granted).toBe(true);
    serverConn.send({ jsonrpc: '2.0', id: req.id, result: { success: true } });
    await respondPromise;

    expect(session.pendingPermissions).toHaveLength(0);
  });

  // ── Disconnect → suspended ─────────────────────────────────────────────────

  it('transitions to suspended when connection drops unexpectedly', async () => {
    const session = makeSession();
    session.connect();
    const serverConn = await server.waitForConnection();
    await handleRpc(
      serverConn,
      {
        initialize: () => ({ serverInfo: { name: 'test', version: '1.0' } }),
        'session/new': () => ({ sessionId: 'sess-susp' }),
      },
      2,
    );
    await new Promise<void>((r) => setTimeout(r, 20));
    expect(session.sessionState).toBe('idle');

    serverConn.close(1006, 'Network error');
    await new Promise<void>((r) => setTimeout(r, 10));
    expect(session.sessionState).toBe('suspended');
  });
});
