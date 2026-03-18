/**
 * AcpSession — session state machine on top of AcpConnection.
 * Manages initialize → session/new → prompt → stream lifecycle.
 */

import { AcpConnection } from './connection.js';
import type {
  SessionState,
  AcpInitializeResult,
  AcpSessionInfo,
  AcpMessage,
  AcpStreamChunk,
  AcpToolCall,
  AcpPermissionRequest,
  ContentPart,
  AcpCapabilities,
  JsonRpcNotification,
} from './types.js';
import { NotificationBuffer } from './buffer.js';

type Listener = (...args: unknown[]) => void;

export class AcpSession {
  private _state: SessionState = 'none';
  private _sessionId: string | null = null;
  private _serverInfo: AcpInitializeResult | null = null;
  private listeners = new Map<string, Set<Listener>>();
  private buffer = new NotificationBuffer<JsonRpcNotification>(500, 5 * 60 * 1000);
  private messages: AcpMessage[] = [];
  private toolCalls = new Map<string, AcpToolCall>();
  private currentStreamParts: ContentPart[] = [];

  constructor(private conn: AcpConnection) {
    this.conn.on('state', (state: unknown) => this.onConnectionState(state as string));
    this.conn.on('notification', (n: unknown) => this.onNotification(n as JsonRpcNotification));
  }

  get state(): SessionState { return this._state; }
  get sessionId(): string | null { return this._sessionId; }
  get serverInfo(): AcpInitializeResult | null { return this._serverInfo; }
  get capabilities(): AcpCapabilities { return this._serverInfo?.capabilities ?? {}; }
  get history(): readonly AcpMessage[] { return this.messages; }

  private setState(s: SessionState): void {
    if (this._state === s) return;
    this._state = s;
    this.emit('session:state', s);
  }

  async initialize(): Promise<AcpInitializeResult> {
    const result = await this.conn.request('initialize', {
      protocolVersion: '0.1',
      clientInfo: { name: 'acp-web-client', version: '0.1.0' },
    }) as AcpInitializeResult;
    this._serverInfo = result;
    return result;
  }

  async createSession(): Promise<string> {
    this.setState('creating');
    try {
      const result = await this.conn.request('session/new') as AcpSessionInfo;
      this._sessionId = result.sessionId;
      this.messages = [];
      this.toolCalls.clear();
      this.setState('idle');
      this.emit('session:created', result);
      return result.sessionId;
    } catch (err) {
      this.setState('error');
      throw err;
    }
  }

  async loadSession(sessionId: string): Promise<boolean> {
    if (!this.capabilities.sessionLoad) return false;
    this.setState('loading');
    try {
      const result = await this.conn.request('session/load', { sessionId }) as {
        sessionId: string;
        messages?: AcpMessage[];
      };
      this._sessionId = result.sessionId;
      if (result.messages) {
        this.messages = result.messages;
        this.emit('history:loaded', this.messages);
      }
      this.setState('idle');
      return true;
    } catch {
      return false;
    }
  }

  async prompt(content: string): Promise<void> {
    if (this._state !== 'idle') {
      throw new Error(`Cannot prompt in state ${this._state}`);
    }
    if (!this._sessionId) {
      throw new Error('No active session');
    }

    const userMsg: AcpMessage = {
      role: 'user',
      content: [{ type: 'text', text: content }],
      timestamp: Date.now(),
    };
    this.messages.push(userMsg);
    this.emit('message', userMsg);
    this.currentStreamParts = [];

    this.setState('prompting');
    try {
      await this.conn.request('session/prompt', {
        sessionId: this._sessionId,
        content,
      });
      // Response comes via notifications (streaming) or result
    } catch (err) {
      this.setState('idle');
      throw err;
    }
  }

  async cancel(): Promise<void> {
    if (!this._sessionId) return;
    if (this._state !== 'prompting' && this._state !== 'streaming') return;
    try {
      await this.conn.request('session/cancel', { sessionId: this._sessionId });
    } catch {
      // Best effort
    }
    this.finalizeStream();
    this.setState('idle');
  }

  async approvePermission(permissionId: string): Promise<void> {
    await this.conn.request('permission/approve', {
      sessionId: this._sessionId,
      permissionId,
    });
  }

  async denyPermission(permissionId: string): Promise<void> {
    await this.conn.request('permission/deny', {
      sessionId: this._sessionId,
      permissionId,
    });
  }

  on(event: string, fn: Listener): void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn);
  }

  off(event: string, fn: Listener): void {
    this.listeners.get(event)?.delete(fn);
  }

  private emit(event: string, ...args: unknown[]): void {
    this.listeners.get(event)?.forEach(fn => fn(...args));
  }

  private onConnectionState(state: string): void {
    if (state === 'connected' && this._state === 'suspended') {
      this.attemptRestore();
    } else if (state === 'error' || state === 'disconnected') {
      if (this._state !== 'none') {
        this.setState('suspended');
      }
    }
  }

  private async attemptRestore(): Promise<void> {
    try {
      await this.initialize();
      if (this._sessionId) {
        const loaded = await this.loadSession(this._sessionId);
        if (!loaded) {
          // Fallback: new session
          await this.createSession();
        }
      }
      // Replay buffered notifications
      const buffered = this.buffer.drain();
      for (const n of buffered) {
        this.handleNotification(n);
      }
    } catch {
      this.setState('error');
    }
  }

  private onNotification(n: JsonRpcNotification): void {
    if (this._state === 'suspended') {
      this.buffer.push(n);
      return;
    }
    this.handleNotification(n);
  }

  private handleNotification(n: JsonRpcNotification): void {
    const params = n.params ?? {};

    switch (n.method) {
      case 'stream/chunk': {
        if (this._state === 'prompting') this.setState('streaming');
        const chunk = params as unknown as AcpStreamChunk;
        this.currentStreamParts.push(chunk.delta);
        this.emit('stream:chunk', chunk);
        break;
      }

      case 'stream/end': {
        this.finalizeStream();
        this.setState('idle');
        this.emit('stream:end', params);
        break;
      }

      case 'tool/call': {
        const tc = params as unknown as AcpToolCall;
        tc.status = tc.status || 'pending';
        this.toolCalls.set(tc.toolCallId, tc);
        this.emit('tool:call', tc);
        break;
      }

      case 'tool/update': {
        const update = params as unknown as Partial<AcpToolCall> & { toolCallId: string };
        const existing = this.toolCalls.get(update.toolCallId);
        if (existing) {
          Object.assign(existing, update);
          this.emit('tool:update', existing);
        }
        break;
      }

      case 'permission/request': {
        const pr = params as unknown as AcpPermissionRequest;
        this.emit('permission:request', pr);
        break;
      }

      case 'session/end': {
        this._sessionId = null;
        this.setState('none');
        this.emit('session:end', params);
        break;
      }

      default:
        this.emit('notification:unknown', n);
    }
  }

  private finalizeStream(): void {
    if (this.currentStreamParts.length > 0) {
      const agentMsg: AcpMessage = {
        role: 'agent',
        content: [...this.currentStreamParts],
        timestamp: Date.now(),
      };
      this.messages.push(agentMsg);
      this.emit('message', agentMsg);
      this.currentStreamParts = [];
    }
  }
}
