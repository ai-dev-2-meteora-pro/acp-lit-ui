import { LitElement, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { Card } from '@mariozechner/mini-lit/dist/Card.js';
import { Badge } from '@mariozechner/mini-lit/dist/Badge.js';
import { icon } from '@mariozechner/mini-lit/dist/icons.js';
import '@mariozechner/mini-lit/dist/CodeBlock.js';
import { Wrench, Check, Loader, AlertTriangle } from 'lucide';

@customElement('acp-tool-call')
export class AcpToolCallElement extends LitElement {
  @property() name = '';
  @property() status: 'pending' | 'running' | 'done' | 'error' = 'pending';
  @property({ type: Object }) input: unknown = null;
  @property() output = '';
  @state() private expanded = false;

  createRenderRoot() { return this; }

  render() {
    const statusIcon = {
      pending: icon(Loader, 'sm'),
      running: icon(Loader, 'sm'),
      done: icon(Check, 'sm'),
      error: icon(AlertTriangle, 'sm'),
    }[this.status];

    const badgeVariant = this.status === 'error' ? 'destructive' as const : 'secondary' as const;

    return html`
      <div class="mb-2">
        ${Card(html`
          <div class="flex items-center gap-2 p-3 cursor-pointer select-none"
               @click=${() => { this.expanded = !this.expanded; }}>
            ${icon(Wrench, 'sm')}
            <span class="font-medium flex-1 text-sm">${this.name}</span>
            ${Badge({ variant: badgeVariant, children: html`${statusIcon} <span class="ml-1">${this.status}</span>` })}
          </div>
          ${this.expanded ? html`
            <div class="border-t border-[var(--border)] p-3 space-y-2">
              ${this.input ? html`
                <code-block .code=${JSON.stringify(this.input, null, 2)} language="json"></code-block>
              ` : nothing}
              ${this.output ? html`
                <code-block .code=${this.output} language="text"></code-block>
              ` : nothing}
            </div>
          ` : nothing}
        `)}
      </div>
    `;
  }
}
