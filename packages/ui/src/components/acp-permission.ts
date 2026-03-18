import { LitElement, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { Alert, AlertTitle, AlertDescription } from '@mariozechner/mini-lit/dist/Alert.js';
import { Button } from '@mariozechner/mini-lit/dist/Button.js';

@customElement('acp-permission')
export class AcpPermission extends LitElement {
  @property() permissionId = '';
  @property() toolName = '';
  @property() message = '';
  @property({ type: Object }) input: unknown = null;

  createRenderRoot() { return this; }

  render() {
    return html`
      <div class="mb-3">
        ${Alert({
          variant: 'destructive',
          children: html`
            ${AlertTitle(html`Permission Required`)}
            ${AlertDescription(html`
              <p class="mb-2"><strong>${this.toolName}</strong> wants to execute.</p>
              ${this.message ? html`<p class="mb-2 text-sm">${this.message}</p>` : ''}
              ${this.input ? html`<pre class="text-xs bg-[var(--muted)] p-2 rounded mb-3 overflow-auto max-h-32">${JSON.stringify(this.input, null, 2)}</pre>` : ''}
              <div class="flex gap-2">
                ${Button({
                  variant: 'default',
                  size: 'sm',
                  children: html`Approve`,
                  onClick: () => this.dispatchEvent(new CustomEvent('approve', { detail: this.permissionId, bubbles: true, composed: true })),
                })}
                ${Button({
                  variant: 'destructive',
                  size: 'sm',
                  children: html`Deny`,
                  onClick: () => this.dispatchEvent(new CustomEvent('deny', { detail: this.permissionId, bubbles: true, composed: true })),
                })}
              </div>
            `)}
          `,
        })}
      </div>
    `;
  }
}
