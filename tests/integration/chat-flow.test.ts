/**
 * Integration test: full ACP flow with mock agent.
 * Uses real WebSocket connections (not mocked).
 * Runs in Node.js — tests protocol layer only (no browser/DOM).
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { MockAcpAgent } from '../../dev/mock-agent.js';
import { AcpConnection, AcpSession } from '../../packages/protocol/src/index.js';
import { WebSocket } from 'ws';

// Polyfill WebSocket for Node
(globalThis as Record<string, unknown>).WebSocket = WebSocket;

let mock: MockAcpAgent;

beforeAll(async () => {
  mock = new MockAcpAgent({ port: 0 });
  await mock.start();
});

afterAll(() => {
  mock.stop();
});

function createClient() {
  const conn = new AcpConnection({ url: mock.url, reconnect: false });
  const session = new AcpSession(conn);
  return { conn, session };
}

function waitFor<T>(
  fn: () => T | undefined,
  opts: { timeout?: number; interval?: number } = {},
): Promise<T> {
  const { timeout = 5000, interval = 50 } = opts;
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeout;
    const check = () => {
      const result = fn();
      if (result !== undefined) return resolve(result);
      if (Date.now() > deadline) return reject(new Error('waitFor timeout'));
      setTimeout(check, interval);
    };
    check();
  });
}

describe('Integration: chat flow with mock agent', () => {
  it('connect → initialize → session/new → prompt → stream → response', async () => {
    mock.onPrompt((sessionId, content) => {
      mock.streamChunks(sessionId, ['Hello', ', ', 'world!'], 10);
      setTimeout(() => mock.endTurn(sessionId), 100);
    });

    const { conn, session } = createClient();
    conn.connect();

    // Wait for connection
    await waitFor(() => conn.state === 'connected' ? true : undefined);

    // Initialize
    const info = await session.initialize();
    expect(info.protocolVersion).toBe('0.1');
    expect(info.capabilities.streaming).toBe(true);

    // Create session
    const sessionId = await session.createSession();
    expect(sessionId).toBeTruthy();
    expect(session.state).toBe('idle');

    // Prompt
    const chunks: unknown[] = [];
    session.on('stream:chunk', (c: unknown) => chunks.push(c));

    await session.prompt('Hi');

    // Wait for stream to complete
    await waitFor(() => session.state === 'idle' && chunks.length > 0 ? true : undefined);

    expect(chunks.length).toBeGreaterThan(0);
    expect(session.history.length).toBe(2); // user + agent
    expect(session.history[1].role).toBe('agent');

    conn.disconnect();
  });

  it('tool call lifecycle: pending → running → done', async () => {
    mock.onPrompt((sessionId) => {
      const tcId = 'tc-int-1';
      mock.sendToolCall(sessionId, { toolCallId: tcId, name: 'read_file', input: { path: 'test.txt' } });
      setTimeout(() => mock.updateToolCall(sessionId, tcId, { status: 'running' }), 50);
      setTimeout(() => mock.updateToolCall(sessionId, tcId, { status: 'done', output: 'file content' }), 100);
      setTimeout(() => {
        mock.streamChunks(sessionId, ['Done reading file.'], 10);
        setTimeout(() => mock.endTurn(sessionId), 50);
      }, 150);
    });

    const { conn, session } = createClient();
    conn.connect();
    await waitFor(() => conn.state === 'connected' ? true : undefined);
    await session.initialize();
    await session.createSession();

    const toolCalls: unknown[] = [];
    const toolUpdates: unknown[] = [];
    session.on('tool:call', (tc: unknown) => toolCalls.push(tc));
    session.on('tool:update', (tc: unknown) => toolUpdates.push(tc));

    await session.prompt('Read test.txt');

    await waitFor(() => toolUpdates.length >= 2 ? true : undefined);

    expect(toolCalls).toHaveLength(1);
    expect((toolCalls[0] as Record<string, unknown>).name).toBe('read_file');
    expect(toolUpdates.length).toBeGreaterThanOrEqual(2);

    const lastUpdate = toolUpdates[toolUpdates.length - 1] as Record<string, unknown>;
    expect(lastUpdate.status).toBe('done');
    expect(lastUpdate.output).toBe('file content');

    conn.disconnect();
  });

  it('permission request → approve', async () => {
    mock.onPrompt((sessionId) => {
      mock.sendPermissionRequest(sessionId, {
        permissionId: 'perm-1',
        toolCallId: 'tc-perm-1',
        toolName: 'exec',
        input: { command: 'rm -rf /' },
        message: 'Dangerous command!',
      });
    });

    const { conn, session } = createClient();
    conn.connect();
    await waitFor(() => conn.state === 'connected' ? true : undefined);
    await session.initialize();
    await session.createSession();

    const perms: unknown[] = [];
    session.on('permission:request', (p: unknown) => perms.push(p));

    await session.prompt('Do something dangerous');

    await waitFor(() => perms.length > 0 ? true : undefined);

    expect(perms).toHaveLength(1);
    const perm = perms[0] as Record<string, unknown>;
    expect(perm.toolName).toBe('exec');

    // Approve
    await session.approvePermission('perm-1');

    conn.disconnect();
  });

  it('session cancel stops streaming', async () => {
    mock.onPrompt((sessionId) => {
      // Long streaming that we'll cancel
      const chunks = Array.from({ length: 100 }, (_, i) => `chunk${i} `);
      mock.streamChunks(sessionId, chunks, 50);
    });

    const { conn, session } = createClient();
    conn.connect();
    await waitFor(() => conn.state === 'connected' ? true : undefined);
    await session.initialize();
    await session.createSession();

    await session.prompt('Long response');

    // Wait for streaming to start
    await waitFor(() => session.state === 'streaming' ? true : undefined, { timeout: 2000 });

    // Cancel
    await session.cancel();
    expect(session.state).toBe('idle');

    conn.disconnect();
  });

  it('session/load restores history', async () => {
    // First create a session with some messages
    mock.onPrompt((sessionId, content) => {
      mock.streamChunks(sessionId, [`Reply to: ${content}`], 10);
      setTimeout(() => mock.endTurn(sessionId), 50);
    });

    const { conn: conn1, session: session1 } = createClient();
    conn1.connect();
    await waitFor(() => conn1.state === 'connected' ? true : undefined);
    await session1.initialize();
    const sid = await session1.createSession();

    await session1.prompt('First message');
    await waitFor(() => session1.state === 'idle' && session1.history.length === 2 ? true : undefined);

    conn1.disconnect();

    // Now load session on a new connection
    const { conn: conn2, session: session2 } = createClient();
    conn2.connect();
    await waitFor(() => conn2.state === 'connected' ? true : undefined);
    await session2.initialize();

    const loaded = await session2.loadSession(sid);
    expect(loaded).toBe(true);
    expect(session2.sessionId).toBe(sid);

    conn2.disconnect();
  });
});
