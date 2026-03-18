// ─────────────────────────────────────────────────────────────────────────────
// In-process WebSocket mock for unit tests (no network required).
// Provides a minimal WebSocket API compatible with the browser WebSocket interface.
// ─────────────────────────────────────────────────────────────────────────────

export interface MockWsMessage {
  data: string;
}

type WsEventHandler<T> = ((event: T) => void) | null;

/** Server-side handle returned by MockWsServer.waitForConnection() */
export interface MockServerConnection {
  /** Send a JSON message to the client */
  send(data: unknown): void;
  /** Simulate a server-initiated close */
  close(code?: number, reason?: string): void;
  /** Messages received from the client */
  readonly received: string[];
  /** Wait for the next message from the client */
  nextMessage(): Promise<string>;
}

/** A minimal in-process WebSocket mock pair */
export class MockWsServer {
  private connectionResolvers: Array<(conn: MockServerConnection) => void> = [];
  private pendingConnections: MockServerConnection[] = [];

  /** Create a client-side MockWebSocket that automatically connects to this server. */
  createClient(): MockWebSocket {
    const client = new MockWebSocket('ws://mock');
    const received: string[] = [];
    const messageWaiters: Array<(msg: string) => void> = [];
    // Unread messages that arrived before nextMessage() was called
    const pendingMessages: string[] = [];

    const serverConn: MockServerConnection = {
      received,
      send(data: unknown) {
        const raw = typeof data === 'string' ? data : JSON.stringify(data);
        if (client.onmessage) {
          client.onmessage({ data: raw } as MessageEvent);
        }
      },
      close(code = 1000, reason = '') {
        client._triggerClose(code, reason);
      },
      nextMessage(): Promise<string> {
        // If there's already a pending message, return it immediately
        if (pendingMessages.length > 0) {
          return Promise.resolve(pendingMessages.shift()!);
        }
        return new Promise((resolve) => messageWaiters.push(resolve));
      },
    };

    // Wire client sends to server received
    client._onSend = (data: string) => {
      received.push(data);
      const waiter = messageWaiters.shift();
      if (waiter) {
        waiter(data);
      } else {
        // No waiter yet — buffer for the next nextMessage() call
        pendingMessages.push(data);
      }
    };

    // Trigger open asynchronously (simulate network)
    Promise.resolve().then(() => {
      client._triggerOpen();
      if (this.connectionResolvers.length > 0) {
        const resolver = this.connectionResolvers.shift()!;
        resolver(serverConn);
      } else {
        this.pendingConnections.push(serverConn);
      }
    });

    return client;
  }

  /** Wait for the next client connection */
  waitForConnection(): Promise<MockServerConnection> {
    if (this.pendingConnections.length > 0) {
      return Promise.resolve(this.pendingConnections.shift()!);
    }
    return new Promise((resolve) => this.connectionResolvers.push(resolve));
  }
}

/** Minimal WebSocket mock for client-side use */
export class MockWebSocket {
  readonly url: string;
  readyState = 0; // CONNECTING

  onopen: WsEventHandler<Event> = null;
  onclose: WsEventHandler<CloseEvent> = null;
  onerror: WsEventHandler<Event> = null;
  onmessage: WsEventHandler<MessageEvent> = null;

  _onSend: ((data: string) => void) | null = null;

  constructor(url: string) {
    this.url = url;
  }

  send(data: string): void {
    if (this.readyState !== 1) {
      throw new Error('WebSocket is not open');
    }
    if (this._onSend) this._onSend(data);
  }

  close(code = 1000, reason = ''): void {
    this._triggerClose(code, reason);
  }

  _triggerOpen(): void {
    this.readyState = 1; // OPEN
    if (this.onopen) this.onopen(new Event('open'));
  }

  _triggerClose(code: number, reason: string): void {
    this.readyState = 3; // CLOSED
    if (this.onclose) {
      const ev = new CloseEvent('close', { code, reason, wasClean: code === 1000 });
      this.onclose(ev);
    }
  }

  _triggerError(): void {
    if (this.onerror) this.onerror(new Event('error'));
  }
}
