import { LitElement, html, css } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { MessageRole, AcpMessageContent } from '@acp-web/protocol';

/**
 * <acp-message> — Renders a single chat message bubble.
 * Role determines the visual style; text content is rendered via MarkdownBlock.
 */
@customElement('acp-message')
export class AcpMessage extends LitElement {
  static styles = css`
    :host {
      display: block;
    }
    .bubble {
      padding: 0.75rem 1rem;
      border-radius: 0.75rem;
      max-width: 80%;
      word-break: break-word;
    }
    .bubble.user {
      background: var(--acp-user-bg, var(--muted));
      margin-left: auto;
      text-align: right;
    }
    .bubble.agent {
      background: var(--acp-agent-bg, var(--card));
      margin-right: auto;
    }
    .bubble.thought {
      background: var(--acp-thought-bg, var(--card));
      margin-right: auto;
      font-style: italic;
      opacity: 0.75;
    }
    .bubble.system {
      background: transparent;
      margin: 0 auto;
      font-size: 0.75rem;
      opacity: 0.5;
      text-align: center;
      max-width: 100%;
    }
    .role-label {
      font-size: 0.65rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      opacity: 0.5;
      margin-bottom: 0.25rem;
    }
  `;

  @property({ type: String }) role: MessageRole = 'agent';
  @property({ type: Array }) content: AcpMessageContent[] = [];
  @property({ type: Boolean }) streaming = false;

  private get textContent_(): string {
    return this.content
      .filter((c) => c.type === 'text')
      .map((c) => (c as { type: 'text'; text: string }).text)
      .join('');
  }

  render() {
    const roleLabel = this.role === 'thought' ? '💭 Thought' : this.role;
    return html`
      <div class="bubble ${this.role}">
        ${this.role !== 'user'
          ? html`<div class="role-label">${roleLabel}</div>`
          : ''}
        <markdown-block
          .content=${this.textContent_}
          .isThinking=${this.role === 'thought'}
        ></markdown-block>
        ${this.streaming
          ? html`<span style="animation: blink 1s step-end infinite; color: var(--acp-streaming-cursor);">▊</span>`
          : ''}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'acp-message': AcpMessage;
  }
}
