import { Button } from './parts';

export function Loading({ progress, error, onRetry }: { progress: number; error: string | null; onRetry: () => void }) {
  return (
    <div className="loading">
      <div className="loading-sign sign">
        <h1>Call of Yetis</h1>
        {error ? (
          <>
            <p role="alert">The mountain didn't load. {error}</p>
            <Button kind="main" onClick={onRetry}>Try again</Button>
          </>
        ) : (
          <>
            <p>Loading the mountain</p>
            <div className="cable" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <div className="cable-done" style={{ width: `${progress * 100}%` }} />
              <div className="chair" style={{ left: `${progress * 100}%` }} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function RotateGate() {
  return (
    <div className="rotate-gate">
      <div className="sign">
        <h2>Turn your phone sideways</h2>
        <p>The slope is wider than it is tall.</p>
      </div>
    </div>
  );
}
