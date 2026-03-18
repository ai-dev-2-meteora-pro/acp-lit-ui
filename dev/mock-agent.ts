import { WebSocketServer, WebSocket } from 'ws';

export interface MockAcpAgentOptions {
  port?: number;
  /** Delay in ms to simulate streaming chunks */
  streamDelayMs?: number;
}

type PromptHandler = (sessionId: string, content: string, conn: MockClientConnection) => void | Promise<void>;

export class MockClientConnection {
  constructor(
    private ws: WebSocket,
    private agent: MockAcpAgent,
  ) {}

  send(data: unknown): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  sendNotification(method: string, params: unknown): void {
    this.send({ jsonrpc: '2.0', method, params });
  }

  streamChunks(sessionId: string, messageId: string, chunks: string[], role = 'agent'): void {
    chunks.forEach((text, index) => {
      this.sendNotification('message/chunk', {
        sessionId,
        messageId,
        role,
        content: { type: 'text', text },
        index,
      });
    });
  }

  endMessage(sessionId: string, messageId: string, fullText: string, role = 'agent'): void {
    this.sendNotification('message/done', {
      sessionId,
      messageId,
      role,
      content: [{ type: 'text', text: fullText }],
    });
  }

  endTurn(sessionId: string): void {
    this.sendNotification('turn/done', { sessionId });
  }

  errorTurn(sessionId: string, error: string): void {
    this.sendNotification('turn/error', { sessionId, error });
  }

  toolCall(sessionId: string, callId: string, name: string, input: unknown): void {
    this.sendNotification('tool/call', {
      sessionId,
      callId,
      name,
      input,
      status: 'running',
    });
  }

  toolResult(sessionId: string, callId: string, name: string, output: string): void {
    this.sendNotification('tool/result', {
      sessionId,
      callId,
      name,
      output,
      status: 'done',
    });
  }

  permissionRequest(sessionId: string, permissionId: string, description: string, toolName?: string, timeoutMs?: number): void {
    this.sendNotification('permission/request', {
      sessionId,
      permissionId,
      description,
      toolName,
      timeoutMs,
    });
  }
}

export class MockAcpAgent {
  private wss: WebSocketServer | null = null;
  private _url = '';
  private promptHandler: PromptHandler | null = null;
  private sessions = new Map<string, string>(); // sessionId → clientId
  private sessionCounter = 0;
  readonly opts: Required<MockAcpAgentOptions>;

  constructor(opts: MockAcpAgentOptions = {}) {
    this.opts = {
      port: opts.port ?? 0,
      streamDelayMs: opts.streamDelayMs ?? 10,
    };
  }

  get url(): string {
    return this._url;
  }

  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.wss = new WebSocketServer({ port: this.opts.port });
      this.wss.on('error', reject);
      this.wss.on('listening', () => {
        const addr = this.wss!.address() as { port: number };
        this._url = `ws://localhost:${addr.port}`;
        resolve();
      });
      this.wss.on('connection', (ws) => {
        this.handleConnection(ws);
      });
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve) => {
      if (this.wss) {
        // Force-close all active connections
        for (const ws of this.wss.clients) {
          ws.terminate();
        }
        this.wss.close(() => resolve());
        this.wss = null;
      } else {
        resolve();
      }
    });
  }

  onPrompt(handler: PromptHandler): void {
    this.promptHandler = handler;
  }

  private handleConnection(ws: WebSocket): void {
    const conn = new MockClientConnection(ws, this);

    ws.on('message', (rawData) => {
      let msg: {
        jsonrpc: string;
        id?: string | number;
        method?: string;
        params?: unknown;
      };
      try {
        msg = JSON.parse(rawData.toString()) as typeof msg;
      } catch {
        return;
      }

      if (!msg.method) return;

      const respond = (result: unknown): void => {
        if (msg.id !== undefined) {
          conn.send({ jsonrpc: '2.0', id: msg.id, result });
        }
      };

      const respondError = (code: number, message: string): void => {
        if (msg.id !== undefined) {
          conn.send({ jsonrpc: '2.0', id: msg.id, error: { code, message } });
        }
      };

      switch (msg.method) {
        case 'initialize':
          respond({ serverInfo: { name: 'mock-acp-agent', version: '1.0.0' } });
          break;

        case 'session/new': {
          const sessionId = `session-${++this.sessionCounter}`;
          this.sessions.set(sessionId, 'connected');
          respond({ sessionId });
          break;
        }

        case 'session/load':
          respondError(-32601, 'session/load not supported in mock');
          break;

        case 'prompt/send': {
          const params = msg.params as { sessionId: string; content: Array<{ type: string; text?: string }> };
          const text = params.content
            .filter((c) => c.type === 'text')
            .map((c) => c.text ?? '')
            .join('');
          respond({});
          if (this.promptHandler) {
            void this.promptHandler(params.sessionId, text, conn);
          } else {
            // Default: echo back
            const msgId = `msg-${Date.now()}`;
            conn.streamChunks(params.sessionId, msgId, [`Echo: ${text}`]);
            conn.endMessage(params.sessionId, msgId, `Echo: ${text}`);
            conn.endTurn(params.sessionId);
          }
          break;
        }

        case 'session/cancel': {
          const params = msg.params as { sessionId: string };
          conn.endTurn(params.sessionId);
          respond({ success: true });
          break;
        }

        case 'permission/respond':
          respond({ success: true });
          break;

        default:
          respondError(-32601, `Method not found: ${msg.method}`);
      }
    });
  }
}

// ── Standalone entry for dev server ─────────────────────────────────────────

if (process.argv[1]?.endsWith('mock-agent.ts') || process.argv[1]?.endsWith('mock-agent.js')) {
  const agent = new MockAcpAgent({ port: 8765 });
  await agent.start();
  console.log(`Mock ACP agent running at ${agent.url}`);

  agent.onPrompt(async (sessionId, text, conn) => {
    const msgId = `msg-${Date.now()}`;
    const response = `You said: "${text}". This is the mock agent responding.`;
    const words = response.split(' ');

    // Stream word by word with delay
    for (let i = 0; i < words.length; i++) {
      const chunk = i === 0 ? words[i] : ` ${words[i]}`;
      conn.streamChunks(sessionId, msgId, [chunk]);
      await new Promise<void>((r) => setTimeout(r, 30));
    }

    conn.endMessage(sessionId, msgId, response);
    conn.endTurn(sessionId);
  });
}
