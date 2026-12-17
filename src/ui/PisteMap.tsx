import { useEffect, useRef } from 'react';
import type { View } from '../game/Game';
import { BASES, BOOMBOX, BOXES, RAMPS, type Zone } from '../shared/map';
import type { PlayerState, Team } from '../shared/types';

const ZONE: Record<Zone, string> = { B: '#5FC9B8', T: '#D98A55', I: '#7FC4E6', D: '#E5B04A', H: '#B08BD0', E: '#5C7F78' };
/** metres from the middle of the map to its edge */
const RANGE = 21;
const HIDDEN = new Set(['roof', 'lintel', 'rail', 'crystal', 'sill']);
const shapes = BOXES.filter((b) => !HIDDEN.has(b.kind) && b.y - b.h / 2 < 2.4);

export interface Ping {
  id: string;
  until: number;
}

/** Heading-up map. Opponents show for two seconds after they fire. */
export function PisteMap({ view, players, localId, pings, team, side }: { view: View; players: { current: PlayerState[] }; localId: string | null; pings: { current: Ping[] }; team: Team | null; side: [number, number] | undefined }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ours = team !== null && side ? side[team] : -1;
  useEffect(() => {
    const canvas = ref.current!;
    const c = canvas.getContext('2d')!;
    let raf = 0;
    let last = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < 32) return;
      last = now;
      const css = canvas.clientWidth, dpr = Math.min(2, devicePixelRatio || 1);
      if (canvas.width !== Math.round(css * dpr)) canvas.width = canvas.height = Math.round(css * dpr);
      const half = canvas.width / 2, k = half / RANGE;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.translate(half, half);
      c.rotate(view.yaw);
      c.scale(k, k);
      c.translate(-view.x, -view.z);
      for (const b of shapes) {
        if (Math.hypot(b.x - view.x, b.z - view.z) > RANGE * 1.5 + Math.max(b.w, b.d)) continue;
        c.fillStyle = ZONE[b.zone];
        c.globalAlpha = b.kind === 'slab' ? 0.16 : 0.9;
        c.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d);
      }
      c.globalAlpha = 0.35;
      for (const r of RAMPS) {
        c.fillStyle = ZONE[r.zone];
        c.fillRect(r.x0, Math.min(r.from, r.to), r.x1 - r.x0, Math.abs(r.to - r.from));
      }
      if (ours >= 0) {
        c.globalAlpha = 0.3;
        BASES.forEach((b, i) => {
          c.fillStyle = i === ours ? '#4FA8FF' : '#FF4B3E';
          c.beginPath();
          c.arc(b.x, b.z, 8, 0, Math.PI * 2);
          c.fill();
        });
      }
      c.globalAlpha = 1;
      if (ours < 0) {
        c.strokeStyle = '#FFC02E';
        c.lineWidth = 0.35;
        c.beginPath();
        c.arc(BOOMBOX.x, BOOMBOX.z, BOOMBOX.radius, 0, Math.PI * 2);
        c.stroke();
      }
      for (const p of players.current) {
        if (ours < 0 || p.team !== team || p.id === localId || !p.alive) continue;
        c.fillStyle = '#4FA8FF';
        c.beginPath();
        c.arc(p.position.x, p.position.z, 0.95, 0, Math.PI * 2);
        c.fill();
      }
      for (const ping of pings.current) {
        const p = players.current.find((q) => q.id === ping.id && q.alive);
        if (!p || p.id === localId || (ours >= 0 && p.team === team) || now > ping.until) continue;
        c.fillStyle = '#FF6B5E';
        c.beginPath();
        c.arc(p.position.x, p.position.z, 0.95, 0, Math.PI * 2);
        c.fill();
      }
      // boombox marker, pinned to the rim when it is out of range
      c.setTransform(1, 0, 0, 1, half, half);
      const dx = BOOMBOX.x - view.x, dz = BOOMBOX.z - view.z, cos = Math.cos(view.yaw), sin = Math.sin(view.yaw);
      const mx = (dx * cos - dz * sin) * k, my = (dx * sin + dz * cos) * k;
      const lim = half - 9 * dpr, out = Math.max(Math.abs(mx), Math.abs(my)) / lim, f = out > 1 ? 1 / out : 1;
      c.fillStyle = '#FFC02E';
      if (ours < 0) c.fillRect(mx * f - 4 * dpr, my * f - 3 * dpr, 8 * dpr, 6 * dpr);
      // you
      c.fillStyle = '#FAF7F2';
      c.strokeStyle = '#17191C';
      c.lineWidth = 1.5 * dpr;
      c.beginPath();
      c.moveTo(0, -8 * dpr);
      c.lineTo(6 * dpr, 7 * dpr);
      c.lineTo(0, 3.5 * dpr);
      c.lineTo(-6 * dpr, 7 * dpr);
      c.closePath();
      c.fill();
      c.stroke();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [view, players, localId, pings, team, ours]);
  return <div className="map sign"><canvas ref={ref} aria-label="Map" /></div>;
}
