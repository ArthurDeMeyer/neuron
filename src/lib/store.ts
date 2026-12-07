import { db, uid, COLORS, DEFAULT_SETTINGS, type Card, type CardType, type Deck, type Settings } from './db';
import { review } from './srs';
import { dayKey } from './dates';
import type { CsvRow } from './csv';

/** Toute écriture locale passe par ici : on marque « dirty » et on prévient la synchro. */
type Listener = () => void;
const listeners = new Set<Listener>();
export const onLocalChange = (fn: Listener) => { listeners.add(fn); return () => listeners.delete(fn); };
const changed = () => listeners.forEach((fn) => fn());

const stamp = <T extends object>(o: T) => ({ ...o, updatedAt: Date.now(), dirty: 1 as const });

/* ---------- réglages ---------- */
export async function getSettings(): Promise<Settings> {
  const s = await db.settings.get('settings');
  return s ?? { id: 'settings', ...DEFAULT_SETTINGS, updatedAt: 0, deleted: 0, dirty: 0 };
}
export async function saveSettings(patch: Partial<Settings>) {
  const s = await getSettings();
  await db.settings.put(stamp({ ...s, ...patch }));
  changed();
}

/* ---------- matières ---------- */
export async function createDeck(name: string, color?: string): Promise<string> {
  const count = await db.decks.filter((d) => !d.deleted).count();
  const id = uid();
  const deck: Deck = stamp({ id, name: name.trim().slice(0, 80), color: color ?? COLORS[count % COLORS.length], createdAt: Date.now(), deleted: 0 });
  await db.decks.put(deck);
  changed();
  return id;
}
export async function updateDeck(id: string, patch: Partial<Pick<Deck, 'name' | 'color'>>) {
  const d = await db.decks.get(id);
  if (!d) return;
  await db.decks.put(stamp({ ...d, ...patch }));
  changed();
}
export async function deleteDeck(id: string) {
  await db.transaction('rw', db.decks, db.cards, async () => {
    const d = await db.decks.get(id);
    if (d) await db.decks.put(stamp({ ...d, deleted: 1 as const }));
    const cards = await db.cards.where('deckId').equals(id).toArray();
    await db.cards.bulkPut(cards.map((c) => stamp({ ...c, deleted: 1 as const })));
  });
  changed();
}
export async function findOrCreateDeck(name: string): Promise<string> {
  const n = name.trim().toLowerCase();
  const ex = await db.decks.filter((d) => !d.deleted && d.name.toLowerCase() === n).first();
  return ex ? ex.id : createDeck(name);
}

/* ---------- cartes ---------- */
export interface CardDraft { q: string; a: string; x?: string; t?: CardType }

const newCard = (deckId: string, d: CardDraft, createdAt = Date.now()): Card => stamp({
  id: uid(), deckId, q: d.q.trim(), a: d.a.trim(), x: (d.x ?? '').trim(), t: d.t ?? 'qa',
  srs: null, due: 0, lastGrade: -1, createdAt, deleted: 0 as const
});

export async function addCard(deckId: string, d: CardDraft) {
  await db.cards.put(newCard(deckId, d));
  changed();
}
export async function updateCard(id: string, patch: Partial<Pick<Card, 'q' | 'a' | 'x' | 't' | 'deckId'>>) {
  const c = await db.cards.get(id);
  if (!c) return;
  await db.cards.put(stamp({ ...c, ...patch }));
  changed();
}
export async function deleteCard(id: string) {
  const c = await db.cards.get(id);
  if (!c) return;
  await db.cards.put(stamp({ ...c, deleted: 1 as const }));
  changed();
}

