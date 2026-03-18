import { MockAcpAgent } from '../mock-agent.js';

/** Reconnect scenario: simulates connection drop and restore */
export function setupReconnect(mock: MockAcpAgent): void {
  let messageCount = 0;

  mock.onPrompt((sessionId, content) => {
    messageCount++;

    if (messageCount === 2) {
      // On second message, simulate disconnection by not responding
      mock.streamChunks(sessionId, ['This message will be cut short—'], 30);
      // Don't send endTurn — the client should detect timeout/disconnect
      return;
    }

    mock.streamChunks(sessionId, [`Response #${messageCount}: ${content}`], 30);
    setTimeout(() => mock.endTurn(sessionId), 200);
  });
}
