// ─────────────────────────────────────────────────────────────────────────────
// AcpSession — state machine layered on top of AcpConnection.
// Manages the full lifecycle: initialize → session/new or session/load
// → prompt/send → streaming → idle → reconnect.
// ─────────────────────────────────────────────────────────────────────────────

import type {
  AcpMessage,
  AcpPermissionRequest,
  AcpToolCall,
  InitializeParams,
  InitializeResult,
  MessageChunkParams,
  MessageDoneParams,
  PermissionRequestParams,
  PermissionRespondParams,
  PromptSendParams,
  SessionCancelParams,
  SessionLoadResult,
  SessionNewResult,
  SessionState,
  ToolCallParams,
  ToolResultParams,
  TurnDoneParams,
  TurnErrorParams,
} from './types.js';
import { AcpConnection, type AcpConnectionOptions } from './connection.js';

export interface AcpSessionOptions extends AcpConnectionOptions {
  /** If provided, try session/load on connect; fall back to session/new */
  resumeSessionId?: string;
  /** Client name for initialize */
  clientName?: string;
  /** Client version for initialize */
  clientVersion?: string;
}

export class AcpSession extends EventTarget {
  readonly connection: AcpConnection;
  private _sessionState: SessionState = 'disconnected';
  private _sessionId: string | null = null;
  private _messages: AcpMessage[] = [];
  private _toolCalls: Map<string, AcpToolCall> = new Map();
  private _pendingPermissions: Map<string, AcpPermissionRequest> = new Map();
  private opts: AcpSessionOptions;
  private streamingMessages: Map<string, AcpMessage> = new Map();

  constructor(options: AcpSessionOptions) {
    super();
    this.opts = options;
    this.connection = new AcpConnection(options);

    this.connection.addEventListener('connection:state', (ev) => {
      const state = (ev as CustomEvent<{ state: string }>).detail.state;
      if (state === 'connected') {
        void this.onConnected();
      } else if (state === 'reconnecting') {
        this.setSessionState('suspended');
      } else if (state === 'disconnected') {
        this.setSessionState('disconnected');
      }
    });

    this.connection.onNotification((method, params) => {
      this.handleNotification(method, params);
    });
  }

  // ── Getters ────────────────────────────────────────────────────────────────

  get sessionState(): SessionState {
    return this._sessionState;
  }

  get sessionId(): string | null {
    return this._sessionId;
  }

  get messages(): ReadonlyArray<AcpMessage> {
    return this._messages;
  }

  get toolCalls(): ReadonlyArray<AcpToolCall> {
    return Array.from(this._toolCalls.values());
  }

