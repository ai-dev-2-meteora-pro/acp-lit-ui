// Register mini-lit web components
import '@mariozechner/mini-lit/dist/MarkdownBlock.js';
import '@mariozechner/mini-lit/dist/ThemeToggle.js';
import '@mariozechner/mini-lit/dist/CodeBlock.js';

// ACP UI components
export { AcpApp } from './components/acp-app.js';
export { AcpChat } from './components/acp-chat.js';
export { AcpMessage } from './components/acp-message.js';
export { AcpToolCall } from './components/acp-tool-call.js';
export { AcpPermission } from './components/acp-permission.js';
export { AcpInput } from './components/acp-input.js';
export { AcpStatus } from './components/acp-status.js';
export { groupMessages } from './utils/group-messages.js';
