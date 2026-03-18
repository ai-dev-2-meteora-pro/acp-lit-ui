import { LitElement, html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { AcpSession } from '@acp-web/protocol';
import type {
  AcpPermissionRequest,
  AcpToolCall,
  ConnectionState,
  SessionState,
  AcpMessage,
} from '@acp-web/protocol';
import './acp-chat.js';
import './acp-input.js';
import './acp-status.js';

/**
 * <acp-app> — Root shell component.
 * Connects to an ACP agent via WebSocket and wires all child components.
 *
 * Attributes:
 *   ws          — WebSocket URL (required)
 *   auto-connect — boolean, connect on mount
 */
@customElement('acp-app')
export class AcpApp extends LitElement {
  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
      background: var(--background);
      color: var(--foreground);
      font-family: var(--font-sans, system-ui, sans-serif);
    }
    header {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      border-bottom: 1px solid var(--border);
      flex-shrink: 0;
    }
    .title {
      font-weight: 600;
      font-size: 1rem;
      flex: 1;
    }
    main {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-height: 0;
      position: relative;
    }
    footer {
      padding: 0.75rem;
      border-top: 1px solid var(--border);
      flex-shrink: 0;
    }
  `;

  @property({ type: String }) ws = '';
  @property({ type: Boolean, attribute: 'auto-connect' }) autoConnect = false;

  @state() connectionState: ConnectionState = 'disconnected';
  @state() sessionState: SessionState = 'disconnected';
  @state() messages: AcpMessage[] = [];
  @state() toolCalls: AcpToolCall[] = [];
  @state() permissions: AcpPermissionRequest[] = [];
  @state() streaming = false;

  private session: AcpSession | null = null;

  connectedCallback(): void {
    super.connectedCallback();
    if (this.autoConnect && this.ws) {
      this.initSession();
    }
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.session?.disconnect();
  }

  private initSession(): void {
    if (this.session) {
      this.session.disconnect();
    }
    this.session = new AcpSession({ url: this.ws });

    this.session.addEventListener('connection:state', (ev) => {
      this.connectionState = (ev as CustomEvent<{ state: ConnectionState }>).detail.state;
    });

    this.session.addEventListener('session:state', (ev) => {
      this.sessionState = (ev as CustomEvent<{ state: SessionState }>).detail.state;
    });

    this.session.addEventListener('message:chunk', () => {
      this.messages = [...this.session!.messages];
      this.streaming = true;
    });

    this.session.addEventListener('message:done', () => {
      this.messages = [...this.session!.messages];
    });

    this.session.addEventListener('tool:call', () => {
      this.toolCalls = [...this.session!.toolCalls];
    });

    this.session.addEventListener('tool:result', () => {
      this.toolCalls = [...this.session!.toolCalls];
    });

    this.session.addEventListener('permission:request', () => {
      this.permissions = [...this.session!.pendingPermissions];
    });

    this.session.addEventListener('turn:done', () => {
      this.streaming = false;
      this.messages = [...this.session!.messages];
    });

    this.session.addEventListener('turn:error', () => {
      this.streaming = false;
    });

    this.session.connect();
  }

  private async handleSend(e: CustomEvent<{ text: string }>): Promise<void> {
    const text = e.detail.text;
    if (!this.session || this.sessionState !== 'idle') return;

    try {
      await this.session.sendPrompt(text);
      // After sendPrompt, the session has added the user message; sync to UI
      this.messages = [...this.session.messages];
    } catch (err) {
      console.error('Failed to send prompt:', err);
    }
  }

  private async handleStop(): Promise<void> {
    if (!this.session) return;
    try {
      await this.session.cancelSession();
    } catch (err) {
      console.error('Failed to stop:', err);
    }
  }

  private async handlePermissionApprove(e: CustomEvent<{ permissionId: string }>): Promise<void> {
    if (!this.session) return;
    try {
      await this.session.respondToPermission(e.detail.permissionId, true);
      this.permissions = [...this.session.pendingPermissions];
    } catch (err) {
      console.error('Failed to approve permission:', err);
    }
  }

  private async handlePermissionDeny(e: CustomEvent<{ permissionId: string }>): Promise<void> {
    if (!this.session) return;
    try {
      await this.session.respondToPermission(e.detail.permissionId, false);
      this.permissions = [...this.session.pendingPermissions];
    } catch (err) {
      console.error('Failed to deny permission:', err);
    }
  }

  render() {
    return html`
      <header>
        <span class="title">ACP Web Client</span>
        <acp-status
          .connectionState=${this.connectionState}
          .sessionState=${this.sessionState}
        ></acp-status>
        <theme-toggle></theme-toggle>
      </header>

      <main>
        <acp-chat
          .messages=${this.messages}
          .toolCalls=${this.toolCalls}
          .permissions=${this.permissions}
          .streaming=${this.streaming}
          @permission:approve=${this.handlePermissionApprove}
          @permission:deny=${this.handlePermissionDeny}
        ></acp-chat>
      </main>

      <footer>
        <acp-input
          .prompting=${this.sessionState === 'prompting'}
          .disabled=${this.sessionState !== 'idle'}
          @send=${this.handleSend}
          @stop=${this.handleStop}
        ></acp-input>
      </footer>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'acp-app': AcpApp;
  }
}
