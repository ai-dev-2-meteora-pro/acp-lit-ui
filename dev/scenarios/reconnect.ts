import type { MockAcpAgent } from '../mock-agent.js';

/**
 * Reconnect scenario: the server closes the connection after first turn,
 * client must reconnect and start a new session.
 */
export function registerReconnect(agent: MockAcpAgent): void {
  let turnCount = 0;
  agent.onPrompt(async (sessionId, text, conn) => {
    turnCount++;
    const msgId = `msg-${Date.now()}`;
    if (turnCount === 1) {
      conn.streamChunks(sessionId, msgId, ['Turn 1: ', text]);
      conn.endMessage(sessionId, msgId, `Turn 1: ${text}`);
      conn.endTurn(sessionId);
      // Simulate server-side close after response
      await new Promise<void>((r) => setTimeout(r, 100));
      // The connection will be dropped — client should reconnect
    } else {
      conn.streamChunks(sessionId, msgId, ['Turn ', String(turnCount), ': ', text]);
      conn.endMessage(sessionId, msgId, `Turn ${turnCount}: ${text}`);
      conn.endTurn(sessionId);
    }
  });
}
