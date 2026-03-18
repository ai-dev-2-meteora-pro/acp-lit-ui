/**
 * AgentRunner — spawns a real ACP agent with stdio-to-ws bridge for E2E testing.
 */

import { spawn, type ChildProcess } from 'child_process';
import { WebSocket } from 'ws';

export interface AgentRunnerOptions {
  command: string;
  args: string[];
  env?: Record<string, string>;
  bridge: 'stdio-to-ws';
  port?: number;
}

async function getRandomPort(): Promise<number> {
  const { createServer } = await import('net');
  return new Promise((resolve) => {
    const srv = createServer();
    srv.listen(0, () => {
      const port = (srv.address() as { port: number }).port;
      srv.close(() => resolve(port));
    });
  });
}

export class AgentRunner {
  private bridge?: ChildProcess;
  private _wsUrl = '';

  constructor(private opts: AgentRunnerOptions) {}

  get wsUrl(): string { return this._wsUrl; }

  async start(): Promise<void> {
    const port = this.opts.port || await getRandomPort();
    const fullCommand = `${this.opts.command} ${this.opts.args.join(' ')}`;

    this.bridge = spawn('npx', [
      'stdio-to-ws',
      fullCommand,
      '--port', String(port),
    ], {
      env: { ...process.env, ...this.opts.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    this._wsUrl = `ws://localhost:${port}`;

    await this.waitForWs(port, 15_000);
  }

  private async waitForWs(port: number, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        const ws = new WebSocket(`ws://localhost:${port}`);
        await new Promise<void>((resolve, reject) => {
          ws.on('open', () => { ws.close(); resolve(); });
          ws.on('error', reject);
        });
        return;
      } catch {
        await new Promise(r => setTimeout(r, 500));
      }
    }
    throw new Error(`Agent WS not ready after ${timeoutMs}ms`);
  }

  stop(): void {
    this.bridge?.kill('SIGTERM');
  }
}
