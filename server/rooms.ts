import type { WebSocket } from 'ws';
import type { ClientMessage } from '../src/shared/types';
import { Room } from './room';

/** One free for all that anyone can walk into, and as many frontline matches as there are people for. */
export class Rooms {
  private readonly free = new Room('free');
  private frontline: Room[] = [];

  join(ws: WebSocket, msg: Extract<ClientMessage, { type: 'join' }>): { room: Room; playerId: string } {
    const room = this.find(msg);
    return { room, playerId: room.join(ws, msg) };
  }

  private find(msg: Extract<ClientMessage, { type: 'join' }>): Room {
    const { resume } = msg;
    const seat = resume ? [this.free, ...this.frontline].find((r) => r.has(resume)) : undefined;
    if (seat) return seat;
    if (msg.mode !== 'frontline') return this.free;
    for (const r of this.frontline) if (r.humans === 0) r.dispose();
    this.frontline = this.frontline.filter((r) => r.humans > 0);
    let open = this.frontline.find((r) => !r.full);
    if (!open) this.frontline.push((open = new Room('frontline')));
    return open;
  }

  dispose() {
    for (const r of [this.free, ...this.frontline]) r.dispose();
  }
}
