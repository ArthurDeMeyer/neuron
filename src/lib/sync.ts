import { createClient, type SupabaseClient, type Session } from '@supabase/supabase-js';
import { db } from './db';
import { onLocalChange } from './store';

/**
 * Synchro entre appareils via Supabase (offre gratuite).
 * Principe « local d'abord » : tout est écrit dans IndexedDB, puis envoyé quand le réseau est là.
 * Une seule table `items` (voir supabase/schema.sql) ; conflit = la modification la plus récente gagne.
 */
const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const syncConfigured = !!(URL_ && KEY);
export const supabase: SupabaseClient | null = syncConfigured ? createClient(URL_!, KEY!) : null;

type Kind = 'deck' | 'card' | 'log' | 'settings';
const TABLES = { deck: db.decks, card: db.cards, log: db.logs, settings: db.settings } as const;

export type SyncStatus = { state: 'off' | 'signed-out' | 'idle' | 'syncing' | 'offline' | 'error'; last?: number; error?: string };
let status: SyncStatus = { state: syncConfigured ? 'signed-out' : 'off' };
const subs = new Set<(s: SyncStatus) => void>();
const set = (s: SyncStatus) => { status = s; subs.forEach((f) => f(s)); };
export const getSyncStatus = () => status;
export const onSyncStatus = (f: (s: SyncStatus) => void) => { subs.add(f); return () => subs.delete(f); };

let session: Session | null = null;
let running = false, again = false;

async function push(userId: string) {
  for (const kind of Object.keys(TABLES) as Kind[]) {
    const table = TABLES[kind] as unknown as import('dexie').Table<{ id: string; updatedAt: number; deleted: 0 | 1; dirty: 0 | 1 }, string>;
    const dirty = await table.where('dirty').equals(1).toArray();
    for (let i = 0; i < dirty.length; i += 400) {
      const chunk = dirty.slice(i, i + 400);
      const rows = chunk.map(({ dirty: _d, ...payload }) => ({
        user_id: userId, id: payload.id, kind, payload, updated_at: payload.updatedAt, deleted: !!payload.deleted
      }));
      const { error } = await supabase!.from('items').upsert(rows, { onConflict: 'user_id,id' });
      if (error) throw error;
      // Ne nettoyer que si rien n'a bougé entre-temps
      await db.transaction('rw', table, async () => {
        for (const r of chunk) {
          const cur = await table.get(r.id);
          if (cur && cur.updatedAt === r.updatedAt) await table.update(r.id, { dirty: 0 });
        }
      });
    }
  }
}

async function pull() {
  const cursor = ((await db.kv.get('pullCursor'))?.value as string | undefined) ?? '1970-01-01T00:00:00Z';
  // Petit recouvrement de 5 s pour ne rien rater, les doublons sont sans effet
  const since = new Date(new Date(cursor).getTime() - 5000).toISOString();
  let max = cursor;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase!.from('items')
      .select('id, kind, payload, updated_at, synced_at')
      .gt('synced_at', since).order('synced_at', { ascending: true }).range(from, from + 999);
    if (error) throw error;
    for (const row of data ?? []) {
      const table = TABLES[row.kind as Kind] as unknown as import('dexie').Table<{ id: string; updatedAt: number; dirty: 0 | 1 }, string>;
      if (!table) continue;
      const local = await table.get(row.id);
      if (!local || row.updated_at >= local.updatedAt) await table.put({ ...row.payload, dirty: 0 });
      if (row.synced_at > max) max = row.synced_at;
    }
    if (!data || data.length < 1000) break;
  }
  await db.kv.put({ key: 'pullCursor', value: max });
}

export async function syncNow() {
  if (!supabase || !session) return;
  if (running) { again = true; return; }
  if (!navigator.onLine) { set({ ...status, state: 'offline' }); return; }
  running = true;
  set({ ...status, state: 'syncing' });
  try {
    await push(session.user.id);
    await pull();
    set({ state: 'idle', last: Date.now() });
  } catch (e) {
    set({ state: 'error', last: status.last, error: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e) });
  } finally {
    running = false;
    if (again) { again = false; void syncNow(); }
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
const soon = (ms = 2500) => { clearTimeout(timer); timer = setTimeout(() => void syncNow(), ms); };

export function startSync() {
  if (!supabase) return;
  supabase.auth.getSession().then(({ data }) => {
    session = data.session;
    set({ state: session ? 'idle' : 'signed-out' });
    if (session) void syncNow();
  });
  supabase.auth.onAuthStateChange((_e, s) => {
    const was = session?.user.id;
    session = s;
    if (!s) set({ state: 'signed-out' });
    else if (s.user.id !== was) void syncNow();
  });
  onLocalChange(() => soon());
  window.addEventListener('online', () => soon(200));
  window.addEventListener('offline', () => set({ ...status, state: 'offline' }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(200); });
  setInterval(() => { if (document.visibilityState === 'visible') void syncNow(); }, 60_000);
}

export async function signIn(email: string) {
  if (!supabase) throw new Error('Synchro non configurée.');
  const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL } });
  if (error) throw error;
}
export async function verifyCode(email: string, code: string) {
  if (!supabase) throw new Error('Synchro non configurée.');
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
  if (error) throw new Error(/expired|invalid/i.test(error.message) ? 'Code incorrect ou expiré. Redemande un code.' : error.message);
}
export async function signInPassword(email: string, password: string) {
  if (!supabase) throw new Error('Synchro non configurée.');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(/invalid login/i.test(error.message) ? 'E-mail ou mot de passe incorrect. Définis d’abord un mot de passe depuis un appareil déjà connecté.' : error.message);
}
export async function setPassword(password: string) {
  if (!supabase) throw new Error('Synchro non configurée.');
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new Error(/weak|at least/i.test(error.message) ? 'Mot de passe trop court (6 caractères minimum).' : error.message);
}
export async function signOut() { await supabase?.auth.signOut(); }
export const currentEmail = () => session?.user.email ?? null;
