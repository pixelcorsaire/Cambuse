import type { Unit } from './db';

export const uid = () => crypto.randomUUID();

// ---------- Dates (toujours en texte AAAA-MM-JJ, heure locale) ----------

const pad = (n: number) => String(n).padStart(2, '0');
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const todayISO = () => toISO(new Date());

export function addDays(iso: string, n: number) {
  const d = toDate(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** Lundi de la semaine contenant cette date. */
export const mondayOf = (iso: string) => addDays(iso, -((toDate(iso).getDay() + 6) % 7));

export const weekDays = (monday: string) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export const dayLabel = (iso: string) =>
  cap(toDate(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));

/** "demain", "jeudi", "12 janv."… pour une date limite. */
export function dueLabel(iso: string, today: string) {
  if (iso < today) return 'date dépassée';
  if (iso === today) return 'aujourd’hui';
  if (iso === addDays(today, 1)) return 'demain';
  return toDate(iso).toLocaleDateString('fr-FR', iso < addDays(today, 7) ? { weekday: 'long' } : { day: 'numeric', month: 'short' });
}

/** "31/12" */
export const shortDate = (iso: string) => iso.split('-').slice(1).reverse().join('/');

/** "jeudi midi" */
export const whenLabel = (iso: string, slot: 'lunch' | 'dinner') =>
  `${toDate(iso).toLocaleDateString('fr-FR', { weekday: 'long' })} ${slot === 'lunch' ? 'midi' : 'soir'}`;

export function weekLabel(monday: string) {
  const a = toDate(monday);
  const b = toDate(addDays(monday, 6));
  const end = b.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const start = a.getMonth() === b.getMonth() ? String(a.getDate()) : a.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  return `${start} – ${end}`;
}

// ---------- Quantités ----------

const num = (n: number, digits: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: digits });

/** 1500 g -> "1,5 kg", 200 ml -> "200 ml", 3 pièces -> "3" */
export function fmtQty(q: number, unit: Unit) {
  if (unit === 'pc') return num(q, 2);
  if (q >= 1000) return `${num(q / 1000, 3)} ${unit === 'g' ? 'kg' : 'L'}`;
  return `${num(q, 1)} ${unit}`;
}

/** Quantité brute en unité de base, pour un champ de saisie. */
export const qtyToInput = (q: number) => String(Math.round(q * 100) / 100).replace('.', ',');

const FACTORS: Record<Unit, Record<string, number>> = {
  g: { '': 1, g: 1, kg: 1000 },
  ml: { '': 1, ml: 1, cl: 10, l: 1000 },
  pc: { '': 1 },
};

/** "1500", "1,5 kg", "20 cl" -> unité de base, ou null si invalide. */
export function parseQty(input: string, unit: Unit): number | null {
  const m = /^(\d+(?:[.,]\d+)?)([a-z]*)$/.exec(input.replace(/\s/g, '').toLowerCase());
  const factor = m && FACTORS[unit][m[2]];
  return m && factor ? Math.round(parseFloat(m[1].replace(',', '.')) * factor * 100) / 100 : null;
}

export const UNIT_LABELS: Record<Unit, string> = { g: 'g', ml: 'ml', pc: 'pièce(s)' };

/** Recherche sans tenir compte des accents ni des majuscules. */
export const norm = (s: string) =>
  s.toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
