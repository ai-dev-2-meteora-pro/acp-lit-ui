/** ACP protocol types — pure TS, no dependencies */

// --- JSON-RPC 2.0 ---

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: number | string;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: number | string;
  result?: unknown;
  error?: JsonRpcError;
}

export interface JsonRpcNotification {
  jsonrpc: '2.0';
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export type JsonRpcMessage = JsonRpcRequest | JsonRpcResponse | JsonRpcNotification;

// --- ACP Protocol ---

export interface AcpCapabilities {
  prompting?: boolean;
  toolApproval?: boolean;
  streaming?: boolean;
  sessionLoad?: boolean;
}

export interface AcpServerInfo {
  name: string;
  version: string;
  capabilities: AcpCapabilities;
}

export interface AcpInitializeResult {
  protocolVersion: string;
  serverInfo: AcpServerInfo;
  capabilities: AcpCapabilities;
}

export interface AcpSessionInfo {
  sessionId: string;
}

export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'code'; code: string; language?: string }
  | { type: 'thought'; thought: string }
  | { type: 'tool_use'; toolCallId: string; name: string; input: unknown }
  | { type: 'tool_result'; toolCallId: string; output: string; isError?: boolean };

export interface AcpMessage {
  role: 'user' | 'agent';
  content: ContentPart[];
  timestamp?: number;
}

export interface AcpStreamChunk {
  sessionId: string;
  delta: ContentPart;
}

export interface AcpToolCall {
  toolCallId: string;
  name: string;
  input: unknown;
  status: 'pending' | 'running' | 'done' | 'error';
  output?: string;
  isError?: boolean;
}

export interface AcpPermissionRequest {
  permissionId: string;
  toolCallId: string;
  toolName: string;
  input: unknown;
  message?: string;
}

// --- Connection / Session ---

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

export type SessionState =
  | 'none'
  | 'creating'
  | 'idle'
  | 'prompting'
  | 'streaming'
  | 'suspended'
  | 'loading'
  | 'error';

export interface ConnectionOptions {
  url: string;
  reconnect?: boolean;
  maxReconnectAttempts?: number;
  reconnectBaseDelay?: number;
}

export interface SessionOptions {
  sessionId?: string;
}

// --- Events ---

export interface AcpEventMap {
  'connection:state': ConnectionState;
  'session:state': SessionState;
  'session:created': AcpSessionInfo;
  'message': AcpMessage;
  'stream:chunk': AcpStreamChunk;
  'stream:end': { sessionId: string };
  'tool:call': AcpToolCall;
  'tool:update': AcpToolCall;
  'permission:request': AcpPermissionRequest;
  'error': { code: number; message: string; data?: unknown };
}