  get pendingPermissions(): ReadonlyArray<AcpPermissionRequest> {
    return Array.from(this._pendingPermissions.values());
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  connect(): void {
    this.setSessionState('connecting');
    this.connection.connect();
  }

  disconnect(): void {
    this.connection.disconnect();
    this._sessionId = null;
    this.setSessionState('disconnected');
  }

  async sendPrompt(text: string): Promise<void> {
    if (this._sessionState !== 'idle') {
      throw new Error(`Cannot send prompt in state: ${this._sessionState}`);
    }
    if (!this._sessionId) {
      throw new Error('No active session');
    }
    this.setSessionState('prompting');

    // Store the user message locally
    this._messages.push({
      id: `user-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      role: 'user',
      content: [{ type: 'text', text }],
      timestamp: Date.now(),
    });

    const params: PromptSendParams = {
      sessionId: this._sessionId,
      content: [{ type: 'text', text }],
    };
    await this.connection.request('prompt/send', params);
  }

  async cancelSession(): Promise<void> {
    if (!this._sessionId) return;
    const params: SessionCancelParams = { sessionId: this._sessionId };
    try {
      await this.connection.request('session/cancel', params);
    } catch {
      // ignore errors on cancel
    }
    this.setSessionState('idle');
  }

  async respondToPermission(permissionId: string, granted: boolean): Promise<void> {
    if (!this._sessionId) {
      throw new Error('No active session');
    }
    const params: PermissionRespondParams = {
      sessionId: this._sessionId,
      permissionId,
      granted,
    };
    await this.connection.request('permission/respond', params);
    this._pendingPermissions.delete(permissionId);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private setSessionState(state: SessionState): void {
    if (this._sessionState === state) return;
    this._sessionState = state;
    this.dispatchEvent(
      new CustomEvent('session:state', { detail: { state } }),
    );
  }

  private async onConnected(): Promise<void> {
    this.setSessionState('creating');
    try {
      // 1. Initialize
      const initParams: InitializeParams = {
        clientInfo: {
          name: this.opts.clientName ?? 'acp-web-client',
          version: this.opts.clientVersion ?? '0.1.0',
        },
      };
      await this.connection.request<InitializeResult>('initialize', initParams);

      // 2. Try session/load if we have a session ID to resume
      if (this.opts.resumeSessionId || this._sessionId) {
        const idToLoad = this.opts.resumeSessionId ?? this._sessionId!;
        this.setSessionState('loading');
        try {
          const result = await this.connection.request<SessionLoadResult>(
            'session/load',
            { sessionId: idToLoad },
          );
          this._sessionId = result.sessionId;
          if (result.history) {
            this._messages = result.history;
            this.dispatchEvent(
              new CustomEvent('history:loaded', {
                detail: {
                  messages: this._messages,
                  toolCalls: this.toolCalls,
                },
              }),
            );
          }
          this.setSessionState('idle');
          return;
        } catch {
          // session/load failed — fall through to session/new
        }
      }

      // 3. Create new session
      const newResult = await this.connection.request<SessionNewResult>('session/new', {});
      this._sessionId = newResult.sessionId;
      this.setSessionState('idle');
    } catch (err) {
      this.setSessionState('disconnected');
      this.dispatchEvent(new CustomEvent('turn:error', { detail: { error: String(err) } }));
    }
  }

  private handleNotification(method: string, params: unknown): void {
    switch (method) {
      case 'message/chunk':
        this.handleMessageChunk(params as MessageChunkParams);
        break;
      case 'message/done':
        this.handleMessageDone(params as MessageDoneParams);
        break;
      case 'tool/call':
        this.handleToolCall(params as ToolCallParams);
        break;
      case 'tool/result':
        this.handleToolResult(params as ToolResultParams);
        break;
      case 'permission/request':
        this.handlePermissionRequest(params as PermissionRequestParams);
        break;
      case 'turn/done':
        this.handleTurnDone(params as TurnDoneParams);
        break;
      case 'turn/error':
        this.handleTurnError(params as TurnErrorParams);
        break;
      default:
        this.dispatchEvent(new CustomEvent('session:event', { detail: { method, params } }));
    }
  }

  private handleMessageChunk(params: MessageChunkParams): void {
    let msg = this.streamingMessages.get(params.messageId);
    if (!msg) {
      msg = {
        id: params.messageId,
        role: params.role,
        content: [],
        timestamp: Date.now(),
      };
      this.streamingMessages.set(params.messageId, msg);
      this._messages.push(msg);
    }

    // Merge text chunks
    const chunk = params.content;
    if (chunk.type === 'text') {
      const last = msg.content[msg.content.length - 1];
      if (last && last.type === 'text') {
        last.text += chunk.text;
      } else {
        msg.content.push({ ...chunk });
      }
    } else {
      msg.content.push(chunk);
    }

    this.dispatchEvent(new CustomEvent('message:chunk', { detail: params }));
  }

  private handleMessageDone(params: MessageDoneParams): void {
    const streaming = this.streamingMessages.get(params.messageId);
    if (streaming) {
      streaming.content = params.content;
      this.streamingMessages.delete(params.messageId);
    } else {
      // Message arrived without prior chunks
      const existing = this._messages.find((m) => m.id === params.messageId);
      if (!existing) {
        this._messages.push({
          id: params.messageId,
          role: params.role,
          content: params.content,
          timestamp: Date.now(),
        });
      }
    }
    this.dispatchEvent(new CustomEvent('message:done', { detail: params }));
  }

  private handleToolCall(params: ToolCallParams): void {
    const existing = this._toolCalls.get(params.callId);
    if (existing) {
      existing.status = params.status;
      existing.input = params.input;
    } else {
      this._toolCalls.set(params.callId, {
        callId: params.callId,
        name: params.name,
        input: params.input,
        status: params.status,
      });
    }
    this.dispatchEvent(new CustomEvent('tool:call', { detail: params }));
  }

  private handleToolResult(params: ToolResultParams): void {
    const tc = this._toolCalls.get(params.callId);
    if (tc) {
      tc.output = params.output;
      tc.status = params.status;
      tc.error = params.error;
    }
    this.dispatchEvent(new CustomEvent('tool:result', { detail: params }));
  }

  private handlePermissionRequest(params: PermissionRequestParams): void {
    this._pendingPermissions.set(params.permissionId, {
      permissionId: params.permissionId,
      description: params.description,
      toolName: params.toolName,
      timeoutMs: params.timeoutMs,
      timestamp: Date.now(),
    });
    this.dispatchEvent(new CustomEvent('permission:request', { detail: params }));
  }

  private handleTurnDone(_params: TurnDoneParams): void {
    this.setSessionState('idle');
    this.dispatchEvent(new CustomEvent('turn:done', { detail: _params }));
  }

  private handleTurnError(params: TurnErrorParams): void {
    this.setSessionState('idle');
    this.dispatchEvent(new CustomEvent('turn:error', { detail: params }));
  }
}
