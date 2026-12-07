import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Data } from '../lib/hooks';
import { CARD_TYPES, type Card } from '../lib/db';
import type { Mode } from '../lib/session';
import { isNew, preview } from '../lib/srs';
import { fmtDays } from '../lib/dates';
import { extractKeywords, matchAnswer } from '../lib/match';
import * as store from '../lib/store';
import { getAiProvider, onAiProvider, type AiVerdict } from '../lib/ai';
import { Icon, Rich } from '../components/ui';

interface Hist { i: number; queue: string[]; done: number; fails: number; prev: Card; logId?: string }
const GRADES = [
  { g: 1, label: 'Raté' }, { g: 2, label: 'Dur' }, { g: 3, label: 'Bien' }, { g: 4, label: 'Facile' }
];

export function Review({ data, initialQueue, mode, onExit, onStats }: { data: Data; initialQueue: string[]; mode: Mode; onExit: () => void; onStats: () => void }) {
  const byId = useMemo(() => new Map(data.cards.map((c) => [c.id, c])), [data.cards]);
  const deckName = useMemo(() => new Map(data.decks.map((d) => [d.id, d.name])), [data.decks]);
  const [queue, setQueue] = useState(initialQueue);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [typed, setTyped] = useState('');
  const [done, setDone] = useState(0);
  const [fails, setFails] = useState(0);
  const [hist, setHist] = useState<Hist[]>([]);
  const [total] = useState(initialQueue.length);
  const busy = useRef(false);
  const tyRef = useRef<HTMLTextAreaElement>(null);
  const practice = mode !== 'due';
  const typeAnswer = data.settings.typeAnswer;

  // Passe les cartes supprimées entre-temps
  let idx = i;
  while (idx < queue.length && !byId.get(queue[idx])) idx++;
  const card = byId.get(queue[idx]);

  const match = useMemo(() => (shown && card && typed.trim() ? matchAnswer(card.a, typed) : null), [shown, card, typed]);
  const intervals = useMemo(() => (card && !practice ? preview(card, data.settings.retention) : null), [card, practice, data.settings.retention]);
  // Suggestion de note seulement pour les questions précises : pour Explique/Scénario, c'est l'apprenant qui juge
  const openEnded = card?.t === 'explain' || card?.t === 'scenario';
  // Explique / Scénario : liste des points clés que l'apprenant coche lui-même (pré-cochés si repérés dans sa réponse)
  const points = useMemo(() => (card && openEnded ? extractKeywords(card.a).list : []), [card, openEnded]);
  const [checked, setChecked] = useState<string[]>([]);
  useEffect(() => { if (shown && openEnded) setChecked(match ? match.found : []); }, [shown, card?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Correction par IA (si une clé est branchée) : lancée automatiquement quand une réponse écrite est révélée
  const [provider, setProvider] = useState(getAiProvider);
  useEffect(() => onAiProvider(() => setProvider(getAiProvider())), []);
  const [ai, setAi] = useState<null | 'wait' | AiVerdict | { error: string; detail?: string }>(null);
  const [aiTry, setAiTry] = useState(0);
  useEffect(() => {
    if (!shown || !card || !typed.trim() || !provider?.gradeAnswer) return;
    if (!navigator.onLine) { setAi({ error: 'Hors ligne : correction IA indisponible, utilise la checklist.' }); return; }
    const ctl = new AbortController();
    setAi('wait');
    provider.gradeAnswer({ q: card.q, expected: card.a, typed, type: card.t, keyPoints: extractKeywords(card.a).list, explicit: extractKeywords(card.a).explicit, explanation: card.x }, ctl.signal)
      .then((v) => { setAi(v); if (openEnded) setChecked(v.covered); })
      .catch((e) => {
        if ((e as Error)?.name === 'AbortError') return;
        const { kind, detail } = e as { kind?: string; detail?: string };
        // Pas de message bloquant : on bascule discrètement sur la checklist
        setAi({ error: kind === 'key' ? 'Clé Gemini refusée : vérifie-la dans les Réglages. En attendant, coche les points clés.'
          : kind === 'quota' ? 'Quota Gemini atteint pour le moment : coche les points clés toi-même.'
          : 'Correction IA indisponible pour le moment : réessaie, ou coche les points clés toi-même.', detail: detail || (e as Error)?.message });
      });
    return () => ctl.abort();
  }, [shown, card?.id, provider, aiTry]); // eslint-disable-line react-hooks/exhaustive-deps
  const aiOk = ai && ai !== 'wait' && 'verdict' in ai ? ai : null;

  // Généreux : la réponse de référence est plus complète que ce qu’on attend vraiment
  const toGrade = (r: number) => (r >= 0.6 ? 3 : r >= 0.3 ? 2 : 1);
  const suggested = aiOk ? aiOk.suggestedGrade : openEnded
    ? (points.length >= 2 ? toGrade(checked.length / points.length) : -1)
    : (match && match.keywords.length >= 2 ? toGrade(match.ratio) : -1);

  useEffect(() => { if (!shown && matchMedia('(hover: hover)').matches) tyRef.current?.focus({ preventScroll: true }); }, [idx, shown]);

  const reveal = useCallback(() => { if (card) setShown(true); }, [card]);

  const grade = useCallback(async (g: number) => {
    if (!card || !shown || busy.current) return;
    busy.current = true;
    const h: Hist = { i: idx, queue, done, fails, prev: card };
    if (!practice) h.logId = await store.gradeCard(card, g, data.settings.retention);
    setHist((x) => [...x.slice(-29), h]);
    const q = [...queue];
    if (g === 1) { q.splice(Math.min(q.length, idx + 4), 0, card.id); setFails((f) => f + 1); }
    else setDone((d) => d + 1);
    setQueue(q); setI(idx + 1); setShown(false); setTyped(''); setAi(null);
    busy.current = false;
  }, [card, shown, idx, queue, done, fails, practice, data.settings.retention]);

  const undo = useCallback(async () => {
    const h = hist[hist.length - 1];
    if (!h) return;
    if (!practice) await store.restoreCard(h.prev, h.logId);
    setHist(hist.slice(0, -1)); setQueue(h.queue); setI(h.i); setDone(h.done); setFails(h.fails); setShown(true);
  }, [hist, practice]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.ov')) return;
      const el = e.target as HTMLElement;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); void undo(); return; }
      if (el.id === 'typed') { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); reveal(); } else if (e.key === 'Escape') el.blur(); return; }
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && (el as HTMLInputElement).type !== 'checkbox') return;
      if (e.key === 'Escape') { onExit(); return; }
      if (!shown && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); reveal(); return; }
      if (shown && ['1', '2', '3', '4'].includes(e.key)) { e.preventDefault(); void grade(+e.key); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown, reveal, grade, undo, onExit]);

  const pct = Math.round((100 * done) / Math.max(1, total));
  const top = (
    <div className="rvtop">
      <button className="btn ghost icon" aria-label="Quitter la révision" onClick={onExit}><Icon.x /></button>
      <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
      <span className="count">{Math.min(done, total)} / {total}</span>
      <button className="btn ghost icon" aria-label="Annuler la dernière réponse" disabled={!hist.length} onClick={() => void undo()}><Icon.undo /></button>
    </div>
  );

  if (!card) {
    return (
      <div className="rv">
        {top}
        <div className="done">
          <div className="panel">
            <div className="eyebrow" style={{ justifyContent: 'center' }}>Session terminée</div>
            <div className="big" style={{ color: 'var(--success-ink)', fontSize: 72 }}>{done}</div>
            <div className="lead">carte{done > 1 ? 's' : ''} révisée{done > 1 ? 's' : ''}{fails ? ` · ${fails} raté${fails > 1 ? 's' : ''} en route` : ''}</div>
            <div className="hint">{practice ? 'Entraînement fini, sans effet sur ton planning.' : 'Ton planning est à jour : chaque carte reviendra au bon moment.'}</div>
          </div>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn pri" onClick={onExit}>Retour</button>
            <button className="btn" onClick={onStats}>Voir ma progression</button>
          </div>
        </div>
      </div>
    );
  }

  const T = CARD_TYPES[card.t] ?? CARD_TYPES.qa;
  return (
    <div className="rv">
      {top}
      <div className="flash" onClick={() => { if (!shown && !typeAnswer) reveal(); }}>
        <div className="meta">
          <span>{deckName.get(card.deckId)}</span>
          <span className="row" style={{ gap: 6 }}>{mode === 'weak' && <span className="tag due">Point faible</span>}{mode === 'cram' && <span className="tag">Entraînement</span>}{isNew(card) && mode === 'due' && <span className="tag new">Nouvelle</span>}<span className="tag">{T.label}</span></span>
        </div>
          <div className="qq"><Rich text={card.q} /></div>
          {!shown && T.prompt && <div className="prompt">{T.prompt}</div>}
          {!shown && typeAnswer && (
            <div className="typed">
              <label htmlFor="typed" className="sr">Ta réponse</label>
              <textarea id="typed" ref={tyRef} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Écris ta réponse ici, même approximative…" />
              <button className="lnk" onClick={reveal}>Je ne sais pas, montre-moi</button>
            </div>
          )}
          {!shown && !typeAnswer && <p className="tip">Réfléchis à la réponse, puis touche la carte.</p>}
          {shown && (
            <>
              {typed.trim() && <div className="block"><span className="lbl">Ta réponse</span>{typed}</div>}
              <div className="block answer"><span className="lbl">Réponse de référence</span><Rich text={card.a} /></div>
              {ai === 'wait' && <div className="block ai" aria-live="polite"><span className="lbl">Correction IA</span><span className="hint">Gemini relit ta réponse…</span></div>}
              {aiOk && (
                <div className={`block ai ${aiOk.verdict}`} aria-live="polite">
                  <span className="lbl">Correction IA · {aiOk.verdict === 'juste' ? 'Juste' : aiOk.verdict === 'partiel' ? 'Partiellement juste' : 'À revoir'}</span>
                  {aiOk.feedback}
                  {aiOk.missing.length > 0 && <div className="more"><span className="lbl">Pour aller plus loin</span><ul>{aiOk.missing.map((m) => <li key={m}>{m}</li>)}</ul></div>}
                </div>
              )}
              {ai && ai !== 'wait' && 'error' in ai && (
                <div className="ai-err">
                  <div className="hint">{ai.error}</div>
                  {ai.detail && <div className="hint mono-detail">Détail : {ai.detail}</div>}
                  {navigator.onLine && <button type="button" className="btn sm" onClick={() => setAiTry((n) => n + 1)}>Réessayer avec l’IA</button>}
                </div>
              )}
              {openEnded && points.length > 0 && (
                <div className="kw">
                  <span className="lbl">L’essentiel : coche ce que tu as dit, même avec tes mots (le reste de la réponse, c’est du bonus)</span>
                  <div className="checks">
                    {points.map((k) => {
                      const on = checked.includes(k);
                      return (
                        <label key={k} className={on ? 'on' : undefined}>
                          <input type="checkbox" checked={on} onChange={() => setChecked((c) => (on ? c.filter((x) => x !== k) : [...c, k]))} />
                          <span>{k}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              {!openEnded && match && match.keywords.length > 0 && (
                <div className="kw">
                  <span className="lbl">Mots-clés repérés : {match.found.length} sur {match.keywords.length}</span>
                  <div className="pills">
                    {match.found.map((k) => <span key={'f' + k} className="pill ok">{k}</span>)}
                    {match.missing.map((k) => <span key={'m' + k} className="pill ko" aria-label={`absent : ${k}`}>{k}</span>)}
                  </div>
                  {match.missing.length > 0 && <div className="hint" style={{ marginTop: 6 }}>Comparaison automatique, sans IA : si tu l’as dit avec d’autres mots, c’est toi qui juges.</div>}
                </div>
              )}
              {card.x && <div className="block why"><span className="lbl">Pour comprendre</span><Rich text={card.x} /></div>}
            </>
          )}
      </div>
      {!shown ? (
        <>
          <button className="btn pri reveal" onClick={reveal}>{typeAnswer ? 'Vérifier ma réponse' : 'Afficher la réponse'}</button>
          <div className="keys">{typeAnswer ? 'Ctrl+Entrée pour vérifier' : 'Espace pour retourner'} · Échap pour quitter</div>
        </>
      ) : (
        <>
          <div className="grades">
            {GRADES.map(({ g, label }) => (
              <button key={g} className={`g g${g}${g === suggested ? ' sug' : ''}`} onClick={() => void grade(g)}>
                {label}<small>{practice ? (g === 1 ? 'à revoir' : 'ok') : g === 1 ? 'dans la session' : fmtDays(intervals?.[g] ?? 0)}</small>
              </button>
            ))}
          </div>
          <div className="sugtxt">{suggested > 0 ? `Note suggérée${aiOk ? ' par l’IA' : ''} : ${GRADES[suggested - 1].label}. C’est toi qui décides.` : 'Note-toi honnêtement : Raté si tu as dû deviner.'}</div>
          <div className="keys">Touches 1 à 4 · Ctrl+Z pour annuler</div>
        </>
      )}
    </div>
  );
}
