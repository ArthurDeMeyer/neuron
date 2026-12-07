/**
 * Correction sans IA : on repère les mots-clés de la réponse attendue
 * (commandes, ports, chemins, termes techniques) et on regarde lesquels
 * apparaissent dans la réponse écrite. Gratuit, instantané, hors ligne.
 */
const STOP = new Set(
  ('alors aussi autre avec avoir avant cela celle celui cette ceux chaque comme dans depuis donc elle elles entre est être fait faire '
  + 'leur leurs mais même moins notre nous par parce pas peut plus pour quand que quel quelle quels qui sans selon ses son sont sous '
  + 'sur tous tout toute toutes très une vers votre vous permet permettre utilise utiliser utilisé exemple ainsi être cest ceci '
  + 'the and for with this that from are'
  ).split(' ')
);

export const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ');

export interface MatchResult {
  keywords: string[];
  found: string[];
  missing: string[];
  ratio: number; // 0..1
}

export function extractKeywords(answer: string): string[] {
  const out: string[] = [];
  const add = (k: string) => {
    const n = norm(k).trim();
    if (n && !out.some((o) => norm(o) === n)) out.push(k.trim());
  };
  // 1. Code entre backticks : `ls -la`, `22/TCP`
  for (const m of answer.matchAll(/`([^`]+)`/g)) add(m[1]);
  const rest = answer.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]+`/g, ' ');
  // 2. Nombres, ports, adresses, chemins, sigles (DNS, TCP, GPO…)
  for (const m of rest.matchAll(/(?:\/[\w.\-/]+|\b\d+(?:[./:]\d+)*\b|\b[A-Z][A-Z0-9]{1,}\b)/g)) add(m[0]);
  // 3. Mots porteurs de sens (5 lettres et plus, hors mots vides)
  for (const m of rest.matchAll(/[\p{L}][\p{L}\-]{4,}/gu)) {
    if (!STOP.has(norm(m[0]))) add(m[0]);
  }
  return out.slice(0, 12);
}

const tokens = (s: string) => norm(s).split(/[^a-z0-9$_.\-]+/).map((x) => x.replace(/^[.\-]+|[.]+$/g, '')).filter((x) => x.length >= 2 || /\d/.test(x));

export function matchAnswer(expected: string, typed: string): MatchResult {
  const keywords = extractKeywords(expected);
  const flat = ' ' + norm(typed).replace(/\s+/g, ' ') + ' ';
  const words = new Set(tokens(typed));
  const has = (tok: string) =>
    words.has(tok) || flat.includes(tok)
    // même racine (6 premières lettres) pour les mots simples : « authentifie » ≈ « authentification »
    || (/^[a-z\-]{6,}$/.test(tok) && [...words].some((w) => w.slice(0, 6) === tok.slice(0, 6)));
  const found: string[] = [];
  const missing: string[] = [];
  for (const k of keywords) {
    // Un mot-clé composé (`636/TCP`, une commande) compte si ~70 % de ses morceaux sont là
    const parts = tokens(k);
    const ok = parts.length ? parts.filter(has).length / parts.length >= 0.7 : flat.includes(norm(k));
    (ok ? found : missing).push(k);
  }
  return { keywords, found, missing, ratio: keywords.length ? found.length / keywords.length : 0 };
}
