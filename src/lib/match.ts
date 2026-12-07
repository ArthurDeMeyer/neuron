/**
 * Correction sans IA : on repère les notions clés de la réponse attendue et on regarde
 * lesquelles apparaissent dans la réponse écrite. Gratuit, instantané, hors ligne.
 *
 * Notions clés, par ordre de priorité :
 *  1. les termes en **gras** dans la réponse (choisis par l'auteur de la carte) ;
 *  2. sinon : le code entre backticks, les sigles (DNS, GPO…), les nombres/ports, et quelques mots porteurs de sens.
 */
const STOP = new Set((
  'alors aussi autre autres avant avec avoir cela celle celles celui cette ceux chaque comme dans depuis dessus dessous donc '
  + 'elle elles encore entre etre fait faire font leur leurs mais meme moins notre nous parce peut peuvent plus pour pourquoi '
  + 'quand quel quelle quels quelles sans selon sont sous toujours tous tout toute toutes tres vers votre vous ainsi alors '
  + 'permet permettent permettre utilise utilisent utiliser utilisee utilises exemple chose choses partie parties niveau '
  + 'appuie appuient repose reposent passe passent sert servent existe agit fonctionne marche donne donnent voir avoir '
  + 'beaucoup souvent jamais seulement surtout notamment egalement simplement vraiment premier premiere second seconde '
  + 'consequence important importante principal principale different differente chez dont lequel laquelle lesquels '
  + 'the and for with this that from are'
).split(' '));

/** Équivalences courantes : on accepte l'un pour l'autre. */
const SYN: string[][] = [
  ['poste', 'postes', 'ordinateur', 'ordinateurs', 'pc', 'machine', 'machines', 'client', 'clients', 'workstation'],
  ['compte', 'comptes', 'utilisateur', 'utilisateurs', 'user', 'users', 'identite', 'identites'],
  ['serveur', 'serveurs', 'server', 'servers'],
  ['dc', 'controleur', 'controleurs', 'dcs'],
  ['ldap', 'annuaire'],
  ['mdp', 'mot', 'password', 'passwords'],
  ['gpo', 'strategie', 'strategies', 'gpos'],
  ['sso', 'authentification', 'authentifier', 'auth']
];

export const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ');

/** Racine grossière : minuscules, sans accents, sans pluriel. */
const stem = (w: string) => { const n = norm(w); return n.length > 3 ? n.replace(/(aux|eaux|s|x)$/, (m) => (m === 'aux' ? 'al' : m === 'eaux' ? 'eau' : '')) : n; };
const synOf = (w: string): string[] => { const s = stem(w); const g = SYN.find((grp) => grp.some((x) => stem(x) === s)); return g ? g.map(stem) : [s]; };

export interface MatchResult {
  keywords: string[];
  found: string[];
  missing: string[];
  ratio: number; // 0..1
  /** true si les notions viennent du **gras** de la carte (plus fiables) */
  explicit: boolean;
}

export function extractKeywords(answer: string): { list: string[]; explicit: boolean } {
  const bold = [...answer.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1].trim()).filter(Boolean);
  if (bold.length) return { list: [...new Set(bold)].slice(0, 10), explicit: true };
  const out: string[] = [];
  const add = (k: string) => { const n = stem(k.trim()); if (n && !out.some((o) => stem(o) === n)) out.push(k.trim()); };
  for (const m of answer.matchAll(/`([^`]+)`/g)) add(m[1]);
  const rest = answer.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]+`/g, ' ');
  for (const m of rest.matchAll(/(?:\/[\w.\-/]+|\b\d+(?:[./:]\d+)*[A-Za-z]?\b|\b[A-Z][A-Za-z0-9]*[A-Z0-9]\b)/g)) add(m[0]);
  for (const m of rest.matchAll(/[\p{L}][\p{L}\-]{5,}/gu)) if (!STOP.has(norm(m[0])) && !STOP.has(stem(m[0]))) add(m[0]);
  return { list: out.slice(0, 10), explicit: false };
}

const tokens = (s: string) => norm(s).split(/[^a-z0-9$_.\-]+/).map((x) => x.replace(/^[.\-]+|[.]+$/g, '')).filter((x) => x.length >= 2 || /\d/.test(x));

export function matchAnswer(expected: string, typed: string): MatchResult {
  const { list: keywords, explicit } = extractKeywords(expected);
  const flat = ' ' + norm(typed).replace(/\s+/g, ' ') + ' ';
  const words = tokens(typed);
  const stems = new Set(words.map(stem));
  const has = (tok: string) => {
    if (flat.includes(' ' + tok + ' ') || (tok.length > 3 && flat.includes(tok))) return true;
    if (synOf(tok).some((s) => stems.has(s))) return true;
    // même début de mot (6 lettres) : « authentifie » ≈ « authentification »
    return /^[a-z\-]{6,}$/.test(tok) && words.some((w) => w.slice(0, 6) === tok.slice(0, 6));
  };
  const found: string[] = [], missing: string[] = [];
  for (const k of keywords) {
    const parts = tokens(k);
    // Un terme composé (`636/TCP`, une commande, « jonction au domaine ») compte si ~70 % de ses morceaux sont là
    const ok = parts.length ? parts.filter(has).length / parts.length >= 0.7 : flat.includes(norm(k));
    (ok ? found : missing).push(k);
  }
  return { keywords, found, missing, ratio: keywords.length ? found.length / keywords.length : 0, explicit };
}
