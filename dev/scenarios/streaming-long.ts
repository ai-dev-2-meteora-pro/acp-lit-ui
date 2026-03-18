import type { MockAcpAgent } from '../mock-agent.js';

/** Long streaming: 50+ chunks */
export function registerStreamingLong(agent: MockAcpAgent): void {
  agent.onPrompt(async (sessionId, _text, conn) => {
    const msgId = `msg-${Date.now()}`;
    const words = 'Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua Ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur Excepteur sint occaecat cupidatat non proident sunt in culpa qui officia deserunt mollit anim id est laborum'.split(' ');

    let fullText = '';
    for (const word of words) {
      const chunk = fullText ? ` ${word}` : word;
      fullText += chunk;
      conn.streamChunks(sessionId, msgId, [chunk]);
      await new Promise<void>((r) => setTimeout(r, 20));
    }

    conn.endMessage(sessionId, msgId, fullText);
    conn.endTurn(sessionId);
  });
}
