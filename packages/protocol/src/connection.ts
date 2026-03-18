/**
 * AcpConnection — WebSocket + JSON-RPC 2.0 transport with reconnect.
 * Framework-agnostic, no DOM dependencies.
 */

import type {
  JsonRpcRequest,
  JsonRpcResponse,
  JsonRpcNotification,
  JsonRpcMessage,
  ConnectionState,
  ConnectionOptions,
} from './types.js';

type Listener = (...args: unknown[]) => void;

export class AcpConnection {
  private ws: WebSocket | null = null;
  private _state: ConnectionState = 'disconnected';
  private nextId = 1;
  private pending = new Map<number | string, {
    resolve: (value: unknown) => void;
    reject: (reason: unknown) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();
  private listeners = new Map<string, Set<Listener>>();
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionalClose = false;

  readonly url: string;
  readonly reconnect: boolean;
  readonly maxReconnectAttempts: number;
  readonly reconnectBaseDelay: number;
  readonly requestTimeout: number;

  constructor(opts: ConnectionOptions & { requestTimeout?: number }) {
    this.url = opts.url;
    this.reconnect = opts.reconnect ?? true;
    this.maxReconnectAttempts = opts.maxReconnectAttempts ?? 5;
    this.reconnectBaseDelay = opts.reconnectBaseDelay ?? 1000;
    this.requestTimeout = opts.requestTimeout ?? 30000;
  }

  get state(): ConnectionState {
    return this._state;
  }

  private setState(s: ConnectionState): void {
    if (this._state === s) return;
    this._state = s;
    this.emit('state', s);
  }

  connect(): void {
    if (this.ws) return;
    this.intentionalClose = false;
    this.setState('connecting');

    const ws = new WebSocket(this.url);
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.reconnectAttempt = 0;
      this.setState('connected');
    });

    ws.addEventListener('message', (ev: MessageEvent) => {
      this.handleMessage(typeof ev.data === 'string' ? ev.data : String(ev.data));
    });

    ws.addEventListener('close', () => {
      this.ws = null;
      this.rejectAllPending('Connection closed');
      if (this.intentionalClose) {
        this.setState('disconnected');
      } else {
        this.setState('error');
        this.tryReconnect();
      }
    });

    ws.addEventListener('error', () => {
      // 'close' will fire after 'error', state handled there
    });
  }

  disconnect(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.rejectAllPending('Disconnected');
    this.setState('disconnected');
  }

  async request(method: string, params?: Record<string, unknown>): Promise<unknown> {
    if (this._state !== 'connected' || !this.ws) {
      throw new Error(`Cannot send request in state ${this._state}`);
    }

    const id = this.nextId++;
    const msg: JsonRpcRequest = { jsonrpc: '2.0', id, method };
    if (params) msg.params = params;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Request ${method} (id=${id}) timed out`));
      }, this.requestTimeout);

      this.pending.set(id, { resolve, reject, timer });
      this.ws!.send(JSON.stringify(msg));
    });
  }

  notify(method: string, params?: Record<string, unknown>): void {
    if (this._state !== 'connected' || !this.ws) return;

    const msg: JsonRpcNotification = { jsonrpc: '2.0', method };
    if (params) msg.params = params;
    this.ws.send(JSON.stringify(msg));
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

  private handleMessage(raw: string): void {
    let msg: JsonRpcMessage;
    try {
      msg = JSON.parse(raw);
    } catch {
      this.emit('error', { code: -32700, message: 'Parse error' });
      return;
    }

    if (!msg || msg.jsonrpc !== '2.0') return;

    // Response to a pending request
    if ('id' in msg && msg.id != null && this.pending.has(msg.id)) {
      const p = this.pending.get(msg.id)!;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);

      const resp = msg as JsonRpcResponse;
      if (resp.error) {
        p.reject(resp.error);
      } else {
        p.resolve(resp.result);
      }
      return;
    }

    // Notification (no id, or id not in pending)
    if ('method' in msg) {
      this.emit('notification', msg as JsonRpcNotification);
    }
  }

  private tryReconnect(): void {
    if (!this.reconnect) return;
    if (this.reconnectAttempt >= this.maxReconnectAttempts) {
      this.emit('error', {
        code: -1,
        message: `Max reconnect attempts (${this.maxReconnectAttempts}) reached`,
      });
      return;
    }

    const delay = this.reconnectBaseDelay * Math.pow(2, this.reconnectAttempt);
    this.reconnectAttempt++;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private rejectAllPending(reason: string): void {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error(reason));
    }
    this.pending.clear();
  }
}
