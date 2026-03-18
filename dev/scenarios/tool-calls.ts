import { MockAcpAgent } from '../mock-agent.js';

/** Tool call scenario: simulates file read tool */
export function setupToolCalls(mock: MockAcpAgent): void {
  mock.onPrompt((sessionId, content) => {
    const toolCallId = `tc-${Date.now()}`;

    // Start streaming a thought
    mock.streamChunks(sessionId, ['Let me read that file for you...'], 30);

    setTimeout(() => {
      // Send tool call
      mock.sendToolCall(sessionId, {
        toolCallId,
        name: 'read_file',
        input: { path: 'package.json' },
        status: 'pending',
      });
    }, 200);

    setTimeout(() => {
      mock.updateToolCall(sessionId, toolCallId, { status: 'running' });
    }, 500);

    setTimeout(() => {
      mock.updateToolCall(sessionId, toolCallId, {
        status: 'done',
        output: '{ "name": "example", "version": "1.0.0" }',
      });
    }, 1200);

    setTimeout(() => {
      mock.streamChunks(sessionId, [
        'Here is the content of `package.json`:\n\n',
        '```json\n',
        '{ "name": "example", "version": "1.0.0" }\n',
        '```\n',
      ], 30);
    }, 1400);

    setTimeout(() => mock.endTurn(sessionId), 1800);
  });
}
