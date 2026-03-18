import { LitElement, html } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { AcpConnection, AcpSession } from '@acp-web/protocol';
import type {
  ConnectionState,
  SessionState,
  AcpMessage,
  AcpToolCall,
  AcpPermissionRequest,
  AcpStreamChunk,
  ContentPart,
} from '@acp-web/protocol';
import '@mariozechner/mini-lit/dist/ThemeToggle.js';
import './acp-status.js';
import './acp-chat.js';
import './acp-input.js';

@customElement('acp-app')
export class AcpApp extends LitElement {
  @property() ws = '';
  @property({ type: Boolean, attribute: 'auto-connect' }) autoConnect = false;

  @state() connectionState: ConnectionState = 'disconnected';
  @state() sessionState: SessionState = 'none';
  @state() messages: AcpMessage[] = [];
  @state() toolCalls: AcpToolCall[] = [];
  @state() permissions: AcpPermissionRequest[] = [];
  @state() streamingParts: ContentPart[] = [];
  @state() streaming = false;

  private conn!: AcpConnection;
  private session!: AcpSession;

  createRenderRoot() { return this; }

  connectedCallback() {
    super.connectedCallback();
    if (this.ws && this.autoConnect) {
      this.doConnect();
    }
  }

  render() {
    return html`
      <div class="flex flex-col h-screen bg-[var(--background)] text-[var(--foreground)]">
        <!-- Header -->
        <header class="flex items-center justify-between px-4 py-2 border-b border-[var(--border)]">
          <h1 class="text-lg font-semibold">ACP Client</h1>
          <div class="flex items-center gap-3">
            <acp-status
              .connectionState=${this.connectionState}
              .sessionState=${this.sessionState}
            ></acp-status>
            <theme-toggle></theme-toggle>
          </div>
        </header>

        <!-- Chat area -->
        <acp-chat
          .messages=${this.messages}
          .toolCalls=${this.toolCalls}
          .permissions=${this.permissions}
          .streamingParts=${this.streamingParts}
          .streaming=${this.streaming}
          @approve=${this.onApprove}
          @deny=${this.onDeny}
        ></acp-chat>

        <!-- Input -->
        <acp-input
          .disabled=${this.sessionState !== 'idle'}
          .streaming=${this.streaming}
          @send=${this.onSend}
          @stop=${this.onStop}
        ></acp-input>
      </div>
    `;
  }

  async doConnect() {
    this.conn = new AcpConnection({ url: this.ws });
    this.session = new AcpSession(this.conn);

    this.conn.on('state', (s: unknown) => {
      this.connectionState = s as ConnectionState;
    });

    this.session.on('session:state', (s: unknown) => {
      this.sessionState = s as SessionState;
      this.streaming = s === 'streaming';
    });

    this.session.on('message', (msg: unknown) => {
      this.messages = [...this.messages, msg as AcpMessage];
      this.streamingParts = [];
    });

    this.session.on('stream:chunk', (chunk: unknown) => {
      const c = chunk as AcpStreamChunk;
      this.streamingParts = [...this.streamingParts, c.delta];
    });

    this.session.on('stream:end', () => {
      this.streamingParts = [];
    });

    this.session.on('tool:call', (tc: unknown) => {
      this.toolCalls = [...this.toolCalls, tc as AcpToolCall];
    });

    this.session.on('tool:update', (tc: unknown) => {
      const updated = tc as AcpToolCall;
      this.toolCalls = this.toolCalls.map(t =>
        t.toolCallId === updated.toolCallId ? updated : t,
      );
    });

    this.session.on('permission:request', (pr: unknown) => {
      this.permissions = [...this.permissions, pr as AcpPermissionRequest];
    });

    this.conn.connect();

    // Wait for connection, then initialize + create session
    const waitConnected = () => new Promise<void>(resolve => {
      if (this.connectionState === 'connected') return resolve();
      const handler = (s: unknown) => {
        if (s === 'connected') { this.conn.off('state', handler); resolve(); }
      };
      this.conn.on('state', handler);
    });

    await waitConnected();
    await this.session.initialize();
    await this.session.createSession();
  }

  private async onSend(e: CustomEvent<string>) {
    try {
      await this.session.prompt(e.detail);
    } catch (err) {
      console.error('Prompt failed:', err);
    }
  }

  private async onStop() {
    await this.session.cancel();
  }

  private async onApprove(e: CustomEvent<string>) {
    await this.session.approvePermission(e.detail);
    this.permissions = this.permissions.filter(p => p.permissionId !== e.detail);
  }

  private async onDeny(e: CustomEvent<string>) {
    await this.session.denyPermission(e.detail);
    this.permissions = this.permissions.filter(p => p.permissionId !== e.detail);
  }
}
