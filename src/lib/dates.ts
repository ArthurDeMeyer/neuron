/** Dates en heure locale : une « journée » de révision suit le fuseau de l'appareil. */
const pad = (n: number) => String(n).padStart(2, '0');

export const dayKey = (d: Date | number = new Date()): string => {
  const x = new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
};

export const endOfToday = (): number => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.getTime();
};

export const addDaysKey = (key: string, n: number): string => {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n));
};

/** Nombre de jours calendaires entre maintenant et `ts` (0 = aujourd'hui). */
export const daysFromToday = (ts: number): number => {
  const a = new Date(); a.setHours(0, 0, 0, 0);
  const b = new Date(ts); b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 864e5);
};

export const fmtDays = (d: number): string => {
  if (d <= 0) return "aujourd'hui";
  if (d === 1) return '1 j';
  if (d < 30) return `${d} j`;
  if (d < 365) return `${Math.round(d / 30)} mois`;
  return `${Math.round(d / 36.5) / 10} an`;
};
