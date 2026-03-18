import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { ConnectionState, SessionState } from '@acp-web/protocol';

/**
 * <acp-status> — Small connection-status indicator badge.
 */
@customElement('acp-status')
export class AcpStatus extends LitElement {
  static styles = css`
    :host {
      display: inline-flex;
      align-items: center;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.2rem 0.6rem;
      border-radius: 9999px;
      font-size: 0.7rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .dot {
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .connected    { background: color-mix(in srgb, #22c55e 15%, var(--card)); color: #16a34a; }
    .connected .dot { background: #22c55e; }
    .connecting   { background: color-mix(in srgb, #f59e0b 15%, var(--card)); color: #d97706; }
    .connecting .dot { background: #f59e0b; animation: pulse 1.2s ease-in-out infinite; }
    .reconnecting { background: color-mix(in srgb, #f59e0b 15%, var(--card)); color: #d97706; }
    .reconnecting .dot { background: #f59e0b; animation: pulse 0.6s ease-in-out infinite; }
    .disconnected { background: color-mix(in srgb, #ef4444 15%, var(--card)); color: #dc2626; }
    .disconnected .dot { background: #ef4444; }
    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.2; }
    }
  `;

  @property({ type: String }) connectionState: ConnectionState = 'disconnected';
  @property({ type: String }) sessionState: SessionState = 'disconnected';

  private get label(): string {
    if (this.connectionState === 'disconnected') return 'Disconnected';
    if (this.connectionState === 'connecting') return 'Connecting…';
    if (this.connectionState === 'reconnecting') return 'Reconnecting…';
    // connected — show session state
    switch (this.sessionState) {
      case 'creating': return 'Initializing…';
      case 'loading': return 'Loading session…';
      case 'idle': return 'Ready';
      case 'prompting': return 'Thinking…';
      case 'suspended': return 'Suspended';
      default: return 'Connected';
    }
  }

  render() {
    return html`
      <span class="badge ${this.connectionState}">
        <span class="dot"></span>
        ${this.label}
      </span>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'acp-status': AcpStatus;
  }
}
