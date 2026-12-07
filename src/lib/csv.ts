import type { CardType } from './db';

export interface CsvRow { q: string; a: string; deck: string; t: CardType; x: string }

const typeFrom = (v = ''): CardType => {
  const s = v.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (/^(expl|feyn)/.test(s)) return 'explain';
  if (/^(scen|troubl|depan|cas)/.test(s)) return 'scenario';
  return 'qa';
};

/** Parseur CSV tolérant : séparateur ; , ou tabulation détecté, guillemets, \n littéraux. */
export function parseCSV(input: string): CsvRow[] {
  const text = input.replace(/^﻿/, '');
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const sep = (['\t', ';', ','] as const)
    .map((c) => [c, first.split(c).length] as const)
    .sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch;
    } else if (ch === '"' && f === '') q = true;
    else if (ch === sep) { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(f); rows.push(row); row = []; f = '';
    } else f += ch;
  }
  row.push(f); rows.push(row);
  let out = rows.map((r) => r.map((x) => x.trim())).filter((r) => r[0] && r[1]);
  if (out.length && /^(question|recto|front|q)$/i.test(out[0][0])) out = out.slice(1);
  const nl = (s = '') => s.replace(/\\n/g, '\n');
  return out.map((r) => ({ q: nl(r[0]), a: nl(r[1]), deck: (r[2] ?? '').trim(), t: typeFrom(r[3]), x: nl(r[4]) }));
}

const TYPE_OUT: Record<CardType, string> = { qa: 'question', explain: 'explique', scenario: 'scenario' };

export function toCSV(rows: { q: string; a: string; deck: string; t: CardType; x: string }[]): string {
  const cell = (s: string) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
  return 'question;réponse;matière;type;explication\n'
    + rows.map((r) => [r.q, r.a, r.deck, TYPE_OUT[r.t], r.x].map(cell).join(';')).join('\n');
}
