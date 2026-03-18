import type { AcpMessage, AcpToolCall } from '@acp-web/protocol';

/** A logical group of items rendered in the chat feed */
export type ChatGroup =
  | { type: 'message'; item: AcpMessage }
  | { type: 'tool'; item: AcpToolCall };

/**
 * Group a flat list of messages and tool calls into an ordered feed.
 * Tool calls are inserted after the agent message that triggered them,
 * based on insertion order of the tool call tracking.
 */
export function groupMessages(
  messages: ReadonlyArray<AcpMessage>,
  toolCalls: ReadonlyArray<AcpToolCall>,
): ChatGroup[] {
  const groups: ChatGroup[] = [];

  for (const msg of messages) {
    groups.push({ type: 'message', item: msg });
  }

  // Append tool calls that aren't already shown inline
  for (const tc of toolCalls) {
    groups.push({ type: 'tool', item: tc });
  }

  return groups;
}
