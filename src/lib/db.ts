import Dexie, { type Table } from 'dexie';

export type CardType = 'qa' | 'explain' | 'scenario';

export const CARD_TYPES: Record<CardType, { label: string; hint: string; prompt: string }> = {
  qa: { label: 'Question', hint: 'question précise', prompt: '' },
  explain: {
    label: 'Explique',
    hint: 'expliquer un concept',
    prompt: 'Explique-le avec tes mots, comme à un collègue qui débute. Pas de par cœur.'
  },
  scenario: {
    label: 'Scénario',
    hint: 'résoudre un problème',
    prompt: 'Décris ta démarche étape par étape : ce que tu vérifies, les commandes, tes hypothèses.'
  }
};

// Couleurs des matières : toutes lisibles avec du texte blanc (contraste ≥ 4.5:1)
export const COLORS = ['#7c3aed', '#2563eb', '#047857', '#c2410c', '#be185d', '#0e7490'];

/** Champs communs à tout ce qui se synchronise. */
interface Synced {
  id: string;
  updatedAt: number;
  deleted: 0 | 1;
  /** 1 = modifié localement, pas encore envoyé au serveur. */
  dirty: 0 | 1;
}

export interface Deck extends Synced {
  name: string;
  color: string;
  createdAt: number;
}

/** État FSRS sérialisé (dates en millisecondes). */
export interface SrsState {
  due: number;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review?: number;
}

export interface Card extends Synced {
  deckId: string;
  q: string;
  a: string;
  /** Explication facultative, affichée après la réponse. */
  x: string;
  t: CardType;
  srs: SrsState | null; // null = carte nouvelle
  due: number; // copie de srs.due pour l'index (0 si nouvelle)
  lastGrade: number; // -1 jamais, 1 Raté … 4 Facile
  createdAt: number;
}

export interface ReviewLog extends Synced {
  cardId: string;
  deckId: string;
  grade: number; // 1..4
  wasNew: 0 | 1;
  ts: number;
  day: string; // YYYY-MM-DD local
}

export interface Settings extends Synced {
  newPerDay: number;
  typeAnswer: boolean;
  retention: number; // rétention visée par FSRS (0.7 – 0.97)
}

export interface KV {
  key: string;
  value: unknown;
}

class NeuronDB extends Dexie {
  decks!: Table<Deck, string>;
  cards!: Table<Card, string>;
  logs!: Table<ReviewLog, string>;
  settings!: Table<Settings, string>;
  kv!: Table<KV, string>;

  constructor() {
    super('neuron');
    this.version(1).stores({
      decks: 'id, dirty, updatedAt',
      cards: 'id, deckId, due, dirty, updatedAt',
      logs: 'id, cardId, day, dirty',
      settings: 'id, dirty',
      kv: 'key'
    });
  }
}

export const db = new NeuronDB();

export const uid = (): string =>
  (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export const DEFAULT_SETTINGS: Omit<Settings, keyof Synced> = {
  newPerDay: 20,
  typeAnswer: true,
  retention: 0.9
};
