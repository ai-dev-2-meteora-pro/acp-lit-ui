/**
 * In-process WebSocket mock for unit testing AcpConnection.
 * Simulates a WebSocket without real network.
 */

type WsEventType = 'open' | 'message' | 'close' | 'error';
type WsHandler = (ev: unknown) => void;

export class MockWebSocket {
  static instances: MockWebSocket[] = [];
  static nextInstance(): MockWebSocket | undefined {
    return MockWebSocket.instances[MockWebSocket.instances.length - 1];
  }
  static reset(): void {
    MockWebSocket.instances = [];
  }

  readonly url: string;
  readyState = 0; // CONNECTING
  private handlers = new Map<WsEventType, Set<WsHandler>>();
  readonly sent: string[] = [];

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  addEventListener(type: WsEventType, handler: WsHandler): void {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(handler);
  }

  removeEventListener(type: WsEventType, handler: WsHandler): void {
    this.handlers.get(type)?.delete(handler);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3; // CLOSED
    this.dispatch('close', {});
  }

  // --- Test helpers ---

  /** Simulate server opening the connection */
  simulateOpen(): void {
    this.readyState = 1; // OPEN
    this.dispatch('open', {});
  }

  /** Simulate server sending a message */
  simulateMessage(data: string): void {
    this.dispatch('message', { data });
  }

  /** Simulate connection error */
  simulateError(): void {
    this.dispatch('error', {});
  }

  /** Simulate server closing */
  simulateClose(): void {
    this.readyState = 3;
    this.dispatch('close', {});
  }

  /** Get the last JSON-RPC message sent */
  lastSent(): Record<string, unknown> | undefined {
    if (this.sent.length === 0) return undefined;
    return JSON.parse(this.sent[this.sent.length - 1]);
  }

  /** Respond to the last request */
  respondToLast(result: unknown): void {
    const req = this.lastSent();
    if (!req) return;
    this.simulateMessage(JSON.stringify({
      jsonrpc: '2.0',
      id: req.id,
      result,
    }));
  }

  private dispatch(type: WsEventType, ev: unknown): void {
    this.handlers.get(type)?.forEach(h => h(ev));
  }
}

/** Install MockWebSocket as the global WebSocket for testing */
export function installMockWebSocket(): void {
  (globalThis as Record<string, unknown>).WebSocket = MockWebSocket as unknown as typeof WebSocket;
}

/** Restore original WebSocket */
export function uninstallMockWebSocket(original: typeof WebSocket): void {
  (globalThis as Record<string, unknown>).WebSocket = original;
}
