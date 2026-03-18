import { MockAcpAgent } from '../mock-agent.js';

/** Long streaming scenario: 50+ chunks of markdown content */
export function setupStreamingLong(mock: MockAcpAgent): void {
  mock.onPrompt((sessionId) => {
    const lines = [
      '# Long Response\n\n',
      'This is a **long streaming response** to test auto-scroll and progressive rendering.\n\n',
      '## Section 1: Introduction\n\n',
      'Lorem ipsum dolor sit amet, consectetur adipiscing elit. ',
      'Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.\n\n',
      '## Section 2: Code Example\n\n',
      '```typescript\n',
      'function fibonacci(n: number): number {\n',
      '  if (n <= 1) return n;\n',
      '  return fibonacci(n - 1) + fibonacci(n - 2);\n',
      '}\n',
      '```\n\n',
      '## Section 3: List\n\n',
      '- Item 1: First item in the list\n',
      '- Item 2: Second item with **bold** text\n',
      '- Item 3: Third item with `inline code`\n',
      '- Item 4: Fourth item\n',
      '- Item 5: Fifth item\n\n',
      '## Section 4: Table\n\n',
      '| Name | Value | Description |\n',
      '|------|-------|-------------|\n',
      '| foo  | 42    | The answer  |\n',
      '| bar  | 7     | Lucky num   |\n\n',
      '## Section 5: Conclusion\n\n',
      'This concludes the long streaming test. ',
      'The UI should handle this gracefully with auto-scroll ',
      'and progressive rendering of markdown content.\n',
    ];

    // Split into many small chunks for realistic streaming
    const chunks: string[] = [];
    for (const line of lines) {
      // Split each line into ~10 char chunks
      for (let i = 0; i < line.length; i += 10) {
        chunks.push(line.slice(i, i + 10));
      }
    }

    mock.streamChunks(sessionId, chunks, 20);
    setTimeout(() => mock.endTurn(sessionId), chunks.length * 20 + 200);
  });
}
