import { MockAcpAgent } from '../mock-agent.js';

/** Simple chat scenario: agent echoes with a greeting */
export function setupSimpleChat(mock: MockAcpAgent): void {
  mock.onPrompt((sessionId, content) => {
    const words = `Hello! You said: "${content}". How can I help you today?`.split(' ');
    const chunks = words.map((w, i) => (i > 0 ? ' ' : '') + w);
    mock.streamChunks(sessionId, chunks, 30);
    setTimeout(() => mock.endTurn(sessionId), chunks.length * 30 + 100);
  });
}
