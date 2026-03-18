// ─────────────────────────────────────────────────────────────────────────────
// AcpConnection — WebSocket transport with JSON-RPC 2.0 framing,
// request/response matching, and exponential-backoff reconnect.
// Pure TS — no DOM/UI dependencies (uses EventTarget for pub/sub).
// ─────────────────────────────────────────────────────────────────────────────

import type {
  ConnectionState,
  JsonRpcError,
  JsonRpcMessage,
  JsonRpcNotification,
  JsonRpcRequest,
  JsonRpcResponse,
} from './types.js';
import { NotificationBuffer } from './buffer.js';

export type NotificationHandler = (method: string, params: unknown) => void;

export interface PendingRequest {
  resolve: (result: unknown) => void;
  reject: (error: JsonRpcError) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface AcpConnectionOptions {
  /** WebSocket URL */
  url: string;
  /** Request timeout in ms (default: 30 000) */
  requestTimeoutMs?: number;
  /** Initial reconnect delay in ms (default: 500) */
  reconnectDelayMs?: number;
  /** Multiplier for exponential backoff (default: 2) */
  reconnectBackoffFactor?: number;
  /** Maximum reconnect delay in ms (default: 30 000) */
  maxReconnectDelayMs?: number;
  /** Maximum reconnect attempts (default: Infinity) */
  maxReconnectAttempts?: number;
  /** Notification ring-buffer capacity (default: 512) */
  bufferCapacity?: number;
  /** Notification ring-buffer TTL in ms (default: 60 000) */
  bufferTtlMs?: number;
  /** WebSocket factory function override (for testing). Returns a WebSocket-like object. */
  createWebSocket?: (url: string) => WebSocket;
}

export class AcpConnection extends EventTarget {
  private readonly opts: Required<AcpConnectionOptions>;
  private ws: WebSocket | null = null;
  private _state: ConnectionState = 'disconnected';
  private requestId = 0;
  private pendingRequests = new Map<string | number, PendingRequest>();
  private notificationHandler: NotificationHandler | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionallyClosed = false;
  readonly buffer: NotificationBuffer;

  constructor(options: AcpConnectionOptions) {
    super();
    this.opts = {
      url: options.url,
      requestTimeoutMs: options.requestTimeoutMs ?? 30_000,
      reconnectDelayMs: options.reconnectDelayMs ?? 500,
      reconnectBackoffFactor: options.reconnectBackoffFactor ?? 2,
      maxReconnectDelayMs: options.maxReconnectDelayMs ?? 30_000,
      maxReconnectAttempts: options.maxReconnectAttempts ?? Infinity,
      bufferCapacity: options.bufferCapacity ?? 512,
      bufferTtlMs: options.bufferTtlMs ?? 60_000,
      createWebSocket:
        options.createWebSocket ??
        ((url: string) => new (globalThis as unknown as { WebSocket: typeof WebSocket }).WebSocket(url)),
    };
    this.buffer = new NotificationBuffer({
      capacity: this.opts.bufferCapacity,
      ttlMs: this.opts.bufferTtlMs,
    });
  }

  // ── State ──────────────────────────────────────────────────────────────────

  get state(): ConnectionState {
    return this._state;
  }

  private setState(state: ConnectionState): void {
    if (this._state === state) return;
    this._state = state;
    this.dispatchEvent(
      new CustomEvent('connection:state', { detail: { state } }),
    );
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /** Open the WebSocket connection. */
  connect(): void {
    if (this._state === 'connected' || this._state === 'connecting') return;
    this.intentionallyClosed = false;
    this.reconnectAttempt = 0;
    this.openSocket();
  }

  /** Close the connection and stop any reconnect attempts. */
  disconnect(): void {
    this.intentionallyClosed = true;
    this.clearReconnectTimer();
    this.rejectAllPending(new Error('Connection closed by client'));
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.onmessage = null;
      this.ws.close(1000, 'Client disconnect');
      this.ws = null;
    }
    this.setState('disconnected');
  }

  /** Send a JSON-RPC request and return a Promise with the result. */
  request<T = unknown>(method: string, params?: unknown): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (this._state !== 'connected') {
        reject(new Error(`Cannot send request: connection is ${this._state}`));
        return;
      }
      const id = ++this.requestId;
      const msg: JsonRpcRequest = {
        jsonrpc: '2.0',
        id,
        method,
        ...(params !== undefined ? { params } : {}),
      };
      const timer = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`Request timeout: ${method} (id=${id})`));
      }, this.opts.requestTimeoutMs);

      this.pendingRequests.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject: (err: JsonRpcError) =>
          reject(Object.assign(new Error(err.message), { code: err.code, data: err.data })),
        timer,
      });
      this.send(msg);
    });
  }

  /** Register a handler for all incoming notifications. */
  onNotification(handler: NotificationHandler): void {
    this.notificationHandler = handler;
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private openSocket(): void {
    this.setState(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');
    try {
      const ws = this.opts.createWebSocket(this.opts.url);
      this.ws = ws;

      ws.onopen = () => {
        this.reconnectAttempt = 0;
        this.setState('connected');
      };

      ws.onclose = (ev) => {
        this.ws = null;
        if (this.intentionallyClosed) {
          this.setState('disconnected');
          return;
        }
        // Reject in-flight requests on unexpected close
        this.rejectAllPending(new Error(`WebSocket closed: ${ev.code} ${ev.reason}`));
        this.scheduleReconnect();
      };

      ws.onerror = () => {
        // onclose will fire after onerror; nothing extra needed here
      };

      ws.onmessage = (ev) => {
        this.handleMessage(ev.data as string);
      };
    } catch (err) {
      this.scheduleReconnect();
    }
  }

  private handleMessage(raw: string): void {
    let msg: JsonRpcMessage;
    try {
      msg = JSON.parse(raw) as JsonRpcMessage;
    } catch {
      return;
    }

    if ('id' in msg && msg.id !== undefined && msg.id !== null) {
      // Response
      const response = msg as JsonRpcResponse;
      const pending = this.pendingRequests.get(response.id);
      if (pending) {
        clearTimeout(pending.timer);
        this.pendingRequests.delete(response.id);
        if ('error' in response) {
          pending.reject(response.error);
        } else {
          pending.resolve(response.result);
        }
      }
    } else if ('method' in msg) {
      // Notification (no id)
      const notification = msg as JsonRpcNotification;
      if (this.notificationHandler) {
        this.notificationHandler(notification.method, notification.params);
      }
      // Also buffer for session replay on reconnect
      this.buffer.push(notification.method, notification.params);
    }
  }

  private send(msg: JsonRpcMessage): void {
    if (!this.ws || this.ws.readyState !== 1 /* OPEN */) {
      throw new Error('WebSocket is not open');
    }
    this.ws.send(JSON.stringify(msg));
  }

  private scheduleReconnect(): void {
    if (
      this.reconnectAttempt >= this.opts.maxReconnectAttempts
    ) {
      this.setState('disconnected');
      return;
    }
    this.setState('reconnecting');
    const delay = Math.min(
      this.opts.reconnectDelayMs *
        Math.pow(this.opts.reconnectBackoffFactor, this.reconnectAttempt),
      this.opts.maxReconnectDelayMs,
    );
    this.reconnectAttempt++;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private rejectAllPending(err: Error): void {
    for (const [id, pending] of this.pendingRequests) {
      clearTimeout(pending.timer);
      pending.reject({ code: -32000, message: err.message });
      this.pendingRequests.delete(id);
    }
  }
}
