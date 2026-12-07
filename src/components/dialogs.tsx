import { useMemo, useRef, useState } from 'react';
import { CARD_TYPES, COLORS, type Card, type CardType, type Deck, type Settings } from '../lib/db';
import { parseCSV, toCSV } from '../lib/csv';
import * as store from '../lib/store';
import { currentEmail, setPassword, signIn, signInPassword, signOut, syncConfigured, syncNow, verifyCode } from '../lib/sync';
import { useSyncStatus } from '../lib/hooks';
import { connectGemini, disconnectGemini, getGeminiKey, getGeminiModel, listModels, setGeminiModel } from '../lib/gemini';
import { ConfirmButton, Modal, useToast } from './ui';

/* ---------- carte : création / modification ---------- */
export function CardDialog({ decks, deckId, card, onClose }: { decks: Deck[]; deckId?: string; card?: Card; onClose: () => void }) {
  const toast = useToast();
  const last = localStorage.getItem('neuron-last-deck');
  const [target, setTarget] = useState(card?.deckId ?? deckId ?? (decks.some((d) => d.id === last) ? last! : decks[0]?.id));
  const [t, setT] = useState<CardType>(card?.t ?? 'qa');
  const [q, setQ] = useState(card?.q ?? '');
  const [a, setA] = useState(card?.a ?? '');
  const [x, setX] = useState(card?.x ?? '');
  const qRef = useRef<HTMLTextAreaElement>(null);

  const save = async () => {
    if (!q.trim() || !a.trim()) { toast(!q.trim() ? 'Écris une question.' : 'Écris une réponse.'); return; }
    if (card) { await store.updateCard(card.id, { q: q.trim(), a: a.trim(), x: x.trim(), t, deckId: target }); toast('Carte enregistrée'); onClose(); return; }
    if (!target) return;
    await store.addCard(target, { q, a, x, t });
    localStorage.setItem('neuron-last-deck', target);
    setQ(''); setA(''); setX(''); qRef.current?.focus();
    toast(`Carte ajoutée à « ${decks.find((d) => d.id === target)?.name ?? ''} »`);
  };

  return (
    <Modal title={card ? 'Modifier la carte' : 'Nouvelle carte'} onClose={onClose}>
      <form className="fld" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); void save(); }}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(); } }}>
        <div className="row" style={{ alignItems: 'stretch' }}>
          <div className="fld" style={{ flex: '1 1 200px' }}>
            <label htmlFor="c-deck">Matière</label>
            <select id="c-deck" className="in" value={target} onChange={(e) => setTarget(e.target.value)}>
              {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="fld" style={{ flex: '1 1 200px' }}>
            <label htmlFor="c-type">Type de carte</label>
            <select id="c-type" className="in" value={t} onChange={(e) => setT(e.target.value as CardType)}>
              {(Object.keys(CARD_TYPES) as CardType[]).map((k) => <option key={k} value={k}>{CARD_TYPES[k].label} : {CARD_TYPES[k].hint}</option>)}
            </select>
          </div>
        </div>
        <div className="fld">
          <label htmlFor="c-q">Question</label>
          <textarea id="c-q" ref={qRef} className="in" rows={3} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex : Quel port utilise LDAPS ?" />
        </div>
        <div className="fld">
          <label htmlFor="c-a">Réponse</label>
          <textarea id="c-a" className="in" rows={3} value={a} onChange={(e) => setA(e.target.value)} placeholder="Ex : `636/TCP`" />
          <span className="hint">`commande` et **gras** sont mis en forme. Ctrl+Entrée pour valider.</span>
        </div>
        <div className="fld">
          <label htmlFor="c-x">Explication (facultatif)</label>
          <textarea id="c-x" className="in" rows={2} value={x} onChange={(e) => setX(e.target.value)} placeholder="Le pourquoi, un exemple, un piège à éviter…" />
        </div>
        <div className="row end">
          {card && <><ConfirmButton label="Supprimer" confirmLabel="Confirmer la suppression" onConfirm={async () => { await store.deleteCard(card.id); toast('Carte supprimée'); onClose(); }} /><span style={{ flex: 1 }} /></>}
          <button type="button" className="btn" onClick={onClose}>{card ? 'Annuler' : 'Fermer'}</button>
          <button type="submit" className="btn pri">{card ? 'Enregistrer' : 'Ajouter'}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- matière ---------- */
export function DeckDialog({ deck, count, onClose, onCreated, onDeleted }: { deck?: Deck; count: number; onClose: () => void; onCreated?: (id: string) => void; onDeleted?: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(deck?.name ?? '');
  const [color, setColor] = useState(deck?.color ?? COLORS[count % COLORS.length]);
  const save = async () => {
    if (!name.trim()) { toast('Donne un nom à la matière.'); return; }
    if (deck) { await store.updateDeck(deck.id, { name: name.trim(), color }); onClose(); }
    else { const id = await store.createDeck(name, color); onClose(); onCreated?.(id); }
  };
  return (
    <Modal title={deck ? 'Modifier la matière' : 'Nouvelle matière'} onClose={onClose}>
      <form className="fld" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="fld">
          <label htmlFor="d-name">Nom</label>
          <input id="d-name" className="in" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Réseau, Linux, Active Directory" />
        </div>
        <div className="fld">
          <span className="lab">Couleur</span>
          <div className="colors">
            {COLORS.map((c) => <button type="button" key={c} style={{ background: c }} aria-label={`Couleur ${c}`} aria-pressed={c === color} onClick={() => setColor(c)} />)}
          </div>
        </div>
        <div className="row end">
          {deck && <><ConfirmButton label="Supprimer la matière" confirmLabel="Supprimer aussi ses cartes ?" onConfirm={async () => { await store.deleteDeck(deck.id); toast('Matière supprimée'); onClose(); onDeleted?.(); }} /><span style={{ flex: 1 }} /></>}
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
          <button type="submit" className="btn pri">{deck ? 'Enregistrer' : 'Créer'}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- import CSV ---------- */
export function ImportDialog({ decks, deckId, onClose, onDone }: { decks: Deck[]; deckId?: string; onClose: () => void; onDone: (deckIds: string[]) => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [target, setTarget] = useState(deckId ?? decks[0]?.id ?? '__new');
  const [newName, setNewName] = useState('');
  const rows = useMemo(() => parseCSV(text), [text]);
  const needsDeck = rows.some((r) => !r.deck);

  const run = async () => {
    let def: string | null = target !== '__new' && decks.some((d) => d.id === target) ? target : null;
    if (!def && needsDeck) {
      if (!newName.trim()) { toast('Choisis ou nomme une matière.'); return; }
      def = await store.findOrCreateDeck(newName);
    }
    const res = await store.importRows(rows, def);
    toast(`${res.count} carte${res.count > 1 ? 's' : ''} importée${res.count > 1 ? 's' : ''}`);
    onClose(); onDone(res.deckIds);
  };

  return (
    <Modal title="Importer des cartes" onClose={onClose}>
      <div className="fld">
        <label htmlFor="i-text">Colle ton CSV ou choisis un fichier</label>
        <textarea id="i-text" className="in mono" rows={6} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={'question;réponse;matière;type;explication\nQuel port utilise LDAPS ?;`636/TCP`;Active Directory;question;LDAP chiffré en TLS'} />
        <input type="file" className="in" accept=".csv,.tsv,.txt,text/csv,text/plain" aria-label="Fichier CSV"
          onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
        <span className="hint">Séparateur ; , ou tabulation détecté tout seul. Colonnes 3 à 5 facultatives : matière (créée si besoin), type (question, explique, scenario), explication.</span>
      </div>
      {needsDeck && (
        <div className="fld">
          <label htmlFor="i-deck">Matière par défaut</label>
          <select id="i-deck" className="in" value={target} onChange={(e) => setTarget(e.target.value)}>
            {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            <option value="__new">+ Nouvelle matière…</option>
          </select>
          {target === '__new' && <input className="in" aria-label="Nom de la nouvelle matière" placeholder="Nom de la nouvelle matière" value={newName} onChange={(e) => setNewName(e.target.value)} />}
        </div>
      )}
      <div className="preview">
        {rows.length ? <><b>{rows.length} carte{rows.length > 1 ? 's' : ''} détectée{rows.length > 1 ? 's' : ''}</b>{rows.slice(0, 3).map((r, i) => <div key={i}>{r.q} → {r.a}{r.deck ? ` [${r.deck}]` : ''}</div>)}</> : 'Aucune carte détectée pour l’instant.'}
      </div>
      <div className="row end">
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn pri" disabled={!rows.length} onClick={() => void run()}>{rows.length ? `Importer ${rows.length} carte${rows.length > 1 ? 's' : ''}` : 'Importer'}</button>
      </div>
    </Modal>
  );
}

/* ---------- export d'une matière ---------- */
export function ExportDialog({ deck, cards, onClose }: { deck: Deck; cards: Card[]; onClose: () => void }) {
  const toast = useToast();
  const csv = useMemo(() => toCSV(cards.map((c) => ({ q: c.q, a: c.a, deck: deck.name, t: c.t, x: c.x }))), [cards, deck.name]);
  const download = () => {
    const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `${deck.name}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Modal title={`Exporter « ${deck.name} »`} onClose={onClose}>
      <textarea className="in mono" rows={8} readOnly value={csv} aria-label="CSV" />
      <div className="row end">
        <button className="btn" onClick={onClose}>Fermer</button>
        <button className="btn" onClick={() => navigator.clipboard.writeText(csv).then(() => toast('CSV copié'), () => toast('Copie impossible'))}>Copier</button>
        <button className="btn pri" onClick={download}>Télécharger</button>
      </div>
    </Modal>
  );
}

/* ---------- réglages, compte et sauvegarde ---------- */
export function SettingsDialog({ settings, onClose }: { settings: Settings; onClose: () => void }) {
  const toast = useToast();
  const sync = useSyncStatus();
  const [newPerDay, setNewPerDay] = useState(settings.newPerDay);
  const [typeAnswer, setTypeAnswer] = useState(settings.typeAnswer);
  const [retention, setRetention] = useState(settings.retention);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState('');

  const save = async () => {
    await store.saveSettings({ newPerDay: Math.max(0, Math.min(500, Math.round(newPerDay) || 0)), typeAnswer, retention });
    toast('Réglages enregistrés'); onClose();
  };
  const backup = async () => {
    const url = URL.createObjectURL(new Blob([await store.exportBackup()], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `neuron-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Modal title="Réglages" onClose={onClose}>
      <div className="fld">
        <label htmlFor="s-new">Nouvelles cartes par jour</label>
        <input id="s-new" className="in" type="number" min={0} max={500} inputMode="numeric" value={newPerDay} onChange={(e) => setNewPerDay(+e.target.value)} />
        <span className="hint">Entre 10 et 30, c’est l’idéal : trop de nouvelles cartes aujourd’hui, c’est une montagne de révisions dans une semaine.</span>
      </div>
      <label className="check">
        <input type="checkbox" checked={typeAnswer} onChange={(e) => setTypeAnswer(e.target.checked)} />
        <span><b>Écrire ma réponse avant de la voir</b><br /><span className="hint">Recommandé : c’est le rappel actif qui fait progresser.</span></span>
      </label>
      <div className="fld">
        <label htmlFor="s-ret">Objectif de mémorisation : {Math.round(retention * 100)} %</label>
        <input id="s-ret" type="range" min={0.8} max={0.95} step={0.01} value={retention} onChange={(e) => setRetention(+e.target.value)} />
        <span className="hint">90 % par défaut. Plus haut = tu retiens mieux mais tu révises plus souvent.</span>
      </div>

      <div className="fld">
        <span className="lab">Synchro téléphone / PC</span>
        {!syncConfigured && <div className="preview">Synchro non configurée : tes fiches restent sur cet appareil. Voir le README pour brancher Supabase (gratuit).</div>}
        {syncConfigured && sync.state === 'signed-out' && (sent
          ? <form style={{ display: "grid", gap: 8, justifyItems: "start" }} onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await verifyCode(email.trim(), code.replace(/\D/g, '')); toast('Connecté'); } catch (err) { toast(err instanceof Error ? err.message : 'Code refusé'); } finally { setBusy(false); } }}>
              <span className="hint">Mail envoyé à {email}. Clique sur le lien du mail (ou tape le code s’il y en a un), puis définis un mot de passe.</span>
              <div className="row" style={{ width: '100%' }}>
                <input className="in" style={{ flex: '1 1 160px', fontFamily: 'var(--mono)', letterSpacing: '.2em' }} inputMode="numeric" autoComplete="one-time-code" placeholder="Code" aria-label="Code reçu par mail" value={code} onChange={(e) => setCode(e.target.value)} />
                <button className="btn pri" type="submit" disabled={busy || code.replace(/\D/g, '').length < 6}>Valider</button>
              </div>
              <button type="button" className="btn sm ghost" onClick={() => { setSent(false); setCode(''); }}>Changer d’adresse ou renvoyer</button>
            </form>
          : <form style={{ display: 'grid', gap: 8 }} onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await signInPassword(email.trim(), pw); toast('Connecté'); setPw(''); } catch (err) { toast(err instanceof Error ? err.message : 'Connexion impossible'); } finally { setBusy(false); } }}>
              <input className="in" type="email" required autoComplete="email" placeholder="ton@email.fr" aria-label="Adresse e-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
              <input className="in" type="password" autoComplete="current-password" placeholder="Mot de passe" aria-label="Mot de passe" value={pw} onChange={(e) => setPw(e.target.value)} />
              <div className="row">
                <button className="btn pri" type="submit" disabled={busy || !pw}>Se connecter</button>
                <button className="btn sm ghost" type="button" disabled={!email.trim()} onClick={async () => { try { await signIn(email.trim()); setSent(true); } catch (err) { toast(err instanceof Error ? err.message : 'Envoi impossible'); } }}>Pas de mot de passe ? Recevoir un lien</button>
              </div>
              <span className="hint">Première fois : connecte-toi avec le lien, puis définis un mot de passe ici. Ensuite, utilise le mot de passe dans l’app installée sur l’écran d’accueil.</span>
            </form>)}
        {syncConfigured && sync.state !== 'signed-out' && (
          <div className="row">
            <span className="hint" style={{ flex: 1 }}>Connecté : {currentEmail()}{sync.last ? ` · dernière synchro ${new Date(sync.last).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}{sync.state === 'error' ? ` · erreur : ${sync.error}` : ''}</span>
            <button className="btn sm" onClick={() => void syncNow()}>Synchroniser</button>
            <button className="btn sm" onClick={() => void signOut()}>Se déconnecter</button>
          </div>
        )}
        {syncConfigured && sync.state !== 'signed-out' && (
          <form className="row" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await setPassword(pw); setPw(''); toast('Mot de passe enregistré'); } catch (err) { toast(err instanceof Error ? err.message : 'Échec'); } finally { setBusy(false); } }}>
            <input className="in" style={{ flex: '1 1 200px' }} type="password" autoComplete="new-password" minLength={6} placeholder="Nouveau mot de passe" aria-label="Nouveau mot de passe" value={pw} onChange={(e) => setPw(e.target.value)} />
            <button className="btn sm" type="submit" disabled={busy || pw.length < 6}>Définir le mot de passe</button>
          </form>
        )}
      </div>

      <GeminiSection />

      <div className="fld">
        <span className="lab">Sauvegarde</span>
        <div className="row">
          <button className="btn sm" onClick={() => void backup()}>Télécharger une sauvegarde</button>
          <label className="btn sm">Restaurer…<input type="file" accept=".json,application/json" className="sr"
            onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { await store.importBackup(await f.text()); toast('Sauvegarde restaurée'); } catch (err) { toast(err instanceof Error ? err.message : 'Fichier invalide'); } }} /></label>
        </div>
      </div>

      <div className="fld">
        <span className="lab">Remise à zéro</span>
        <span className="hint">« Recommencer » garde tes cartes mais efface leur progression, l’historique et la série. « Tout supprimer » efface aussi tes matières et tes cartes. Les deux s’appliquent à tous tes appareils synchronisés, sans retour possible : télécharge une sauvegarde avant si tu as un doute.</span>
        <div className="row">
          <ConfirmButton label="Recommencer à zéro" confirmLabel="Oui, effacer la progression" onConfirm={async () => { await store.resetProgress(); toast('Progression et série remises à zéro'); onClose(); }} />
          <ConfirmButton label="Tout supprimer" confirmLabel="Oui, tout supprimer" onConfirm={async () => { await store.deleteEverything(); toast('Tout a été supprimé'); onClose(); }} />
        </div>
      </div>

      <div className="row end">
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn pri" onClick={() => void save()}>Enregistrer</button>
      </div>
    </Modal>
  );
}

/* ---------- correction par IA (Gemini, clé personnelle) ---------- */
function GeminiSection() {
  const toast = useToast();
  const [has, setHas] = useState(!!getGeminiKey());
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState(getGeminiModel());
  const [models, setModels] = useState<string[]>([]);

  const connect = async () => {
    if (!key.trim()) return;
    setBusy(true);
    try {
      const r = await connectGemini(key);
      setHas(true); setKey(''); setModel(r.model); setModels(r.models);
      toast('Correction IA activée');
    } catch (e) { toast(e instanceof Error ? e.message : 'Clé invalide'); }
    setBusy(false);
  };
  const loadModels = async () => { try { setModels(await listModels(getGeminiKey())); } catch (e) { toast(e instanceof Error ? e.message : 'Erreur'); } };

  return (
    <div className="fld">
      <span className="lab">Correction par IA (Gemini)</span>
      {!has ? (
        <>
          <span className="hint">Colle ta clé API Gemini (gratuite sur <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" style={{ color: 'var(--primary-ink)' }}>Google AI Studio</a>). Elle reste uniquement sur cet appareil : ni dans le code, ni synchronisée. À refaire sur chaque appareil.</span>
          <form className="row" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
            <input className="in" style={{ flex: '1 1 220px' }} type="password" autoComplete="off" spellCheck={false} placeholder="Clé API Gemini" aria-label="Clé API Gemini" value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="btn pri" type="submit" disabled={busy || !key.trim()}>{busy ? 'Vérification…' : 'Activer'}</button>
          </form>
        </>
      ) : (
        <>
          <div className="row">
            <span className="hint" style={{ flex: 1 }}>Activée sur cet appareil. Tes réponses écrites sont envoyées à Google pour être corrigées (sur l’offre gratuite, Google peut s’en servir pour améliorer ses modèles).</span>
          </div>
          <div className="row">
            <select className="in" style={{ flex: '1 1 220px' }} aria-label="Modèle Gemini" value={model} onFocus={() => { if (!models.length) void loadModels(); }}
              onChange={(e) => { setModel(e.target.value); setGeminiModel(e.target.value); }}>
              {[...new Set([model, ...models])].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <button className="btn sm danger" onClick={() => { disconnectGemini(); setHas(false); toast('Clé supprimée de cet appareil'); }}>Retirer la clé</button>
          </div>
        </>
      )}
    </div>
  );
}
