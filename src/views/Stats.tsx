import type { Data } from '../lib/hooks';
import { addDaysKey, dayKey, daysFromToday } from '../lib/dates';
import { isMastered, isNew, isWeak, masteryPct } from '../lib/srs';
import type { Mode } from '../lib/session';
import { Icon } from '../components/ui';

export function Stats({ data, go, study }: { data: Data; go: (p: string) => void; study: (m: Mode) => void }) {
  const { decks, cards, logs } = data;
  const t = dayKey();
  const recent = logs.filter((l) => daysFromToday(l.ts) > -30);
  const ret = recent.length ? Math.round((100 * recent.filter((l) => l.grade > 1).length) / recent.length) : null;
  const days = Array.from({ length: 14 }, (_, i) => addDaysKey(t, i - 13));
  const vals = days.map((d) => { const l = logs.filter((x) => x.day === d); return [l.length, l.filter((x) => x.grade === 1).length]; });
  const mx = Math.max(5, ...vals.map((v) => v[0]));
  const load = Array.from({ length: 7 }, (_, i) => cards.filter((c) => !isNew(c) && (i ? daysFromToday(c.due) === i : daysFromToday(c.due) <= 0)).length);
  const deckName = new Map(decks.map((d) => [d.id, d.name]));
  const weak = cards.filter(isWeak).sort((a, b) => (b.srs!.lapses - a.srs!.lapses) || (b.srs!.difficulty - a.srs!.difficulty)).slice(0, 8);

  return (
    <div className="wrap">
      <div className="dhead"><button className="btn ghost icon" aria-label="Retour" onClick={() => go('')}><Icon.back /></button><h1>Ma progression</h1></div>
      <div className="kpis">
        <div className="kpi"><b>{ret === null ? '–' : `${ret} %`}</b><span>réussite sur 30&nbsp;jours</span></div>
        <div className="kpi"><b>{masteryPct(cards)} %</b><span>cartes maîtrisées</span></div>
        <div className="kpi"><b>{cards.filter(isWeak).length}</b><span>points faibles</span></div>
      </div>

      <div className="sec"><h2>14 derniers jours</h2></div>
      <div className="legend"><span><i style={{ background: 'var(--primary)' }} />réussies</span><span><i style={{ background: 'var(--danger)' }} />ratées</span></div>
      <div className="chart" role="img" aria-label="Révisions par jour sur 14 jours">
        {vals.map((v, i) => (
          <div key={days[i]} title={`${days[i]} : ${v[0]} révisions, ${v[1]} ratées`}>
            <i style={{ height: `${(100 * (v[0] - v[1])) / mx}%` }} /><i className="f" style={{ height: `${(100 * v[1]) / mx}%` }} />
          </div>
        ))}
      </div>
      <div className="axis">{days.map((d, i) => <span key={d}>{i === 13 ? 'auj.' : i % 2 ? '' : +d.slice(8)}</span>)}</div>

      <div className="sec"><h2>Par matière</h2></div>
      <div className="dtable">
        {decks.map((d) => {
          const dc = cards.filter((c) => c.deckId === d.id), m = masteryPct(dc), w = dc.filter(isWeak).length;
          return (
            <button key={d.id} className="drow" onClick={() => go('deck/' + d.id)}>
              <div className="t">{d.name}<span>{dc.filter(isMastered).length}/{dc.length} maîtrisées{w ? ` · ${w} faible${w > 1 ? 's' : ''}` : ''}</span></div>
              <div className="mast"><i style={{ width: `${m}%`, background: d.color }} /></div>
            </button>
          );
        })}
      </div>

      <div className="sec"><h2>Charge à venir</h2></div>
      <p className="tips">{load.map((n, i) => <span key={i}>{i ? ' · ' : ''}{i === 0 ? 'Aujourd’hui' : i === 1 ? 'Demain' : `J+${i}`} : <b>{n}</b></span>)}</p>

      {weak.length > 0 && <>
        <div className="sec"><h2>Tes cartes les plus fragiles</h2><button className="btn sm" onClick={() => study('weak')}>Les travailler</button></div>
        <div className="clist" style={{ marginBottom: 18 }}>
          {weak.map((c) => (
            <div key={c.id} className="crow"><div className="q">{c.q}</div>
              <div className="st"><span className="tag">{deckName.get(c.deckId)}</span><span className="tag due">{c.srs!.lapses ? `${c.srs!.lapses} oubli${c.srs!.lapses > 1 ? 's' : ''}` : 'ratée la dernière fois'}</span></div></div>
          ))}
        </div>
      </>}

      <div className="sec"><h2>Pour progresser vraiment</h2></div>
      <div className="tips">
        <p>Écris ta réponse avant de la voir : c’est l’effort de rappel qui ancre la notion. Note-toi honnêtement : un « Bien » de complaisance fait revenir la carte trop tard.</p>
        <p>La révision du jour mélange les matières, c’est voulu. Ajoute aussi des cartes <b>Explique</b> et <b>Scénario</b> : connaître un port ne suffit pas, il faut savoir dépanner.</p>
        <p>Vise une réussite entre 80 et 90 %. En dessous, ajoute moins de nouvelles cartes par jour. Au-dessus, tu peux accélérer.</p>
      </div>
    </div>
  );
}
