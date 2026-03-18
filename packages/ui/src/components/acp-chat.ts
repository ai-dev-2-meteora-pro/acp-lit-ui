import { LitElement, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import type { AcpMessage, AcpToolCall, AcpPermissionRequest, ContentPart } from '@acp-web/protocol';
import './acp-message.js';
import './acp-tool-call.js';
import './acp-permission.js';

@customElement('acp-chat')
export class AcpChat extends LitElement {
  @property({ type: Array }) messages: AcpMessage[] = [];
  @property({ type: Array }) toolCalls: AcpToolCall[] = [];
  @property({ type: Array }) permissions: AcpPermissionRequest[] = [];
  @property({ type: Array }) streamingParts: ContentPart[] = [];
  @property({ type: Boolean }) streaming = false;
  @state() private userScrolled = false;

  createRenderRoot() { return this; }

  render() {
    return html`
      <div class="flex-1 overflow-y-auto p-4" id="chat-scroll"
           @scroll=${this.onScroll}>
        <div class="max-w-[var(--acp-max-width)] mx-auto">
          ${this.messages.map(msg => html`
            <acp-message
              .role=${msg.role}
              .parts=${msg.content}
            ></acp-message>
          `)}

          ${this.streaming && this.streamingParts.length > 0 ? html`
            <acp-message
              role="agent"
              .parts=${this.streamingParts}
              .streaming=${true}
            ></acp-message>
          ` : nothing}

          ${this.toolCalls.map(tc => html`
            <acp-tool-call
              .name=${tc.name}
              .status=${tc.status}
              .input=${tc.input}
              .output=${tc.output ?? ''}
            ></acp-tool-call>
          `)}

          ${this.permissions.map(pr => html`
            <acp-permission
              .permissionId=${pr.permissionId}
              .toolName=${pr.toolName}
              .message=${pr.message ?? ''}
              .input=${pr.input}
            ></acp-permission>
          `)}
        </div>
      </div>
    `;
  }

  updated() {
    if (!this.userScrolled) {
      this.scrollToBottom();
    }
  }

  private scrollToBottom() {
    const el = this.querySelector('#chat-scroll');
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }

  private onScroll(e: Event) {
    const el = e.target as HTMLElement;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    this.userScrolled = !atBottom;
  }
}
