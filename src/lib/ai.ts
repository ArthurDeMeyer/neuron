/**
 * Correction par IA (facultative). Neuron reste gratuit : chacun branche SA clé,
 * saisie dans les Réglages et gardée uniquement sur l'appareil (jamais dans le code,
 * jamais synchronisée). Sans clé ou hors ligne, la checklist prend le relais.
 *
 * Un fournisseur implémente `AiProvider`. Aujourd'hui : Google Gemini (voir gemini.ts).
 */
import type { CardType } from './db';

export interface AiVerdict {
  verdict: 'juste' | 'partiel' | 'faux';
  feedback: string;
  /** points clés couverts par la réponse (parmi ceux fournis) */
  covered: string[];
  /** ce qui manque ou est faux, en quelques mots */
  missing: string[];
  suggestedGrade: 1 | 2 | 3 | 4;
}
export interface AiCard { q: string; a: string; x?: string; t: CardType }

export interface AiProvider {
  name: string;
  gradeAnswer?(input: { q: string; expected: string; typed: string; type: CardType; keyPoints: string[]; explicit?: boolean; explanation?: string }, signal?: AbortSignal): Promise<AiVerdict>;
  generateCards?(input: { text: string; deckName: string; count: number }): Promise<AiCard[]>;
}

let provider: AiProvider | null = null;
const subs = new Set<() => void>();
export const setAiProvider = (p: AiProvider | null) => { provider = p; subs.forEach((f) => f()); };
export const getAiProvider = () => provider;
export const onAiProvider = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
