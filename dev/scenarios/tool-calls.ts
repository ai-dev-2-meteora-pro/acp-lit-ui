import type { MockAcpAgent } from '../mock-agent.js';

/** Tool call lifecycle: pending → running → done */
export function registerToolCalls(agent: MockAcpAgent): void {
  agent.onPrompt(async (sessionId, _text, conn) => {
    const callId = `call-${Date.now()}`;
    const msgId = `msg-${Date.now()}`;

    conn.toolCall(sessionId, callId, 'read_file', { path: '/etc/hosts' });
    await new Promise<void>((r) => setTimeout(r, 200));
    conn.toolResult(sessionId, callId, 'read_file', '127.0.0.1 localhost\n::1 localhost');

    conn.streamChunks(sessionId, msgId, ['I read the file. It contains localhost entries.']);
    conn.endMessage(sessionId, msgId, 'I read the file. It contains localhost entries.');
    conn.endTurn(sessionId);
  });
}
