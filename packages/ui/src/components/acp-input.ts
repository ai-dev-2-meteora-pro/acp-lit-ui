import { LitElement, html } from 'lit';
import { customElement, property, state, query } from 'lit/decorators.js';
import { Textarea } from '@mariozechner/mini-lit/dist/Textarea.js';
import { Button } from '@mariozechner/mini-lit/dist/Button.js';
import { icon } from '@mariozechner/mini-lit/dist/icons.js';
import { Send, Square } from 'lucide';

@customElement('acp-input')
export class AcpInput extends LitElement {
  @property({ type: Boolean }) disabled = false;
  @property({ type: Boolean }) streaming = false;
  @state() private value = '';

  createRenderRoot() { return this; }

  render() {
    return html`
      <div class="flex gap-2 items-end p-4 border-t border-[var(--border)] bg-[var(--background)]">
        <div class="flex-1">
          ${Textarea({
            value: this.value,
            placeholder: 'Type a message... (Ctrl+Enter to send)',
            rows: 2,
            disabled: this.disabled,
            onInput: (e: Event) => { this.value = (e.target as HTMLTextAreaElement).value; },
            className: 'w-full resize-none',
          })}
        </div>
        ${this.streaming
          ? Button({
              variant: 'destructive',
              size: 'icon',
              onClick: () => this.dispatchEvent(new CustomEvent('stop', { bubbles: true, composed: true })),
              children: icon(Square, 'sm'),
              title: 'Stop',
            })
          : Button({
              variant: 'default',
              size: 'icon',
              disabled: this.disabled || !this.value.trim(),
              onClick: () => this.send(),
              children: icon(Send, 'sm'),
              title: 'Send',
            })
        }
      </div>
    `;
  }

  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('keydown', this.onKeydown);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this.onKeydown);
  }

  private onKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && e.ctrlKey && this.value.trim() && !this.disabled) {
      e.preventDefault();
      this.send();
    }
  };

  private send() {
    const text = this.value.trim();
    if (!text) return;
    this.dispatchEvent(new CustomEvent('send', { detail: text, bubbles: true, composed: true }));
    this.value = '';
  }
}
