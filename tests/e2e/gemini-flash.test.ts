/**
 * E2E test with real Gemini CLI agent.
 * Requires: GEMINI_API_KEY env var, gemini CLI installed, stdio-to-ws installed.
 * Skipped automatically if GEMINI_API_KEY is not set.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { AgentRunner } from './helpers/agent-runner.js';
import { AcpConnection, AcpSession } from '../../packages/protocol/src/index.js';
import { waitFor } from './helpers/assertions.js';
import { WebSocket } from 'ws';

(globalThis as Record<string, unknown>).WebSocket = WebSocket;

const SKIP = !process.env.GEMINI_API_KEY;

const agent = new AgentRunner({
  command: 'gemini',
  args: ['--experimental-acp', '--model', 'gemini-2.5-flash', '--yolo'],
  env: { GEMINI_API_KEY: process.env.GEMINI_API_KEY! },
  bridge: 'stdio-to-ws',
  port: 0,
});

describe.skipIf(SKIP)('E2E: Gemini Flash', () => {
  beforeAll(async () => {
    await agent.start();
  }, 30_000);

  afterAll(() => agent.stop());

  it('initialize → session/new → prompt → response', async () => {
    const conn = new AcpConnection({ url: agent.wsUrl, reconnect: false, requestTimeout: 60000 });
    const session = new AcpSession(conn);
    conn.connect();

    await waitFor(() => conn.state === 'connected' ? true : undefined, { timeout: 15000 });

    const info = await session.initialize();
    expect(info.protocolVersion).toBeTruthy();

    await session.createSession();
    expect(session.state).toBe('idle');

    const chunks: unknown[] = [];
    session.on('stream:chunk', (c: unknown) => chunks.push(c));

    await session.prompt('Reply with exactly: PONG');

    await waitFor(
      () => session.state === 'idle' && chunks.length > 0 ? true : undefined,
      { timeout: 30000 },
    );

    const agentMsgs = session.history.filter(m => m.role === 'agent');
    expect(agentMsgs.length).toBeGreaterThan(0);

    const text = agentMsgs
      .flatMap(m => m.content)
      .filter(p => p.type === 'text')
      .map(p => (p as { text: string }).text)
      .join('');
    expect(text).toContain('PONG');

    conn.disconnect();
  }, 60000);
});
