import { LitElement, html, css } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { AcpMessage, AcpToolCall, AcpPermissionRequest } from '@acp-web/protocol';
import { groupMessages } from '../utils/group-messages.js';
import './acp-message.js';
import './acp-tool-call.js';
import './acp-permission.js';

/**
 * <acp-chat> — Scrollable chat feed.
 * Renders messages and tool calls in order.
 * Auto-scrolls to the bottom unless the user has scrolled up.
 */
@customElement('acp-chat')
export class AcpChat extends LitElement {
  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
      flex: 1;
      overflow: hidden;
    }
    .feed {
      flex: 1;
      overflow-y: auto;
      padding: 1rem;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      scroll-behavior: smooth;
    }
    .feed::-webkit-scrollbar { width: 6px; }
    .feed::-webkit-scrollbar-thumb {
      background: var(--border);
      border-radius: 3px;
    }
    .permissions {
      padding: 0 1rem 0.5rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .scroll-btn {
      position: absolute;
      bottom: 1rem;
      right: 1rem;
      background: var(--primary);
      color: var(--primary-foreground);
      border: none;
      border-radius: 9999px;
      padding: 0.375rem 0.75rem;
      cursor: pointer;
      font-size: 0.75rem;
      opacity: 0.9;
    }
    .empty {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--muted-foreground);
      font-size: 0.875rem;
    }
  `;

  @property({ type: Array }) messages: AcpMessage[] = [];
  @property({ type: Array }) toolCalls: AcpToolCall[] = [];
  @property({ type: Array }) permissions: AcpPermissionRequest[] = [];
  @property({ type: Boolean }) streaming = false;

  @state() private userScrolledUp = false;

  private feedEl: HTMLElement | null = null;

  private handleScroll(): void {
    if (!this.feedEl) return;
    const { scrollTop, scrollHeight, clientHeight } = this.feedEl;
    const atBottom = scrollHeight - scrollTop - clientHeight < 80;
    this.userScrolledUp = !atBottom;
  }

  private scrollToBottom(): void {
    if (!this.feedEl) return;
    this.feedEl.scrollTop = this.feedEl.scrollHeight;
    this.userScrolledUp = false;
  }

  updated(): void {
    if (!this.feedEl) {
      this.feedEl = this.renderRoot.querySelector('.feed');
    }
    if (!this.userScrolledUp) {
      this.feedEl?.scrollTo({ top: this.feedEl.scrollHeight, behavior: 'smooth' });
    }
  }

  private handlePermissionApprove(e: CustomEvent): void {
    this.dispatchEvent(new CustomEvent('permission:approve', { detail: e.detail, bubbles: true, composed: true }));
  }

  private handlePermissionDeny(e: CustomEvent): void {
    this.dispatchEvent(new CustomEvent('permission:deny', { detail: e.detail, bubbles: true, composed: true }));
  }

  render() {
    const groups = groupMessages(this.messages, this.toolCalls);

    return html`
      ${this.permissions.length > 0
        ? html`
          <div class="permissions">
            ${this.permissions.map(
              (req) => html`
                <acp-permission
                  .request=${req}
                  @approve=${this.handlePermissionApprove}
                  @deny=${this.handlePermissionDeny}
                ></acp-permission>
              `,
            )}
          </div>`
        : ''}

      <div class="feed" @scroll=${this.handleScroll}>
        ${groups.length === 0
          ? html`<div class="empty">Start a conversation…</div>`
          : groups.map((g, i) => {
              if (g.type === 'message') {
                const isLast = i === groups.length - 1;
                return html`
                  <acp-message
                    .role=${g.item.role}
                    .content=${g.item.content}
                    .streaming=${this.streaming && isLast}
                  ></acp-message>
                `;
              } else {
                return html`
                  <acp-tool-call
                    .name=${g.item.name}
                    .status=${g.item.status}
                    .input=${g.item.input}
                    .output=${g.item.output ?? ''}
                    .error=${g.item.error ?? ''}
                  ></acp-tool-call>
                `;
              }
            })}
      </div>

      ${this.userScrolledUp
        ? html`<button class="scroll-btn" @click=${this.scrollToBottom}>↓ Latest</button>`
        : ''}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'acp-chat': AcpChat;
  }
}
