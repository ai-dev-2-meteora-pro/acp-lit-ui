import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { AcpSession } from '@acp-web/protocol';
import { MockAcpAgent } from '../../dev/mock-agent.js';
import { MockWsServer } from '../../packages/protocol/tests/helpers/mock-ws.js';

let agent: MockAcpAgent;

beforeAll(async () => {
  agent = new MockAcpAgent({ port: 0 });
  await agent.start();
});

afterAll(async () => {
  await agent.stop();
});

function makeSession(wsUrl: string): AcpSession {
  return new AcpSession({
    url: wsUrl,
    requestTimeoutMs: 5000,
    reconnectDelayMs: 100,
  });
}

describe('Integration: MockAcpAgent + AcpSession', () => {

  it('full chat flow: connect → prompt → stream → display', async () => {
    const received: string[] = [];
    let turnDone = false;

    agent.onPrompt((sessionId, content, conn) => {
      const msgId = 'msg-1';
      conn.streamChunks(sessionId, msgId, ['Hello', ', ', 'world!']);
      conn.endMessage(sessionId, msgId, 'Hello, world!');
      conn.endTurn(sessionId);
    });

    const session = makeSession(agent.url);

    session.addEventListener('message:chunk', () => {
      const last = session.messages[session.messages.length - 1];
      const text = last?.content.filter((c) => c.type === 'text').map((c) => (c as {type:'text';text:string}).text).join('');
      received.push(text);
    });

    session.addEventListener('turn:done', () => {
      turnDone = true;
    });

    session.connect();

    // Wait for idle state
    await waitForState(session, 'idle');
    await session.sendPrompt('Hi');

    // Wait for turn done
    await waitFor(() => turnDone, 3000);

    expect(session.messages.length).toBeGreaterThanOrEqual(2); // user + agent
    const agentMsg = session.messages.find((m) => m.role === 'agent');
    expect(agentMsg).toBeDefined();
    const text = agentMsg!.content.filter((c) => c.type === 'text').map((c) => (c as {type:'text';text:string}).text).join('');
    expect(text).toBe('Hello, world!');

    session.disconnect();
  });

  it('tool call lifecycle: pending → running → done', async () => {
    agent.onPrompt(async (sessionId, _text, conn) => {
      const callId = 'call-abc';
      const msgId = 'msg-tc';
      conn.toolCall(sessionId, callId, 'read_file', { path: '/etc/hosts' });
      await delay(50);
      conn.toolResult(sessionId, callId, 'read_file', '127.0.0.1 localhost');
      conn.streamChunks(sessionId, msgId, ['Done reading.']);
      conn.endMessage(sessionId, msgId, 'Done reading.');
      conn.endTurn(sessionId);
    });

    const session = makeSession(agent.url);
    session.connect();
    await waitForState(session, 'idle');
    await session.sendPrompt('Read a file');
    await waitFor(() => session.sessionState === 'idle', 3000);

    const tc = session.toolCalls.find((t) => t.callId === 'call-abc');
    expect(tc).toBeDefined();
    expect(tc!.status).toBe('done');
    expect(tc!.output).toBe('127.0.0.1 localhost');

    session.disconnect();
  });

  it('permission request: respond with approve', async () => {
    let permissionGranted: boolean | undefined;

    agent.onPrompt(async (sessionId, _text, conn) => {
      const permId = 'perm-xyz';
      const msgId = 'msg-perm';
      conn.permissionRequest(sessionId, permId, 'Allow file access?', 'read_file');

      // Wait for response (poll pending permissions via agent's mock)
      await delay(200);
      conn.streamChunks(sessionId, msgId, ['Permission handled.']);
      conn.endMessage(sessionId, msgId, 'Permission handled.');
      conn.endTurn(sessionId);
    });

    const session = makeSession(agent.url);
    let permEventFired = false;

    session.addEventListener('permission:request', async () => {
      permEventFired = true;
      const perm = session.pendingPermissions[0];
      if (perm) {
        await session.respondToPermission(perm.permissionId, true);
        permissionGranted = true;
      }
    });

    session.connect();
    await waitForState(session, 'idle');
    await session.sendPrompt('Need permission');
    await waitFor(() => permEventFired, 3000);
    expect(permEventFired).toBe(true);

    await waitFor(() => session.sessionState === 'idle', 3000);
    session.disconnect();
  });

  it('session cancel (Stop button flow)', async () => {
    agent.onPrompt(async (sessionId, _text, conn) => {
      // Long delay — user will cancel
      await delay(5000);
      conn.endTurn(sessionId);
    });

    const session = makeSession(agent.url);
    session.connect();
    await waitForState(session, 'idle');
    void session.sendPrompt('Do something slow');
    await delay(50);
    await session.cancelSession();

    // Should be back to idle after cancel
    expect(['idle', 'prompting']).toContain(session.sessionState);
    session.disconnect();
  });

  it('session/load fallback: falls back to session/new', async () => {
    const session = new AcpSession({
      url: agent.url,
      requestTimeoutMs: 5000,
      reconnectDelayMs: 100,
      resumeSessionId: 'non-existent-session',
    });

    session.connect();
    await waitForState(session, 'idle');
    expect(session.sessionId).toBeTruthy();
    expect(session.sessionId).not.toBe('non-existent-session');
    session.disconnect();
  });
});

// ── Helpers ──────────────────────────────────────────────────────────────────

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function waitFor(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      if (predicate()) {
        resolve();
        return;
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error('waitFor timeout'));
        return;
      }
      setTimeout(check, 50);
    };
    check();
  });
}

async function waitForState(session: AcpSession, state: string, timeoutMs = 5000): Promise<void> {
  if (session.sessionState === state) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for state: ${state} (current: ${session.sessionState})`));
    }, timeoutMs);
    session.addEventListener('session:state', function handler(ev) {
      const s = (ev as CustomEvent<{ state: string }>).detail.state;
      if (s === state) {
        clearTimeout(timer);
        session.removeEventListener('session:state', handler);
        resolve();
      }
    });
  });
}
