import { useEffect, useState } from 'react';

export function useNow(interval = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), interval);
    return () => window.clearInterval(id);
  }, [interval]);
  return now;
}

export function useCountdown(deadline: number | null): { seconds: number; progress: number } {
  const now = useNow(500);
  if (!deadline) return { seconds: 0, progress: 0 };
  const remaining = Math.max(0, deadline - now);
  return {
    seconds: Math.ceil(remaining / 1000),
    progress: Math.max(0, Math.min(1, remaining / 45_000))
  };
}

export function CountdownLine({ deadline }: { deadline: number | null }) {
  const { seconds, progress } = useCountdown(deadline);
  if (!deadline) return null;
  return (
    <div className="flex items-center gap-2">
      <div className="timer-line flex-1">
        <span style={{ width: `${Math.max(4, progress * 100)}%` }} />
      </div>
      <span className="text-[0.63rem] font-extrabold tabular-nums text-[var(--muted)]">{seconds}s</span>
    </div>
  );
}
