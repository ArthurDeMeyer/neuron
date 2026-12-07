import { useState } from 'react';
import { useData, useRoute } from './lib/hooks';
import { buildQueue, type Mode } from './lib/session';
import type { Card } from './lib/db';
import { Home, type Open } from './views/Home';
import { DeckView } from './views/DeckView';
import { Review } from './views/Review';
import { Stats } from './views/Stats';
import { CardDialog, DeckDialog, ExportDialog, ImportDialog, SettingsDialog } from './components/dialogs';
import { useToast } from './components/ui';

type Dialog =
  | { kind: 'card'; card?: Card; deckId?: string }
  | { kind: 'deck'; editId?: string }
  | { kind: 'import'; deckId?: string }
  | { kind: 'export'; deckId: string }
  | { kind: 'settings' }
  | null;

export default function App() {
  const data = useData();
  const toast = useToast();
  const [route, go] = useRoute();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [session, setSession] = useState<{ queue: string[]; mode: Mode; back: string } | null>(null);
  const close = () => setDialog(null);

  const study = (mode: Mode, deckId?: string) => {
    const pool = deckId ? data.cards.filter((c) => c.deckId === deckId) : data.cards;
    const queue = buildQueue(pool, data.logs, data.settings, mode);
    if (!queue.length) { toast(mode === 'weak' ? 'Aucun point faible repéré pour l’instant.' : 'Rien à réviser ici pour le moment.'); return; }
    setSession({ queue, mode, back: route.join('/') });
  };

  const open = (o: Open, deckId?: string) => {
    if (o === 'card' && !data.decks.length) { setDialog({ kind: 'deck' }); return; }
    setDialog(o === 'card' ? { kind: 'card', deckId } : o === 'deck' ? { kind: 'deck' } : o === 'import' ? { kind: 'import', deckId } : { kind: 'settings' });
  };

  let page;
  if (session) {
    page = <Review key={session.queue.join()} data={data} initialQueue={session.queue} mode={session.mode}
      onExit={() => { const b = session.back; setSession(null); go(b); }} onStats={() => { setSession(null); go('stats'); }} />;
  } else if (route[0] === 'deck' && route[1]) {
    const id = route[1];
    page = <DeckView data={data} deckId={id} go={go} study={study}
      onAdd={() => open('card', id)} onEdit={(c) => setDialog({ kind: 'card', card: c })}
      onEditDeck={() => setDialog({ kind: 'deck', editId: id })} onImport={() => open('import', id)} onExport={() => setDialog({ kind: 'export', deckId: id })} />;
  } else if (route[0] === 'stats') {
    page = <Stats data={data} go={go} study={study} />;
  } else {
    page = <Home data={data} go={go} open={(o) => open(o)} study={study} />;
  }

  const editDeck = dialog?.kind === 'deck' && dialog.editId ? data.decks.find((d) => d.id === dialog.editId) : undefined;
  const exportDeck = dialog?.kind === 'export' ? data.decks.find((d) => d.id === dialog.deckId) : undefined;

  return (
    <>
      {page}
      {dialog?.kind === 'card' && <CardDialog decks={data.decks} deckId={dialog.deckId} card={dialog.card} onClose={close} />}
      {dialog?.kind === 'deck' && <DeckDialog deck={editDeck} count={data.decks.length} onClose={close} onCreated={(id) => go('deck/' + id)} onDeleted={() => go('')} />}
      {dialog?.kind === 'import' && <ImportDialog decks={data.decks} deckId={dialog.deckId} onClose={close} onDone={(ids) => { if (ids.length === 1) go('deck/' + ids[0]); }} />}
      {dialog?.kind === 'export' && exportDeck && <ExportDialog deck={exportDeck} cards={data.cards.filter((c) => c.deckId === exportDeck.id)} onClose={close} />}
      {dialog?.kind === 'settings' && <SettingsDialog settings={data.settings} onClose={close} />}
    </>
  );
}
