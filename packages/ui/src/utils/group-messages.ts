import type { AcpMessage, ContentPart, AcpToolCall } from '@acp-web/protocol';

export interface MessageGroup {
  role: 'user' | 'agent';
  parts: ContentPart[];
  toolCalls: AcpToolCall[];
  timestamp?: number;
}

/** Groups consecutive messages by role, attaching tool calls to the agent group */
export function groupMessages(
  messages: readonly AcpMessage[],
  toolCalls: Map<string, AcpToolCall>,
): MessageGroup[] {
  const groups: MessageGroup[] = [];

  for (const msg of messages) {
    const last = groups[groups.length - 1];
    if (last && last.role === msg.role) {
      last.parts.push(...msg.content);
    } else {
      groups.push({
        role: msg.role,
        parts: [...msg.content],
        toolCalls: [],
        timestamp: msg.timestamp,
      });
    }
  }

  // Attach tool calls to the last agent group
  for (const [, tc] of toolCalls) {
    const agentGroup = groups.findLast(g => g.role === 'agent');
    if (agentGroup) {
      agentGroup.toolCalls.push(tc);
    }
  }

  return groups;
}
