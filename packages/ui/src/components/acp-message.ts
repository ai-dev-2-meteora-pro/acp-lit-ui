import { LitElement, html, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import '@mariozechner/mini-lit/dist/MarkdownBlock.js';
import type { ContentPart } from '@acp-web/protocol';

@customElement('acp-message')
export class AcpMessage extends LitElement {
  @property() role: 'user' | 'agent' = 'user';
  @property({ type: Array }) parts: ContentPart[] = [];
  @property({ type: Boolean }) streaming = false;

  createRenderRoot() { return this; }

  render() {
    const isUser = this.role === 'user';
    const bgClass = isUser ? 'bg-[var(--acp-user-bg)]' : 'bg-[var(--acp-agent-bg)]';
    const alignClass = isUser ? 'ml-12' : 'mr-12';

    return html`
      <div class="flex flex-col gap-1 ${alignClass} mb-3">
        <span class="text-xs text-[var(--muted-foreground)] px-1">
          ${isUser ? 'You' : 'Agent'}
        </span>
        <div class="${bgClass} rounded-lg px-4 py-3 border border-[var(--border)]">
          ${this.parts.map(part => this.renderPart(part))}
          ${this.streaming ? html`<span class="inline-block w-2 h-4 bg-[var(--acp-streaming-cursor)] animate-pulse ml-0.5"></span>` : nothing}
        </div>
      </div>
    `;
  }

  private renderPart(part: ContentPart) {
    switch (part.type) {
      case 'text':
        return html`<markdown-block .content=${part.text}></markdown-block>`;
      case 'thought':
        return html`
          <div class="bg-[var(--acp-thought-bg)] rounded px-3 py-2 my-1 text-sm italic text-[var(--muted-foreground)] border-l-2 border-[var(--accent)]">
            <markdown-block .content=${part.thought} .isThinking=${true}></markdown-block>
          </div>
        `;
      case 'code':
        return html`<code-block .code=${part.code} .language=${part.language ?? 'text'}></code-block>`;
      default:
        return nothing;
    }
  }
}