/** Import CSV : la 3ᵉ colonne range la carte dans la matière du même nom (créée si besoin). */
export async function importRows(rows: CsvRow[], defaultDeckId: string | null): Promise<{ count: number; deckIds: string[] }> {
  const ids = new Map<string, string>();
  const cards: Card[] = [];
  let t = Date.now();
  for (const r of rows) {
    let deckId = defaultDeckId;
    if (r.deck) {
      const k = r.deck.toLowerCase();
      if (!ids.has(k)) ids.set(k, await findOrCreateDeck(r.deck));
      deckId = ids.get(k)!;
    }
    if (!deckId) continue;
    cards.push(newCard(deckId, r, t++));
  }
  await db.cards.bulkPut(cards);
  changed();
  return { count: cards.length, deckIds: [...new Set(cards.map((c) => c.deckId))] };
}

/* ---------- révision ---------- */
export async function gradeCard(card: Card, grade: number, retention: number): Promise<string> {
  const srs = review(card, grade, retention);
  const now = Date.now();
  const logId = uid();
  await db.transaction('rw', db.cards, db.logs, async () => {
    await db.cards.put(stamp({ ...card, srs, due: srs.due, lastGrade: grade }));
    await db.logs.put(stamp({ id: logId, cardId: card.id, deckId: card.deckId, grade, wasNew: card.srs ? 0 as const : 1 as const, ts: now, day: dayKey(now), deleted: 0 as const }));
  });
  changed();
  return logId;
}
/** Annule la dernière note : on remet la carte telle qu'elle était et on retire le log. */
export async function restoreCard(prev: Card, logId?: string) {
  await db.transaction('rw', db.cards, db.logs, async () => {
    await db.cards.put(stamp({ ...prev }));
    if (logId) {
      const l = await db.logs.get(logId);
      if (l) await db.logs.put(stamp({ ...l, deleted: 1 as const }));
    }
  });
  changed();
}

/* ---------- remise à zéro ---------- */
/** Garde les cartes mais efface leur progression, l'historique et donc la série. */
export async function resetProgress() {
  await db.transaction('rw', db.cards, db.logs, async () => {
    const cards = await db.cards.filter((c) => !c.deleted).toArray();
    await db.cards.bulkPut(cards.map((c) => stamp({ ...c, srs: null, due: 0, lastGrade: -1 })));
    const logs = await db.logs.filter((l) => !l.deleted).toArray();
    await db.logs.bulkPut(logs.map((l) => stamp({ ...l, deleted: 1 as const })));
  });
  changed();
}
/** Supprime tout : matières, cartes et historique (les réglages sont gardés). */
export async function deleteEverything() {
  await db.transaction('rw', db.decks, db.cards, db.logs, async () => {
    const del = <T extends { deleted: 0 | 1 }>(arr: T[]) => arr.filter((x) => !x.deleted).map((x) => stamp({ ...x, deleted: 1 as const }));
    await db.decks.bulkPut(del(await db.decks.toArray()));
    await db.cards.bulkPut(del(await db.cards.toArray()));
    await db.logs.bulkPut(del(await db.logs.toArray()));
  });
  changed();
}

/* ---------- sauvegarde complète (JSON) ---------- */
export async function exportBackup(): Promise<string> {
  const [decks, cards, logs, settings] = await Promise.all([db.decks.toArray(), db.cards.toArray(), db.logs.toArray(), db.settings.toArray()]);
  return JSON.stringify({ app: 'neuron', version: 1, exportedAt: new Date().toISOString(), decks, cards, logs, settings });
}
export async function importBackup(json: string) {
  const data = JSON.parse(json);
  if (data?.app !== 'neuron') throw new Error('Ce fichier n’est pas une sauvegarde Neuron.');
  await db.transaction('rw', [db.decks, db.cards, db.logs, db.settings], async () => {
    const mark = <T extends object>(arr: T[] = []) => arr.map((x) => ({ ...x, dirty: 1 as const }));
    await db.decks.bulkPut(mark(data.decks));
    await db.cards.bulkPut(mark(data.cards));
    await db.logs.bulkPut(mark(data.logs));
    await db.settings.bulkPut(mark(data.settings));
  });
  changed();
}
