/**
 * Point d'extension IA (désactivé par défaut : Neuron reste 100 % gratuit).
 *
 * Aujourd'hui :
 *  - la correction se fait sans IA (voir match.ts) ;
 *  - les fiches se génèrent hors de l'app (Claude produit un CSV, importé ensuite).
 *
 * Pour brancher une IA plus tard, implémenter `AiProvider` (par ex. via une fonction
 * serveur qui garde la clé API secrète, ou un modèle local Ollama) et l'enregistrer
 * avec `setAiProvider`. L'interface de révision affichera alors le bouton de correction.
 */
import type { CardType } from './db';

export interface AiVerdict { verdict: 'juste' | 'partiel' | 'faux'; feedback: string; missing: string[]; suggestedGrade: 1 | 2 | 3 | 4 }
export interface AiCard { q: string; a: string; x?: string; t: CardType }

export interface AiProvider {
  name: string;
  gradeAnswer?(input: { q: string; expected: string; typed: string; type: CardType }): Promise<AiVerdict>;
  generateCards?(input: { text: string; deckName: string; count: number }): Promise<AiCard[]>;
}

let provider: AiProvider | null = null;
export const setAiProvider = (p: AiProvider | null) => { provider = p; };
export const getAiProvider = () => provider;
