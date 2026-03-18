import { LitElement, html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { ToolCallStatus } from '@acp-web/protocol';

/**
 * <acp-tool-call> — Collapsible card showing a tool call lifecycle.
 * Shows name, status badge, input (JSON), and output on expand.
 */
@customElement('acp-tool-call')
export class AcpToolCall extends LitElement {
  static styles = css`
    :host {
      display: block;
    }
    .card {
      background: var(--acp-tool-bg, var(--card));
      border: 1px solid var(--border);
      border-radius: 0.5rem;
      overflow: hidden;
      font-size: 0.875rem;
    }
    .header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.75rem;
      cursor: pointer;
      user-select: none;
    }
    .header:hover {
      background: color-mix(in srgb, var(--accent) 30%, transparent);
    }
    .name {
      flex: 1;
      font-weight: 500;
      font-family: monospace;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.125rem 0.5rem;
      border-radius: 9999px;
      font-size: 0.7rem;
      font-weight: 600;
      text-transform: uppercase;
    }
    .badge.running { background: var(--primary); color: var(--primary-foreground); }
    .badge.pending  { background: var(--muted); color: var(--muted-foreground); }
    .badge.done     { background: var(--secondary); color: var(--secondary-foreground); }
    .badge.error    { background: var(--destructive); color: var(--destructive-foreground); }
    .body {
      border-top: 1px solid var(--border);
      padding: 0.75rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .label {
      font-size: 0.7rem;
      font-weight: 600;
      text-transform: uppercase;
      opacity: 0.5;
      margin-bottom: 0.25rem;
    }
    .chevron {
      transition: transform 0.2s;
    }
    .chevron.open {
      transform: rotate(180deg);
    }
  `;

  @property({ type: String }) name = '';
  @property({ type: String }) status: ToolCallStatus = 'pending';
  @property({ type: Object }) input: unknown = null;
  @property({ type: String }) output = '';
  @property({ type: String }) error = '';

  @state() private expanded = false;

  private statusIcon(): string {
    return { pending: '⏳', running: '⚙️', done: '✅', error: '❌' }[this.status] ?? '?';
  }

  render() {
    return html`
      <div class="card">
        <div
          class="header"
          role="button"
          tabindex="0"
          aria-expanded=${this.expanded}
          @click=${() => { this.expanded = !this.expanded; }}
          @keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') this.expanded = !this.expanded; }}
        >
          <span>🔧</span>
          <span class="name">${this.name}</span>
          <span class="badge ${this.status}">${this.statusIcon()} ${this.status}</span>
          <span class="chevron ${this.expanded ? 'open' : ''}">▾</span>
        </div>
        ${this.expanded
          ? html`
            <div class="body">
              ${this.input
                ? html`
                  <div>
                    <div class="label">Input</div>
                    <code-block
                      .code=${JSON.stringify(this.input, null, 2)}
                      language="json"
                    ></code-block>
                  </div>`
                : ''}
              ${this.output
                ? html`
                  <div>
                    <div class="label">Output</div>
                    <code-block
                      .code=${this.output}
                      language="text"
                    ></code-block>
                  </div>`
                : ''}
              ${this.error
                ? html`
                  <div>
                    <div class="label" style="color: var(--destructive)">Error</div>
                    <code-block
                      .code=${this.error}
                      language="text"
                    ></code-block>
                  </div>`
                : ''}
            </div>`
          : ''}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'acp-tool-call': AcpToolCall;
  }
}
