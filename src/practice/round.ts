/** Pure helpers for the practice page (targets and statistics). */

export type PracticeMode = 'all' | 'no5' | 'suits';

export function targetsFor(mode: PracticeMode): number[] {
  if (mode === 'suits') return [2, 4, 6, 8];
  if (mode === 'no5') return [1, 2, 3, 4, 6, 7, 8, 9];
  return [1, 2, 3, 4, 5, 6, 7, 8, 9];
}

/** A random target, never the same as the previous one. */
export function nextTarget(mode: PracticeMode, previous: number | null, random = Math.random): number {
  const pool = targetsFor(mode).filter((t) => t !== previous);
  return pool[Math.floor(random() * pool.length)];
}

export interface Attempt {
  target: number;
  got: number;
}

export interface Summary {
  attempts: number;
  correct: number;
  streak: number;
  bestStreak: number;
  perTarget: Record<number, { attempts: number; correct: number; misreads: Record<number, number> }>;
}

export function summarize(history: Attempt[]): Summary {
  const s: Summary = { attempts: 0, correct: 0, streak: 0, bestStreak: 0, perTarget: {} };
  for (const a of history) {
    s.attempts++;
    const ok = a.target === a.got;
    if (ok) {
      s.correct++;
      s.streak++;
      s.bestStreak = Math.max(s.bestStreak, s.streak);
    } else s.streak = 0;
    const p = (s.perTarget[a.target] ??= { attempts: 0, correct: 0, misreads: {} });
    p.attempts++;
    if (ok) p.correct++;
    else p.misreads[a.got] = (p.misreads[a.got] ?? 0) + 1;
  }
  return s;
}

/** The most frequent wrong reading for a target, if any. */
export function topMisread(misreads: Record<number, number>): number | null {
  let best: number | null = null;
  let count = 0;
  for (const [k, v] of Object.entries(misreads)) {
    if (v > count) {
      best = Number(k);
      count = v;
    }
  }
  return best;
}
