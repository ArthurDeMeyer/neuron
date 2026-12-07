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
/** Ordre de préférence : rapide et économe d'abord (largement suffisant pour corriger une fiche). */
const PREFERRED = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.5-flash'];

export const getGeminiKey = () => { try { return localStorage.getItem(K_KEY) ?? ''; } catch { return ''; } };
export const getGeminiModel = () => { try { return localStorage.getItem(K_MODEL) ?? PREFERRED[0]; } catch { return PREFERRED[0]; } };

export class GeminiError extends Error {
  constructor(message: string, public kind: 'key' | 'quota' | 'network' | 'other') { super(message); }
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
  if (res.status === 429) throw new GeminiError('Quota gratuit de Gemini atteint pour le moment. Réessaie dans une minute (ou demain).', 'quota');
  if (res.status === 400 && /api key/i.test(msg) || res.status === 401 || res.status === 403) throw new GeminiError('Clé Gemini refusée. Vérifie-la dans les Réglages.', 'key');
  throw new GeminiError(msg, 'other');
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
  initGemini();
  return { model, models };
}
export function setGeminiModel(model: string) { localStorage.setItem(K_MODEL, model); initGemini(); }
export function disconnectGemini() { localStorage.removeItem(K_KEY); localStorage.removeItem(K_MODEL); setAiProvider(null); }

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

    const data = await call(`models/${encodeURIComponent(getGeminiModel())}:generateContent`, key, {
      method: 'POST',
      signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: SCHEMA, maxOutputTokens: 600 }
      })
    }) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };

    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    let v: Partial<AiVerdict>;
    try { v = JSON.parse(text); } catch { throw new GeminiError('Réponse de Gemini illisible.', 'other'); }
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
