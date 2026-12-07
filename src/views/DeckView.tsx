import { useState } from 'react';
import type { Data } from '../lib/hooks';
import { CARD_TYPES, type Card } from '../lib/db';
import { counts, type Mode } from '../lib/session';
import { isDue, isMastered, isNew, isWeak } from '../lib/srs';
import { daysFromToday, fmtDays } from '../lib/dates';
import { Icon } from '../components/ui';

function State({ c }: { c: Card }) {
  if (isNew(c)) return <span className="tag new">Nouvelle</span>;
  if (isDue(c)) return <span className="tag due">À réviser</span>;
  const n = daysFromToday(c.due);
  return <span className="tag">{n === 1 ? 'Demain' : `Dans ${fmtDays(n)}`}</span>;
}

export function DeckView({ data, deckId, go, study, onAdd, onEdit, onEditDeck, onImport, onExport }: {
  data: Data; deckId: string; go: (p: string) => void; study: (m: Mode, deckId?: string) => void;
  onAdd: () => void; onEdit: (c: Card) => void; onEditDeck: () => void; onImport: () => void; onExport: () => void;
}) {
  const [q, setQ] = useState('');
  const deck = data.decks.find((d) => d.id === deckId);
  if (!deck) return <div className="wrap"><div className="empty">{data.ready ? 'Cette matière n’existe plus.' : 'Chargement…'} <button className="btn sm" onClick={() => go('')}>Retour</button></div></div>;
  const all = data.cards.filter((c) => c.deckId === deckId);
  const k = counts(all, data.logs, data.settings);
  const weak = all.filter(isWeak).length;
  const n = q.trim().toLowerCase();
  const list = all.filter((c) => !n || `${c.q} ${c.a} ${c.x}`.toLowerCase().includes(n)).sort((a, b) => b.createdAt - a.createdAt);

  return (
    <>
      <div className="wrap">
        <div className="dhead">
          <button className="btn ghost icon" aria-label="Retour" onClick={() => go('')}><Icon.back /></button>
          <h1><span className="swatch" style={{ background: deck.color }} />{deck.name}</h1>
          <button className="btn ghost icon" aria-label="Modifier la matière" onClick={onEditDeck}><Icon.edit /></button>
        </div>
        <div className="stats">
          <div className="stat"><b>{k.total}</b><span>cartes</span></div>
          <div className="stat"><b>{k.due}</b><span>à réviser</span></div>
          <div className="stat"><b>{k.newTotal}</b><span>nouvelles</span></div>
          <div className="stat"><b>{all.filter(isMastered).length}</b><span>maîtrisées</span></div>
        </div>
        <div className="row">
          {k.due + k.nw > 0 && <button className="btn pri" onClick={() => study('due', deckId)}>Réviser ({k.due + k.nw})</button>}
          {weak > 0 && <button className="btn" onClick={() => study('weak', deckId)}>Points faibles ({weak})</button>}
          {k.total > 0 && <button className="btn" onClick={() => study('cram', deckId)}>Entraînement libre</button>}
          <button className="btn" onClick={onAdd}><Icon.plus />Carte</button>
          <button className="btn" onClick={onImport}>Importer</button>
          {k.total > 0 && <button className="btn" onClick={onExport}>Exporter</button>}
        </div>
        {all.length > 6 ? <input className="search" type="search" placeholder="Chercher une carte…" aria-label="Chercher une carte" value={q} onChange={(e) => setQ(e.target.value)} /> : <div style={{ height: 14 }} />}
        {list.length ? (
          <div className="clist">
            {list.map((c) => (
              <button key={c.id} className="crow" onClick={() => onEdit(c)}>
                <div className="q">{c.q}</div>
                <div className="a">{c.a}</div>
                <div className="st"><State c={c} />{c.t !== 'qa' && <span className="tag">{CARD_TYPES[c.t].label}</span>}{isWeak(c) && <span className="tag due">Point faible</span>}</div>
              </button>
            ))}
          </div>
        ) : <div className="empty">{n ? 'Aucune carte ne correspond.' : 'Cette matière est vide. Ajoute ta première carte avec le bouton « Carte ».'}</div>}
      </div>
      <button className="fab" onClick={onAdd}><Icon.plus />Carte</button>
    </>
  );
}
