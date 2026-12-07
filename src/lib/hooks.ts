import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, DEFAULT_SETTINGS, type Card, type Deck, type ReviewLog, type Settings } from './db';
import { getSyncStatus, onSyncStatus, type SyncStatus } from './sync';

export interface Data { decks: Deck[]; cards: Card[]; logs: ReviewLog[]; settings: Settings; ready: boolean }

/** Toutes les données vivantes (mises à jour à chaque écriture locale ou synchro). */
export function useData(): Data {
  const decks = useLiveQuery(() => db.decks.filter((d) => !d.deleted).toArray(), [], undefined);
  const cards = useLiveQuery(() => db.cards.filter((c) => !c.deleted).toArray(), [], undefined);
  const logs = useLiveQuery(() => db.logs.filter((l) => !l.deleted).toArray(), [], undefined);
  const settings = useLiveQuery(() => db.settings.get('settings'), [], undefined);
  return {
    decks: (decks ?? []).sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    cards: cards ?? [],
    logs: logs ?? [],
    settings: settings ?? { id: 'settings', ...DEFAULT_SETTINGS, updatedAt: 0, deleted: 0, dirty: 0 },
    ready: decks !== undefined && cards !== undefined
  };
}

export function useSyncStatus(): SyncStatus {
  const [s, setS] = useState(getSyncStatus());
  useEffect(() => { const off = onSyncStatus(setS); return () => { off(); }; }, []);
  return s;
}

/** Routage par le hash : #/ , #/deck/<id>, #/stats */
export function useRoute(): [string[], (path: string) => void] {
  const parse = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [r, setR] = useState(parse);
  useEffect(() => {
    const on = () => { setR(parse()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [r, (p: string) => { window.location.hash = '#/' + p; }];
}
