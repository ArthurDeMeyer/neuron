import type { Data } from '../lib/hooks';
import { useSyncStatus } from '../lib/hooks';
import { counts, streak, type Mode } from '../lib/session';
import { isWeak, masteryPct } from '../lib/srs';
import { syncConfigured } from '../lib/sync';
import { Icon } from '../components/ui';

export type Open = 'card' | 'deck' | 'import' | 'settings';

export function SyncChip() {
  const s = useSyncStatus();
  if (!syncConfigured) return <span className="chip"><span className="dot" />Cet appareil</span>;
  const map = {
    'signed-out': ['warn', 'Non connecté'], idle: ['ok', 'Synchronisé'], syncing: ['ok', 'Synchro…'],
    offline: ['warn', 'Hors ligne'], error: ['ko', 'Erreur de synchro'], off: ['', 'Cet appareil']
  } as const;
  const [cls, label] = map[s.state];
  return <span className="chip" title={s.error}><span className={`dot ${cls}`} />{label}</span>;
}

export function Header({ onSettings, streakDays }: { onSettings: () => void; streakDays: number }) {
  return (
    <div className="top">
      <div className="brand"><Icon.logo />Neuron</div>
      <div className="chips">
        {streakDays > 0 && <span className="chip" title="Jours de révision d’affilée"><Icon.flame /><b>{streakDays}</b> j</span>}
        <SyncChip />
        <button className="btn ghost icon" aria-label="Réglages" onClick={onSettings}><Icon.gear /></button>
      </div>
    </div>
  );
}

export function Home({ data, go, open, study }: { data: Data; go: (p: string) => void; open: (o: Open) => void; study: (mode: Mode, deckId?: string) => void }) {
  const { decks, cards, logs, settings, ready } = data;
  const c = counts(cards, logs, settings);
  const todo = c.due + c.nw;
  const weakN = cards.filter(isWeak).length;
  const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <div className="wrap">
        <Header onSettings={() => open('settings')} streakDays={streak(logs)} />
        <section className="panel hero" aria-label="Révision du jour">
            <div className="eyebrow"><span>Aujourd’hui</span><span>{date}</span></div>
            <div style={{ display: 'grid', gap: 12, position: 'relative', zIndex: 1 }}>
              {!ready ? <div className="lead">Chargement de tes fiches…</div>
              : !decks.length ? (
                <>
                  <div className="lead"><b>Bienvenue sur Neuron.</b> Crée une matière (Réseau, Linux, AD…) puis ajoute tes cartes, ou importe un CSV généré à partir de ton cours.</div>
                  <div className="acts"><button className="btn pri" onClick={() => open('deck')}><Icon.plus />Créer une matière</button><button className="btn" onClick={() => open('import')}>Importer un CSV</button></div>
                </>
              ) : todo ? (
                <>
                  <div className="big">{todo}</div>
                  <div className="lead">carte{todo > 1 ? 's' : ''} à réviser aujourd’hui</div>
                  <div className="split">{c.due > 0 && <span className="pill">{c.due} à revoir</span>}{c.nw > 0 && <span className="pill p">{c.nw} nouvelle{c.nw > 1 ? 's' : ''}</span>}{weakN > 0 && <span className="pill ko">{weakN} point{weakN > 1 ? 's' : ''} faible{weakN > 1 ? 's' : ''}</span>}</div>
                  <div className="acts"><button className="btn pri" onClick={() => study('due')}>Commencer la révision</button></div>
                </>
              ) : (
                <>
                  <div className="big" style={{ color: 'var(--success-ink)' }}>0</div>
                  <div className="lead">Tout est à jour. Reviens demain, ta mémoire bosse pendant ce temps.</div>
                  <div className="acts">{weakN > 0 && <button className="btn" onClick={() => study('weak')}>Points faibles ({weakN})</button>}<button className="btn" onClick={() => study('cram')}>Entraînement libre</button></div>
                </>
              )}
            </div>
        </section>

        <div className="sec"><h2>Matières</h2><button className="btn sm" onClick={() => open('deck')}><Icon.plus />Nouvelle</button></div>
        {decks.length ? (
          <div className="decks">
            {decks.map((d) => {
              const dc = cards.filter((x) => x.deckId === d.id);
              const k = counts(dc, logs, settings);
              const n = k.due + k.nw, m = masteryPct(dc);
              return (
                <button key={d.id} className="deck" onClick={() => go('deck/' + d.id)}>
                  <span className="ico" style={{ background: d.color }} aria-hidden="true">{d.name.trim().charAt(0).toUpperCase()}</span>
                  <span style={{ flex: 1 }}>
                    <span className="nm">{d.name}</span>
                    <span className="meta">{k.total} carte{k.total > 1 ? 's' : ''} · maîtrise {m} %</span>
                    <span className="mast"><i style={{ width: `${m}%` }} /></span>
                  </span>
                  <span className={`due${n ? ' on' : ''}`} aria-label={`${n} à réviser`}>{n}</span>
                </button>
              );
            })}
          </div>
        ) : ready && <div className="empty">Aucune matière pour l’instant.</div>}

        <div className="tools">
          {decks.length > 0 && <>
            <button className="btn sm" onClick={() => go('stats')}>Ma progression</button>
            {weakN > 0 && <button className="btn sm" onClick={() => study('weak')}>Points faibles ({weakN})</button>}
            <button className="btn sm" onClick={() => study('cram')}>Entraînement libre</button>
          </>}
          <button className="btn sm" onClick={() => open('import')}>Importer un CSV</button>
        </div>
      </div>
      {decks.length > 0 && <button className="fab" onClick={() => open('card')}><Icon.plus />Carte</button>}
    </>
  );
}
