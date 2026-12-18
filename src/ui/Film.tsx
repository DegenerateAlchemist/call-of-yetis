import { useEffect, useState } from 'react';
import type { Caption } from '../game/story/ScenePlayer';
import { LOOKS } from '../shared/looks';

/** Bars, captions and the way out, over the film the game is acting out. */
export function Film({ caption, off, onOff, onSkip }: { caption: Caption | null; off: boolean; onOff: (off: boolean) => void; onSkip: () => void }) {
  const [hide, setHide] = useState(off);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.repeat || (e.target instanceof HTMLInputElement && e.code === 'Space')) return; if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'Space') { e.preventDefault(); onSkip(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSkip]);
  return (
    <div className="scene">
      <div className="bar" />
      {caption?.title && <h2 key={caption.text} className="scene-title">{caption.text}</h2>}
      <div className="bar bar-low" aria-live="polite">
        {caption && caption.who !== null && <p key={caption.text} className="says"><b style={{ background: LOOKS[caption.who].color }}>{LOOKS[caption.who].name}</b>{caption.text}</p>}
      </div>
      <label className="never"><input type="checkbox" checked={hide} onChange={(e) => { setHide(e.target.checked); onOff(e.target.checked); }} />Don't show again</label>
      <button type="button" className="btn skip" onClick={onSkip}>Skip</button>
    </div>
  );
}
