import type { MockAcpAgent } from '../mock-agent.js';

/** Simple prompt → text response scenario */
export function registerSimpleChat(agent: MockAcpAgent): void {
  agent.onPrompt((sessionId, text, conn) => {
    const msgId = `msg-${Date.now()}`;
    const response = `You asked: "${text}". Here is a thoughtful response with **markdown** support and a \`code snippet\`.`;
    const chunks = response.split(/(?<=\s)/);
    chunks.forEach((chunk) => conn.streamChunks(sessionId, msgId, [chunk]));
    conn.endMessage(sessionId, msgId, response);
    conn.endTurn(sessionId);
  });
}
