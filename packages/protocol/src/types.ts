// ─────────────────────────────────────────────────────────────────────────────
// ACP (Agent Client Protocol) types
// ─────────────────────────────────────────────────────────────────────────────

// JSON-RPC 2.0 base types
export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: string | number;
  method: string;
  params?: unknown;
}

export interface JsonRpcNotification {
  jsonrpc: '2.0';
  method: string;
  params?: unknown;
}

export interface JsonRpcSuccessResponse {
  jsonrpc: '2.0';
  id: string | number;
  result: unknown;
}

export interface JsonRpcErrorResponse {
  jsonrpc: '2.0';
  id: string | number;
  error: JsonRpcError;
}

export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export type JsonRpcResponse = JsonRpcSuccessResponse | JsonRpcErrorResponse;
export type JsonRpcMessage = JsonRpcRequest | JsonRpcNotification | JsonRpcResponse;

// ─────────────────────────────────────────────────────────────────────────────
// ACP Session types
// ─────────────────────────────────────────────────────────────────────────────

export type SessionState =
  | 'disconnected'
  | 'connecting'
  | 'creating'
  | 'idle'
  | 'prompting'
  | 'suspended'
  | 'loading';

export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

// ─────────────────────────────────────────────────────────────────────────────
// ACP Protocol message types
// ─────────────────────────────────────────────────────────────────────────────

// initialize
export interface InitializeParams {
  clientInfo: {
    name: string;
    version: string;
  };
  capabilities?: Record<string, unknown>;
}

export interface InitializeResult {
  serverInfo: {
    name: string;
    version: string;
  };
  capabilities?: Record<string, unknown>;
  protocolVersion?: string;
}

// session/new
export interface SessionNewParams {
  metadata?: Record<string, unknown>;
}

export interface SessionNewResult {
  sessionId: string;
}

// session/load
export interface SessionLoadParams {
  sessionId: string;
}

export interface SessionLoadResult {
  sessionId: string;
  history?: AcpMessage[];
}

// prompt/send
export interface PromptSendParams {
  sessionId: string;
  content: AcpMessageContent[];
  metadata?: Record<string, unknown>;
}

export interface PromptSendResult {
  requestId?: string;
}

// session/cancel
export interface SessionCancelParams {
  sessionId: string;
}

export interface SessionCancelResult {
  success: boolean;
}

// permission/respond
export interface PermissionRespondParams {
  sessionId: string;
  permissionId: string;
  granted: boolean;
}

export interface PermissionRespondResult {
  success: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// ACP Notification types
// ─────────────────────────────────────────────────────────────────────────────

export type AcpNotificationType =
  | 'message/chunk'
  | 'message/done'
  | 'tool/call'
  | 'tool/result'
  | 'permission/request'
  | 'turn/done'
  | 'turn/error'
  | 'session/event';

export interface MessageChunkParams {
  sessionId: string;
  messageId: string;
  role: MessageRole;
  content: AcpMessageContent;
  index: number;
}

export interface MessageDoneParams {
  sessionId: string;
  messageId: string;
  role: MessageRole;
  content: AcpMessageContent[];
}

export interface ToolCallParams {
  sessionId: string;
  callId: string;
  name: string;
  input: unknown;
  status: ToolCallStatus;
}

export interface ToolResultParams {
  sessionId: string;
  callId: string;
  name: string;
  output: string;
  status: ToolCallStatus;
  error?: string;
}

export interface PermissionRequestParams {
  sessionId: string;
  permissionId: string;
  description: string;
  toolName?: string;
  timeoutMs?: number;
}

export interface TurnDoneParams {
  sessionId: string;
}

export interface TurnErrorParams {
  sessionId: string;
  error: string;
  code?: number;
}

export interface SessionEventParams {
  sessionId: string;
  event: string;
  data?: unknown;
}

// ─────────────────────────────────────────────────────────────────────────────
// ACP content types
// ─────────────────────────────────────────────────────────────────────────────

export type MessageRole = 'user' | 'agent' | 'thought' | 'system';
export type ToolCallStatus = 'pending' | 'running' | 'done' | 'error';

export type AcpContentType = 'text' | 'image' | 'file' | 'code';

export interface TextContent {
  type: 'text';
  text: string;
}

export interface ImageContent {
  type: 'image';
  url: string;
  alt?: string;
}

export interface FileContent {
  type: 'file';
  name: string;
  url: string;
  mimeType?: string;
}

export interface CodeContent {
  type: 'code';
  code: string;
  language?: string;
}

export type AcpMessageContent = TextContent | ImageContent | FileContent | CodeContent;

export interface AcpMessage {
  id: string;
  role: MessageRole;
  content: AcpMessageContent[];
  timestamp?: number;
}

export interface AcpToolCall {
  callId: string;
  name: string;
  input: unknown;
  output?: string;
  status: ToolCallStatus;
  error?: string;
}

export interface AcpPermissionRequest {
  permissionId: string;
  description: string;
  toolName?: string;
  timeoutMs?: number;
  timestamp: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Events dispatched by AcpConnection / AcpSession
// ─────────────────────────────────────────────────────────────────────────────

export interface AcpEvents {
  'connection:state': { state: ConnectionState };
  'session:state': { state: SessionState };
  'message:chunk': MessageChunkParams;
  'message:done': MessageDoneParams;
  'tool:call': ToolCallParams;
  'tool:result': ToolResultParams;
  'permission:request': PermissionRequestParams;
  'turn:done': TurnDoneParams;
  'turn:error': TurnErrorParams;
  'session:event': SessionEventParams;
  'history:loaded': { messages: AcpMessage[]; toolCalls: AcpToolCall[] };
}
