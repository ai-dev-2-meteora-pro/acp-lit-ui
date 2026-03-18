import { spawn, type ChildProcess } from 'child_process';
import { WebSocket } from 'ws';

export interface AgentRunnerOptions {
  command: string;
  args: string[];
  env?: Record<string, string>;
  bridge: 'stdio-to-ws';
  port: number;
}

export class AgentRunner {
  private bridge?: ChildProcess;
  private _wsUrl = '';

  constructor(private readonly opts: AgentRunnerOptions) {}

  get wsUrl(): string {
    return this._wsUrl;
  }

  async start(): Promise<void> {
    const port = this.opts.port || (await getRandomPort());
    const fullCommand = `${this.opts.command} ${this.opts.args.join(' ')}`;

    this.bridge = spawn(
      'npx',
      ['stdio-to-ws', fullCommand, '--port', String(port)],
      {
        env: { ...process.env, ...this.opts.env },
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );

    this.bridge.stderr?.on('data', (data: Buffer) => {
      process.stderr.write(`[agent-runner] ${data.toString()}`);
    });

    this._wsUrl = `ws://localhost:${port}`;
    await this.waitForWs(port, 15_000);
  }

  private async waitForWs(port: number, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        await new Promise<void>((resolve, reject) => {
          const ws = new WebSocket(`ws://localhost:${port}`);
          const timer = setTimeout(() => {
            ws.close();
            reject(new Error('timeout'));
          }, 1000);
          ws.on('open', () => {
            clearTimeout(timer);
            ws.close();
            resolve();
          });
          ws.on('error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });
        return;
      } catch {
        await new Promise<void>((r) => setTimeout(r, 500));
      }
    }
    throw new Error(`Agent WS not ready after ${timeoutMs}ms`);
  }

  stop(): void {
    if (this.bridge) {
      this.bridge.kill('SIGTERM');
      this.bridge = undefined;
    }
  }
}

async function getRandomPort(): Promise<number> {
  const { createServer } = await import('net');
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address() as { port: number };
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}
