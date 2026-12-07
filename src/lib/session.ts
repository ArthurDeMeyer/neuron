import type { Card, ReviewLog, Settings } from './db';
import { isDue, isNew, isWeak } from './srs';
import { dayKey } from './dates';

export type Mode = 'due' | 'cram' | 'weak';

export const newLeftToday = (logs: ReviewLog[], s: Settings) => {
  const t = dayKey();
  return Math.max(0, s.newPerDay - logs.filter((l) => l.day === t && l.wasNew).length);
};

export function counts(cards: Card[], logs: ReviewLog[], s: Settings) {
  const due = cards.filter(isDue).length;
  const newTotal = cards.filter(isNew).length;
  return { due, newTotal, nw: Math.min(newTotal, newLeftToday(logs, s)), total: cards.length };
}

const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/**
 * File de révision.
 * - due : cartes à revoir mélangées entre matières (interleaving) + nouvelles cartes réparties dans la session
 * - cram : entraînement libre, sans effet sur le planning
 * - weak : points faibles, sans effet sur le planning
 */
export function buildQueue(cards: Card[], logs: ReviewLog[], s: Settings, mode: Mode): string[] {
  if (mode === 'weak') return shuffle(cards.filter(isWeak)).slice(0, 25).map((c) => c.id);
  if (mode === 'cram') return shuffle([...cards]).slice(0, 30).map((c) => c.id);
  const due = shuffle(cards.filter(isDue)).map((c) => c.id);
  const fresh = cards.filter(isNew).sort((a, b) => a.createdAt - b.createdAt).slice(0, newLeftToday(logs, s)).map((c) => c.id);
  fresh.forEach((id, k) => due.splice(Math.round(((k + 1) * (due.length + 1)) / (fresh.length + 1)), 0, id));
  return due;
}

/** Série : jours consécutifs avec au moins une révision, jusqu'à aujourd'hui ou hier. */
export function streak(logs: ReviewLog[]): number {
  const days = new Set(logs.map((l) => l.day));
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
