import { LitElement, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { Badge } from '@mariozechner/mini-lit/dist/Badge.js';
import type { ConnectionState, SessionState } from '@acp-web/protocol';

@customElement('acp-status')
export class AcpStatus extends LitElement {
  @property() connectionState: ConnectionState = 'disconnected';
  @property() sessionState: SessionState = 'none';

  createRenderRoot() { return this; }

  render() {
    const variant = this.connectionState === 'connected' ? 'default'
      : this.connectionState === 'error' ? 'destructive'
      : 'secondary';

    const label = this.connectionState === 'connected'
      ? this.sessionState === 'streaming' ? 'Streaming'
        : this.sessionState === 'prompting' ? 'Thinking'
        : 'Connected'
      : this.connectionState === 'connecting' ? 'Connecting...'
      : this.connectionState === 'error' ? 'Disconnected'
      : 'Offline';

    const dotColor = this.connectionState === 'connected' ? 'bg-green-500'
      : this.connectionState === 'error' ? 'bg-red-500'
      : this.connectionState === 'connecting' ? 'bg-yellow-500'
      : 'bg-gray-400';

    return html`
      <div class="flex items-center gap-2">
        ${Badge({
          variant,
          children: html`
            <span class="inline-block w-2 h-2 rounded-full ${dotColor}"></span>
            <span class="ml-1">${label}</span>
          `,
        })}
      </div>
    `;
  }
}
