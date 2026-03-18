import { LitElement, html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { AcpPermissionRequest } from '@acp-web/protocol';

/**
 * <acp-permission> — Banner asking the user to approve or deny a tool permission.
 * Fires `approve` or `deny` custom events with `permissionId` in detail.
 * Auto-denies after `timeoutMs` if set.
 */
@customElement('acp-permission')
export class AcpPermission extends LitElement {
  static styles = css`
    :host {
      display: block;
    }
    .banner {
      background: color-mix(in srgb, var(--warning, #f59e0b) 10%, var(--card));
      border: 1px solid color-mix(in srgb, var(--warning, #f59e0b) 40%, transparent);
      border-radius: 0.5rem;
      padding: 1rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .title {
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .description {
      font-size: 0.875rem;
      opacity: 0.85;
    }
    .tool-name {
      font-family: monospace;
      font-size: 0.8rem;
      background: color-mix(in srgb, var(--muted) 50%, transparent);
      padding: 0.1rem 0.4rem;
      border-radius: 0.25rem;
    }
    .actions {
      display: flex;
      gap: 0.5rem;
      margin-top: 0.25rem;
    }
    .timer {
      font-size: 0.7rem;
      opacity: 0.5;
      margin-left: auto;
      align-self: center;
    }
    button {
      padding: 0.375rem 0.875rem;
      border-radius: 0.375rem;
      font-size: 0.875rem;
      font-weight: 500;
      cursor: pointer;
      border: 1px solid transparent;
      transition: opacity 0.15s;
    }
    button:hover { opacity: 0.85; }
    .btn-approve {
      background: var(--primary);
      color: var(--primary-foreground);
    }
    .btn-deny {
      background: transparent;
      border-color: var(--border);
      color: var(--foreground);
    }
  `;

  @property({ type: Object }) request: AcpPermissionRequest | null = null;

  @state() private countdown: number | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;

  connectedCallback(): void {
    super.connectedCallback();
    this.startCountdown();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.clearCountdown();
  }

  updated(changed: Map<string, unknown>): void {
    if (changed.has('request')) {
      this.clearCountdown();
      this.startCountdown();
    }
  }

  private startCountdown(): void {
    const req = this.request;
    if (!req?.timeoutMs) return;
    this.countdown = Math.ceil(req.timeoutMs / 1000);
    this.countdownTimer = setInterval(() => {
      if (this.countdown !== null && this.countdown > 0) {
        this.countdown--;
        if (this.countdown <= 0) {
          this.clearCountdown();
          this.deny();
        }
      }
    }, 1000);
  }

  private clearCountdown(): void {
    if (this.countdownTimer !== null) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    this.countdown = null;
  }

  private approve(): void {
    this.clearCountdown();
    this.dispatchEvent(
      new CustomEvent('approve', {
        detail: { permissionId: this.request?.permissionId },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private deny(): void {
    this.clearCountdown();
    this.dispatchEvent(
      new CustomEvent('deny', {
        detail: { permissionId: this.request?.permissionId },
        bubbles: true,
        composed: true,
      }),
    );
  }

  render() {
    if (!this.request) return html``;
    return html`
      <div class="banner" role="alertdialog" aria-live="assertive">
        <div class="title">
          🔐 Permission Request
          ${this.request.toolName
            ? html`<span class="tool-name">${this.request.toolName}</span>`
            : ''}
        </div>
        <div class="description">${this.request.description}</div>
        <div class="actions">
          <button class="btn-approve" @click=${this.approve}>Allow</button>
          <button class="btn-deny" @click=${this.deny}>Deny</button>
          ${this.countdown !== null
            ? html`<span class="timer">Auto-deny in ${this.countdown}s</span>`
            : ''}
        </div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'acp-permission': AcpPermission;
  }
}
