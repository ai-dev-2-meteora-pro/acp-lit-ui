import type { MockAcpAgent } from '../mock-agent.js';

/** Permission request → approve → agent continues */
export function registerPermissionRequest(agent: MockAcpAgent): void {
  agent.onPrompt(async (sessionId, _text, conn) => {
    const permId = `perm-${Date.now()}`;
    const msgId = `msg-${Date.now()}`;

    conn.permissionRequest(
      sessionId,
      permId,
      'The agent wants to read a sensitive file. Allow?',
      'read_file',
      30_000,
    );

    // In a real scenario the agent would wait for permission response
    // For mock we just simulate approval delay
    await new Promise<void>((r) => setTimeout(r, 500));
    conn.streamChunks(sessionId, msgId, ['Permission was granted. Proceeding with file read.']);
    conn.endMessage(sessionId, msgId, 'Permission was granted. Proceeding with file read.');
    conn.endTurn(sessionId);
  });
}
