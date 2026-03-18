import { LitElement, html, css } from 'lit';
import { customElement, property, state, query } from 'lit/decorators.js';

/**
 * <acp-input> — Textarea + Send/Stop button for prompt entry.
 * Fires `send` with `{ text }` or `stop` custom events.
 * Ctrl+Enter submits.
 */
@customElement('acp-input')
export class AcpInput extends LitElement {
  static styles = css`
    :host {
      display: block;
    }
    .container {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding: 0.75rem;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 0.75rem;
    }
    textarea {
      width: 100%;
      min-height: 3rem;
      max-height: 12rem;
      resize: vertical;
      background: transparent;
      border: none;
      outline: none;
      font-size: 0.875rem;
      font-family: inherit;
      color: var(--foreground);
      line-height: 1.5;
      box-sizing: border-box;
      padding: 0;
    }
    textarea::placeholder {
      color: var(--muted-foreground);
    }
    .footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 0.5rem;
    }
    .hint {
      font-size: 0.7rem;
      color: var(--muted-foreground);
      margin-right: auto;
    }
    button {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.375rem 0.875rem;
      border-radius: 0.375rem;
      font-size: 0.875rem;
      font-weight: 500;
      cursor: pointer;
      border: 1px solid transparent;
      transition: opacity 0.15s;
    }
    button:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .btn-send {
      background: var(--primary);
      color: var(--primary-foreground);
    }
    .btn-stop {
      background: var(--destructive);
      color: var(--destructive-foreground);
    }
  `;

  /** Whether a prompt is currently being processed */
  @property({ type: Boolean }) prompting = false;
  /** Whether the connection is ready */
  @property({ type: Boolean }) disabled = false;
  /** Placeholder text */
  @property({ type: String }) placeholder = 'Type a message… (Ctrl+Enter to send)';

  @state() private value = '';
  @query('textarea') private textarea!: HTMLTextAreaElement;

  private handleInput(e: Event): void {
    this.value = (e.target as HTMLTextAreaElement).value;
  }

  private handleKeydown(e: KeyboardEvent): void {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      this.handleSend();
    }
  }

  private handleSend(): void {
    const text = this.value.trim();
    if (!text || this.prompting || this.disabled) return;
    this.dispatchEvent(
      new CustomEvent('send', {
        detail: { text },
        bubbles: true,
        composed: true,
      }),
    );
    this.value = '';
    if (this.textarea) this.textarea.value = '';
  }

  private handleStop(): void {
    this.dispatchEvent(
      new CustomEvent('stop', { bubbles: true, composed: true }),
    );
  }

  render() {
    return html`
      <div class="container">
        <textarea
          .value=${this.value}
          placeholder=${this.placeholder}
          ?disabled=${this.disabled}
          @input=${this.handleInput}
          @keydown=${this.handleKeydown}
          rows="2"
          aria-label="Message input"
        ></textarea>
        <div class="footer">
          <span class="hint">Ctrl+Enter to send</span>
          ${this.prompting
            ? html`
              <button class="btn-stop" @click=${this.handleStop}>
                ⏹ Stop
              </button>`
            : html`
              <button
                class="btn-send"
                ?disabled=${!this.value.trim() || this.disabled}
                @click=${this.handleSend}
              >
                ➤ Send
              </button>`}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'acp-input': AcpInput;
  }
}
