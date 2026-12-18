import { memo, useEffect, useRef, type TouchEvent } from 'react';
import type { Game } from '../game/Game';

type Touch = Game['touch'];
const find = (e: TouchEvent, id: number | undefined) => Array.from(e.changedTouches).find((t) => t.identifier === id);
const DEAD = 0.14;

const ICONS = {
  aim: <><circle cx="16" cy="16" r="9" /><path d="M16 3v8M16 21v8M3 16h8M21 16h8" /></>,
  jump: <path d="M16 26V8M8 15l8-8 8 8" />,
  reload: <><path d="M25 16a9 9 0 1 1-3-6.7" /><path d="M23 4v6h-6" /></>,
  crouch: <path d="M16 6v18M8 17l8 8 8-8" />,
  pause: <path d="M11 7v18M21 7v18" />,
  scores: <path d="M6 9h20M6 16h20M6 23h12" />,
  swap: <path d="M6 12h18l-5-5M26 20H8l5 5" />,
};

export const TouchControls = memo(function TouchControls({ touch, aiming, onScores, onPause }: { touch: Touch; aiming: boolean; onScores: () => void; onPause: () => void }) {
  const pad = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const stick = useRef<{ id: number; cx: number; cy: number; r: number } | null>(null);
  const look = useRef<{ id: number; x: number; y: number } | null>(null);
  const fire = useRef<{ id: number; x: number; y: number } | null>(null);

  // a finger still down when the controls go away must not keep walking or firing
  useEffect(() => () => { touch.stick(0, 0); touch.fire(false); }, [touch]);

  const push = (x: number, y: number) => {
    const s = stick.current!;
    const dx = x - s.cx, dy = y - s.cy, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / s.r);
    if (knob.current) knob.current.style.transform = `translate(${(dx / d) * k * s.r}px, ${(dy / d) * k * s.r}px)`;
    const v = k <= DEAD ? 0 : Math.pow((k - DEAD) / (1 - DEAD), 1.2);
    touch.stick((dx / d) * v, (-dy / d) * v);
  };
  const drop = (e: TouchEvent) => {
    if (!find(e, stick.current?.id)) return;
    stick.current = null;
    if (knob.current) knob.current.style.transform = '';
    touch.stick(0, 0);
  };
  const drag = (ref: typeof look) => (e: TouchEvent) => {
    const t = ref.current && find(e, ref.current.id);
    if (!t || !ref.current) return;
    touch.look(t.clientX - ref.current.x, t.clientY - ref.current.y);
    ref.current.x = t.clientX;
    ref.current.y = t.clientY;
  };
  const endFire = (e: TouchEvent) => {
    if (!find(e, fire.current?.id)) return;
    fire.current = null;
    touch.fire(false);
  };
  const tap = (name: keyof typeof ICONS, label: string, act: () => void, on = false) => (
    <button type="button" aria-label={label} aria-pressed={on} className={`tc tc-${name}`} onTouchStart={(e) => { e.stopPropagation(); act(); }}>
      <svg viewBox="0 0 32 32">{ICONS[name]}</svg>
    </button>
  );

  return (
    <div className="touch">
      <div
        className="look-zone"
        onTouchStart={(e) => { const t = e.changedTouches[0]; look.current ??= { id: t.identifier, x: t.clientX, y: t.clientY }; }}
        onTouchMove={drag(look)}
        onTouchEnd={(e) => { if (find(e, look.current?.id)) look.current = null; }}
        onTouchCancel={() => { look.current = null; }}
      />
      <div
        ref={pad}
        className="stick"
        onTouchStart={(e) => {
          if (stick.current) return;
          const t = e.changedTouches[0], r = pad.current!.getBoundingClientRect();
          stick.current = { id: t.identifier, cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: r.width * 0.36 };
          push(t.clientX, t.clientY);
        }}
        onTouchMove={(e) => { const t = find(e, stick.current?.id); if (t) push(t.clientX, t.clientY); }}
        onTouchEnd={drop}
        onTouchCancel={drop}
      >
        <div ref={knob} className="knob" />
      </div>
      {tap('pause', 'Pause', onPause)}
      {tap('scores', 'Scores', onScores)}
      {tap('aim', 'Aim', touch.aim, aiming)}
      {tap('jump', 'Jump', touch.jump)}
      {tap('crouch', 'Crouch or slide', touch.crouch)}
      {tap('reload', 'Reload', touch.reload)}
      {tap('swap', 'Switch weapon', touch.weapon)}
      <button
        type="button"
        aria-label="Fire"
        className="tc tc-fire"
        onTouchStart={(e) => { if (fire.current) return; const t = e.changedTouches[0]; fire.current = { id: t.identifier, x: t.clientX, y: t.clientY }; touch.fire(true); }}
        onTouchMove={drag(fire)}
        onTouchEnd={endFire}
        onTouchCancel={endFire}
      />
    </div>
  );
});
