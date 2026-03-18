import { MockAcpAgent } from '../mock-agent.js';

/** Permission request scenario: asks user before executing a command */
export function setupPermissionRequest(mock: MockAcpAgent): void {
  mock.onPrompt((sessionId, content) => {
    mock.streamChunks(sessionId, ['I need to run a command. Let me ask for permission...'], 30);

    setTimeout(() => {
      mock.sendPermissionRequest(sessionId, {
        permissionId: `perm-${Date.now()}`,
        toolCallId: `tc-${Date.now()}`,
        toolName: 'execute_command',
        input: { command: 'npm install' },
        message: 'The agent wants to run npm install in the project directory.',
      });
    }, 500);
  });
}
