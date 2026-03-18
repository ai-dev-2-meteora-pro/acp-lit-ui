/**
 * Mock ACP Agent — WebSocket server implementing ACP protocol for dev/testing.
 * Supports configurable scenarios and programmatic control.
 */

import { WebSocketServer, WebSocket } from 'ws';
import type { AddressInfo } from 'net';

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id: number | string;
  method: string;
  params?: Record<string, unknown>;
}

interface Session {
  id: string;
  messages: Array<{ role: string; content: string }>;
}

type PromptHandler = (sessionId: string, content: string) => void;

export class MockAcpAgent {
  private wss: WebSocketServer | null = null;
  private sessions = new Map<string, Session>();
  private clients = new Map<WebSocket, string>(); // ws → sessionId
  private nextSessionId = 1;
  private promptHandler: PromptHandler | null = null;
  private _port: number;
  private _url = '';

  constructor(opts: { port?: number } = {}) {
    this._port = opts.port ?? 0;
  }

  get url(): string { return this._url; }
  get port(): number { return this._port; }

  async start(): Promise<void> {
    return new Promise((resolve) => {
      this.wss = new WebSocketServer({ port: this._port }, () => {
        const addr = this.wss!.address() as AddressInfo;
        this._port = addr.port;
        this._url = `ws://localhost:${this._port}`;
        resolve();
      });

      this.wss.on('connection', (ws) => {
        ws.on('message', (data) => {
          const raw = data.toString();
          let msg: JsonRpcRequest;
          try {
            msg = JSON.parse(raw);
          } catch {
            return;
          }
          this.handleRequest(ws, msg);
        });

        ws.on('close', () => {
          this.clients.delete(ws);
        });
      });
    });
  }

  stop(): void {
    this.wss?.close();
    this.wss = null;
  }

  onPrompt(handler: PromptHandler): void {
    this.promptHandler = handler;
  }

  /** Send streaming text chunks to the client associated with a session */
  streamChunks(sessionId: string, chunks: string[], delayMs = 50): void {
    const ws = this.findWs(sessionId);
    if (!ws) return;

    let i = 0;
    const send = () => {
      if (i >= chunks.length) return;
      this.sendNotification(ws, 'stream/chunk', {
        sessionId,
        delta: { type: 'text', text: chunks[i] },
      });
      i++;
      if (i < chunks.length) setTimeout(send, delayMs);
    };
    send();
  }

  /** End the current turn */
  endTurn(sessionId: string, delayMs = 0): void {
    const ws = this.findWs(sessionId);
    if (!ws) return;
    setTimeout(() => {
      this.sendNotification(ws, 'stream/end', { sessionId });
    }, delayMs);
  }

  /** Send a tool call notification */
  sendToolCall(sessionId: string, tc: {
    toolCallId: string; name: string; input: unknown; status?: string;
  }): void {
    const ws = this.findWs(sessionId);
    if (!ws) return;
    this.sendNotification(ws, 'tool/call', {
      ...tc,
      status: tc.status ?? 'pending',
    });
  }

  /** Update tool call status */
  updateToolCall(sessionId: string, toolCallId: string, update: Record<string, unknown>): void {
    const ws = this.findWs(sessionId);
    if (!ws) return;
    this.sendNotification(ws, 'tool/update', { toolCallId, ...update });
  }

  /** Send permission request */
  sendPermissionRequest(sessionId: string, pr: {
    permissionId: string; toolCallId: string; toolName: string;
    input: unknown; message?: string;
  }): void {
    const ws = this.findWs(sessionId);
    if (!ws) return;
    this.sendNotification(ws, 'permission/request', pr);
  }

  private handleRequest(ws: WebSocket, msg: JsonRpcRequest): void {
    switch (msg.method) {
      case 'initialize':
        this.sendResponse(ws, msg.id, {
          protocolVersion: '0.1',
          serverInfo: { name: 'mock-acp-agent', version: '0.1.0', capabilities: {} },
          capabilities: {
            prompting: true,
            toolApproval: true,
            streaming: true,
            sessionLoad: true,
          },
        });
        break;

      case 'session/new': {
        const id = `mock-session-${this.nextSessionId++}`;
        this.sessions.set(id, { id, messages: [] });
        this.clients.set(ws, id);
        this.sendResponse(ws, msg.id, { sessionId: id });
        break;
      }

      case 'session/load': {
        const sessionId = msg.params?.sessionId as string;
        const session = this.sessions.get(sessionId);
        if (session) {
          this.clients.set(ws, sessionId);
          this.sendResponse(ws, msg.id, {
            sessionId,
            messages: session.messages.map(m => ({
              role: m.role,
              content: [{ type: 'text', text: m.content }],
            })),
          });
        } else {
          this.sendError(ws, msg.id, -32600, 'Session not found');
        }
        break;
      }

      case 'session/prompt': {
        const sessionId = msg.params?.sessionId as string;
        const content = msg.params?.content as string;
        const session = this.sessions.get(sessionId);
        if (!session) {
          this.sendError(ws, msg.id, -32600, 'Session not found');
          return;
        }
        session.messages.push({ role: 'user', content });
        this.sendResponse(ws, msg.id, { ok: true });

        if (this.promptHandler) {
          this.promptHandler(sessionId, content);
        } else {
          // Default: echo back
          this.streamChunks(sessionId, [`Echo: ${content}`]);
          setTimeout(() => {
            session.messages.push({ role: 'agent', content: `Echo: ${content}` });
            this.endTurn(sessionId);
          }, 100);
        }
        break;
      }

      case 'session/cancel': {
        const sessionId = msg.params?.sessionId as string;
        this.sendResponse(ws, msg.id, { ok: true });
        this.endTurn(sessionId);
        break;
      }

      case 'permission/approve':
      case 'permission/deny':
        this.sendResponse(ws, msg.id, { ok: true });
        break;

      default:
        this.sendError(ws, msg.id, -32601, `Method not found: ${msg.method}`);
    }
  }

  private findWs(sessionId: string): WebSocket | undefined {
    for (const [ws, sid] of this.clients) {
      if (sid === sessionId) return ws;
    }
    return undefined;
  }

  private sendResponse(ws: WebSocket, id: number | string, result: unknown): void {
    ws.send(JSON.stringify({ jsonrpc: '2.0', id, result }));
  }

  private sendError(ws: WebSocket, id: number | string, code: number, message: string): void {
    ws.send(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }));
  }

  private sendNotification(ws: WebSocket, method: string, params: Record<string, unknown>): void {
    ws.send(JSON.stringify({ jsonrpc: '2.0', method, params }));
  }
}

// CLI entry point
if (process.argv[1] && process.argv[1].includes('mock-agent')) {
  const port = parseInt(process.argv[2] || '8765', 10);
  const mock = new MockAcpAgent({ port });
  mock.start().then(() => {
    console.log(`Mock ACP agent running at ${mock.url}`);
  });
}
