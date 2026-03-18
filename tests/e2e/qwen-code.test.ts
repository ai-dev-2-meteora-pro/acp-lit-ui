import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { AcpSession } from '@acp-web/protocol';
import { AgentRunner } from './helpers/agent-runner.js';

const agent = new AgentRunner({
  command: 'qwen',
  args: ['--', '--acp'],
  env: {},
  bridge: 'stdio-to-ws',
  port: 0,
});

let skip = false;

beforeAll(async () => {
  try {
    await agent.start();
  } catch {
    console.log('Skipping Qwen E2E: agent not available');
    skip = true;
  }
}, 30_000);

afterAll(() => {
  if (!skip) agent.stop();
});

function makeSession(): AcpSession {
  return new AcpSession({
    url: agent.wsUrl,
    requestTimeoutMs: 30_000,
    reconnectDelayMs: 1000,
  });
}

describe('E2E: Qwen Code ACP agent', { skip: () => skip }, () => {

  it('initialize → session/new → prompt → response', async () => {
    const session = makeSession();
    session.connect();
    await waitForState(session, 'idle', 15_000);

    let turnDone = false;
    session.addEventListener('turn:done', () => { turnDone = true; });

    await session.sendPrompt('Reply with exactly: PONG');
    await waitFor(() => turnDone, 30_000);

    const agentMsg = session.messages.find((m) => m.role === 'agent');
    expect(agentMsg).toBeDefined();
    const text = agentMsg!.content.filter((c) => c.type === 'text').map((c) => (c as {type:'text';text:string}).text).join('');
    expect(text).toContain('PONG');

    session.disconnect();
  }, 60_000);
});

// ── Helpers ──────────────────────────────────────────────────────────────────

function waitFor(predicate: () => boolean, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      if (predicate()) { resolve(); return; }
      if (Date.now() - start > timeoutMs) { reject(new Error('waitFor timeout')); return; }
      setTimeout(check, 100);
    };
    check();
  });
}

async function waitForState(session: AcpSession, state: string, timeoutMs = 5000): Promise<void> {
  if (session.sessionState === state) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for state: ${state}`));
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
