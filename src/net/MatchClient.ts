import type { ClientMessage, Mode, ServerMessage, WeaponId } from '../shared/types';

export type LinkState = 'connecting' | 'open' | 'lost';

function socketUrl(): string {
  const wsEnv = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (wsEnv) return wsEnv;
  const apiEnv = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  if (apiEnv) {
    const base = apiEnv.replace(/\/+$/, '').replace(/^http/, 'ws');
    return `${base}/ws`;
  }
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
}

/** One seat in a match. Reconnects with its resume token if the connection drops. */
export class MatchClient {
  private ws: WebSocket | null = null;
  private resume: string | undefined;
  private retry = 0;
  private timer = 0;
  private closed = false;

  constructor(
    private readonly profile: { mode: Mode; name: string; look: number; weapon: WeaponId },
    private readonly onMessage: (msg: ServerMessage) => void,
    private readonly onLink: (state: LinkState) => void,
  ) {
    this.connect();
  }

  send(msg: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  close() {
    this.send({ type: 'leave' });
    this.closed = true;
    window.clearTimeout(this.timer);
    this.ws?.close();
  }

  private connect() {
    this.onLink('connecting');
    const ws = new WebSocket(socketUrl());
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      ws.send(JSON.stringify({ type: 'join', ...this.profile, resume: this.resume } satisfies ClientMessage));
      this.onLink('open');
    };
    ws.onmessage = (e) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(e.data as string) as ServerMessage;
      } catch {
        return;
      }
      if (msg.type === 'welcome') this.resume = msg.resume;
      this.onMessage(msg);
    };
    ws.onclose = () => {
      if (this.closed || this.ws !== ws) return;
      this.onLink('lost');
      this.retry += 1;
      this.timer = window.setTimeout(() => this.connect(), Math.min(4000, 400 * 2 ** this.retry));
    };
  }
}
