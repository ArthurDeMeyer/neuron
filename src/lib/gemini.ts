import { setAiProvider, type AiProvider, type AiVerdict } from './ai';
import { CARD_TYPES } from './db';

/**
 * Google Gemini, appelé directement depuis le navigateur avec la clé de l'utilisateur.
 * La clé reste dans le localStorage de l'appareil : elle n'est ni dans le dépôt, ni synchronisée.
 * Doc : https://ai.google.dev/gemini-api/docs
 */
const API = 'https://generativelanguage.googleapis.com/v1beta';
const K_KEY = 'neuron-gemini-key';
const K_MODEL = 'neuron-gemini-model';
const K_MODELS = 'neuron-gemini-models';
/** Ordre de préférence : rapide et économe d'abord (largement suffisant pour corriger une fiche). */
const PREFERRED = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];

export const getGeminiKey = () => { try { return localStorage.getItem(K_KEY) ?? ''; } catch { return ''; } };
export const getGeminiModel = () => { try { return localStorage.getItem(K_MODEL) ?? PREFERRED[0]; } catch { return PREFERRED[0]; } };

export class GeminiError extends Error {
  constructor(message: string, public kind: 'key' | 'quota' | 'busy' | 'network' | 'other', public detail = '') { super(message); }
}

async function call(path: string, key: string, init?: RequestInit): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${API}/${path}`, { ...init, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, ...(init?.headers ?? {}) } });
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') throw e;
    throw new GeminiError('Pas de connexion à Gemini.', 'network');
  }
  if (res.ok) return res.json();
  const body = await res.json().catch(() => ({})) as { error?: { message?: string; status?: string } };
  const msg = body.error?.message ?? `Erreur ${res.status}`;
  const detail = `${res.status} ${msg}`.slice(0, 160);
  if (res.status === 503 || res.status === 500 || res.status === 504) throw new GeminiError('Gemini est surchargé en ce moment.', 'busy', `surchargé (${res.status})`);
  if (res.status === 429) throw new GeminiError('Quota gratuit de Gemini atteint pour le moment. Réessaie dans une minute (ou demain).', 'quota', 'quota atteint (429)');
  if (res.status === 400 && /api key/i.test(msg) || res.status === 401 || res.status === 403) throw new GeminiError('Clé Gemini refusée. Vérifie-la dans les Réglages.', 'key', detail);
  if (res.status === 404) throw new GeminiError(msg, 'other', 'modèle introuvable (404)');
  throw new GeminiError(msg, 'other', detail);
}

/** Liste les modèles utilisables avec cette clé (generateContent, texte). */
export async function listModels(key: string): Promise<string[]> {
  const data = await call('models?pageSize=200', key) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  return (data.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini/.test(n) && !/(image|tts|audio|live|embed|vision|thinking-exp|computer)/.test(n));
}

export function pickModel(models: string[]): string {
  return PREFERRED.find((m) => models.includes(m))
    ?? models.find((m) => /flash-lite/.test(m) && !/preview|exp/.test(m))
    ?? models.find((m) => /flash/.test(m) && !/preview|exp/.test(m))
    ?? models[0] ?? PREFERRED[0];
}

/** Vérifie la clé, choisit un modèle, l'enregistre sur l'appareil et active la correction IA. */
export async function connectGemini(key: string): Promise<{ model: string; models: string[] }> {
  const models = await listModels(key.trim());
  const model = pickModel(models);
  localStorage.setItem(K_KEY, key.trim());
  localStorage.setItem(K_MODEL, model);
  localStorage.setItem(K_MODELS, JSON.stringify(models));
  initGemini();
  return { model, models };
}
export function setGeminiModel(model: string) { localStorage.setItem(K_MODEL, model); initGemini(); }
export function disconnectGemini() { localStorage.removeItem(K_KEY); localStorage.removeItem(K_MODEL); localStorage.removeItem(K_MODELS); setAiProvider(null); }

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    verdict: { type: 'STRING', enum: ['juste', 'partiel', 'faux'] },
    feedback: { type: 'STRING' },
    covered: { type: 'ARRAY', items: { type: 'STRING' } },
    missing: { type: 'ARRAY', items: { type: 'STRING' } },
    suggestedGrade: { type: 'INTEGER' }
  },
  required: ['verdict', 'feedback', 'covered', 'missing', 'suggestedGrade']
};

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); rej(new DOMException('aborted', 'AbortError')); }, { once: true });
});

/** Modèles de secours : ceux de la clé, dans l'ordre de préférence, sans le modèle principal. */
async function fallbackModels(key: string, main: string): Promise<string[]> {
  let models: string[] = [];
  try { models = JSON.parse(localStorage.getItem(K_MODELS) ?? '[]'); } catch { /* rien */ }
  if (!models.length) {
    try { models = await listModels(key); localStorage.setItem(K_MODELS, JSON.stringify(models)); } catch { models = PREFERRED; }
  }
  const ordered = [...PREFERRED.filter((m) => models.includes(m)), ...models.filter((m) => /flash/.test(m) && !/preview|exp/.test(m))];
  return [...new Set(ordered)].filter((m) => m !== main).slice(0, 3);
}

/**
 * Gemini renvoie souvent 503 (« modèle très demandé ») : on réessaie le modèle principal
 * avec une courte attente, puis on bascule sur d'autres modèles Flash gratuits.
 * Une clé refusée arrête tout de suite.
 */
async function withFallback<T>(key: string, run: (model: string) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const main = getGeminiModel();
  const attempts: [string, number][] = [[main, 0], [main, 1500]];
  for (const m of await fallbackModels(key, main)) attempts.push([m, 400]);
  const reasons: string[] = [];
  let quota = false;
  for (const [model, wait] of attempts) {
    if (wait) await sleep(wait, signal);
    try { return await run(model); }
    catch (e) {
      if ((e as Error)?.name === 'AbortError') throw e;
      if (e instanceof GeminiError && (e.kind === 'key' || e.kind === 'network')) throw e;
      if (e instanceof GeminiError && e.kind === 'quota') quota = true;
      const why = e instanceof GeminiError ? (e.detail || e.message) : String((e as Error)?.message ?? e);
      const label = model.replace(/^gemini-/, '');
      if (!reasons.some((r) => r === `${label} : ${why}`)) reasons.push(`${label} : ${why}`);
    }
  }
  const detail = reasons.join(' · ');
  throw quota ? new GeminiError('Quota gratuit de Gemini atteint pour le moment.', 'quota', detail)
    : new GeminiError('Gemini n’a pas pu corriger.', 'busy', detail);
}

const gemini: AiProvider = {
  name: 'Gemini',
  async gradeAnswer({ q, expected, typed, type, keyPoints, explanation }, signal) {
    const key = getGeminiKey();
    if (!key) throw new GeminiError('Pas de clé Gemini.', 'key');
    const prompt = [
      'Tu es un formateur exigeant mais bienveillant en administration systèmes, réseaux et cybersécurité.',
      'Un apprenant révise une fiche. Corrige sa réponse sur le FOND, pas sur l’orthographe ni le style.',
      'Accepte toute formulation équivalente et correcte, même très différente de la réponse attendue ou incomplète dans la forme.',
      type === 'qa' ? 'Fiche de type Question : la réponse doit contenir l’information précise demandée.'
        : `Fiche de type ${CARD_TYPES[type].label} : on attend une explication ou une démarche ; juge si les idées essentielles sont là.`,
      '',
      `Question : ${q}`,
      `Réponse attendue : ${expected}`,
      explanation ? `Contexte pour le correcteur : ${explanation}` : '',
      keyPoints.length ? `Points clés (recopie exactement ceux qui sont couverts dans "covered") : ${keyPoints.map((k) => `"${k}"`).join(', ')}` : '',
      `Réponse de l’apprenant : """${typed}"""`,
      '',
      'Réponds en JSON :',
      '- verdict : "juste", "partiel" ou "faux"',
      '- feedback : 1 à 2 phrases en français, tutoiement, concrètes : ce qui est juste et l’erreur ou l’oubli principal',
      '- covered : les points clés couverts (texte exact de la liste)',
      '- missing : 0 à 3 notions manquantes ou fausses, en quelques mots',
      '- suggestedGrade : 1 = raté (faux ou à côté), 2 = dur (partiel), 3 = bien (juste), 4 = facile (juste, complet et précis)'
    ].filter(Boolean).join('\n');

    const makeBody = (thinking: boolean) => JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2, responseMimeType: 'application/json', responseSchema: SCHEMA,
        // La réflexion des modèles 3.x compte dans maxOutputTokens : on la limite et on laisse de la marge.
        maxOutputTokens: 4096, ...(thinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {})
      }
    });
    type Res = { candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[]; promptFeedback?: { blockReason?: string } };
    const runModel = async (model: string): Promise<string> => {
      const path = `models/${encodeURIComponent(model)}:generateContent`;
      let data: Res;
      try { data = await call(path, key, { method: 'POST', signal, body: makeBody(true) }) as Res; }
      catch (e) {
        if (e instanceof GeminiError && e.kind === 'other' && /thinking/i.test(e.message)) data = await call(path, key, { method: 'POST', signal, body: makeBody(false) }) as Res;
        else throw e;
      }
      if (data.promptFeedback?.blockReason) throw new GeminiError('Réponse bloquée par Gemini.', 'other', `bloqué (${data.promptFeedback.blockReason})`);
      const c = data.candidates?.[0];
      const text = c?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('') ?? '';
      if (!text.trim()) throw new GeminiError('Réponse vide.', 'other', c?.finishReason === 'MAX_TOKENS' ? 'réponse coupée (MAX_TOKENS)' : `réponse vide (${c?.finishReason ?? '?'})`);
      try { JSON.parse(text); } catch { throw new GeminiError('Réponse de Gemini illisible.', 'other', c?.finishReason === 'MAX_TOKENS' ? 'réponse coupée (MAX_TOKENS)' : 'JSON illisible'); }
      return text;
    };
    const text = await withFallback(key, runModel, signal);
    let v: Partial<AiVerdict>;
    v = JSON.parse(text);
    const g = Number(v.suggestedGrade);
    return {
      verdict: v.verdict === 'juste' || v.verdict === 'faux' ? v.verdict : 'partiel',
      feedback: String(v.feedback ?? '').slice(0, 600),
      covered: Array.isArray(v.covered) ? v.covered.map(String).filter((c) => keyPoints.includes(c)) : [],
      missing: Array.isArray(v.missing) ? v.missing.map(String).slice(0, 3) : [],
      suggestedGrade: (g >= 1 && g <= 4 ? g : 2) as AiVerdict['suggestedGrade']
    };
  }
};

/** À appeler au démarrage : active Gemini si une clé est enregistrée sur cet appareil. */
export function initGemini() { setAiProvider(getGeminiKey() ? gemini : null); }
