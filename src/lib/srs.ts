import { createEmptyCard, fsrs, generatorParameters, type Card as FsrsCard, type Grade } from 'ts-fsrs';
import type { Card, SrsState } from './db';
import { daysFromToday, endOfToday } from './dates';

/**
 * Répétition espacée avec FSRS (Free Spaced Repetition Scheduler).
 * On travaille en jours : pas d'étapes d'apprentissage en minutes, une carte ratée
 * revient plus loin dans la même session (géré par la file de révision).
 */
const schedulers = new Map<number, ReturnType<typeof fsrs>>();
const scheduler = (retention: number) => {
  let f = schedulers.get(retention);
  if (!f) {
    f = fsrs(generatorParameters({ request_retention: retention, enable_fuzz: true, enable_short_term: false, maximum_interval: 3650 }));
    schedulers.set(retention, f);
  }
  return f;
};

const toFsrs = (s: SrsState | null, now: Date): FsrsCard => {
  if (!s) return createEmptyCard(now);
  return {
    ...s,
    due: new Date(s.due),
    last_review: s.last_review ? new Date(s.last_review) : undefined
  } as FsrsCard;
};

const fromFsrs = (c: FsrsCard): SrsState => ({
  due: c.due.getTime(),
  stability: c.stability,
  difficulty: c.difficulty,
  elapsed_days: c.elapsed_days,
  scheduled_days: c.scheduled_days,
  learning_steps: c.learning_steps,
  reps: c.reps,
  lapses: c.lapses,
  state: c.state,
  last_review: c.last_review ? c.last_review.getTime() : undefined
});

/** grade : 1 Raté, 2 Dur, 3 Bien, 4 Facile (les notes de FSRS). */
export function review(card: Card, grade: number, retention: number, now = new Date()): SrsState {
  const next = scheduler(retention).next(toFsrs(card.srs, now), now, grade as Grade);
  return fromFsrs(next.card);
}

/** Intervalle affiché sous chaque bouton, en jours. */
export function preview(card: Card, retention: number, now = new Date()): Record<number, number> {
  const out: Record<number, number> = {};
  for (const g of [1, 2, 3, 4]) out[g] = Math.max(0, daysFromToday(review(card, g, retention, now).due));
  return out;
}

export const isNew = (c: Card) => !c.srs;
export const isDue = (c: Card) => !!c.srs && c.due <= endOfToday();
/** Point faible : oubliée au moins deux fois, difficulté élevée, ou ratée la dernière fois. */
export const isWeak = (c: Card) => !!c.srs && (c.srs.lapses >= 2 || c.srs.difficulty >= 7.5 || c.lastGrade === 1);
/** Maîtrisée : la mémoire tient au moins 3 semaines. */
export const isMastered = (c: Card) => !!c.srs && c.srs.stability >= 21;
export const masteryPct = (cards: Card[]) =>
  cards.length ? Math.round((100 * cards.filter(isMastered).length) / cards.length) : 0;
