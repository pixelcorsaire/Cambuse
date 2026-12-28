import type { Ingredient, Unit } from './db';
import { norm } from './utils.ts';

/**
 * Lit une recette collée (IA, site, message) : titre, portions, ingrédients, étapes.
 * Ce n'est qu'un brouillon : tout est relu dans la fiche du plat avant d'être enregistré.
 */

export interface Qty {
  n: number;
  unit: Unit | 'pack' | 'cas' | 'cac' | 'pinch';
}

export interface ReadLine {
  /** Texte d'origine, montré pour vérification. */
  text: string;
  name: string;
  qty: Qty | null;
  /** Deuxième quantité, entre parenthèses : « 1 boîte (140 g) ». */
  alt: Qty | null;
}

export interface ReadRecipe {
  name: string;
  icon: string;
  servings: number | null;
  lines: ReadLine[];
  /** Eau, sel et poivre : utiles à lire, mais pas suivis dans le stock. */
  extras: string[];
  notes: string;
}

// ---------- Quantités ----------

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const WORDS: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, demi: 0.5, demie: 0.5 };

const NUM = String.raw`(?:\d{1,3}(?: \d{3})+(?!\d)|\d+ \d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)? ?[½¼¾⅓⅔]?|[½¼¾⅓⅔]|(?:une? )?demie?(?=[ -])|(?:une?|deux|trois|quatre|cinq|six)(?= ))`;
const END = '(?![a-zà-ÿœ])';

const UNITS: Array<[RegExp, Qty['unit'], number]> = ([
  ['kg|kilos?', 'g', 1000],
  ['grammes?|gr|g', 'g', 1],
  ['ml|millilitres?', 'ml', 1],
  ['cl|centilitres?', 'ml', 10],
  ['dl', 'ml', 100],
  ['litres?|l', 'ml', 1000],
  [String.raw`c(?:uill?(?:[eè]res?|\.)?|\.)? ?(?:[àa]\.?)? ?s(?:oupe)?`, 'cas', 1],
  [String.raw`c(?:uill?(?:[eè]res?|\.)?|\.)? ?(?:[àa]\.?)? ?c(?:af[ée])?`, 'cac', 1],
  ['pinc[ée]es?', 'pinch', 1],
  ['verres?', 'ml', 200],
  ['noix(?= de beurre)|noisettes?(?= de beurre)', 'g', 10],
  ['bo[iî]tes?|conserves?|pots?|sachets?|briques?|briquettes?|paquets?|bocal|bocaux|tubes?|barquettes?', 'pack', 1],
  ['pi[eè]ces?|unit[ée]s?', 'pc', 1],
] as Array<[string, Qty['unit'], number]>).map(([re, unit, factor]) => [new RegExp(`^(?:${re})${END}\\.?`, 'i'), unit, factor]);

function toNumber(s: string): number {
  const t = s.trim().toLowerCase();
  const word = t.replace(/^une? (?=demi)/, '');
  if (word in WORDS) return WORDS[word];
  const frac = /^(?:(\d+) )?(\d+)\/(\d+)$/.exec(t);
  if (frac) return Number(frac[1] ?? 0) + Number(frac[2]) / (Number(frac[3]) || 1);
  const glyph = /[½¼¾⅓⅔]/.exec(t)?.[0];
  const digits = t.replace(/[½¼¾⅓⅔ ]/g, '').replace(',', '.');
  return (digits ? parseFloat(digits) : 0) + (glyph ? FRACTIONS[glyph] : 0);
}

const LEADING = new RegExp(`^(?:environ |~ ?|≈ ?)?(${NUM})(?: ?(?:à|-|–|ou) ?${NUM})?[ -]*`, 'i');

/** Quantité en début de texte, et ce qui suit. */
function leading(t: string): { qty: Qty; rest: string } | null {
  if (/^une? (?:peu|filet|poignée|trait)(?= )/i.test(t)) return null;
  const m = LEADING.exec(t);
  if (!m) return null;
  const rest = t.slice(m[0].length);
  const n = toNumber(m[1]);
  for (const [re, unit, factor] of UNITS) {
    const u = re.exec(rest);
    if (u) return { qty: { n: n * factor, unit }, rest: rest.slice(u[0].length).trim() };
  }
  return { qty: { n, unit: 'pc' }, rest };
}

/** Quantité en fin de texte : « Pâtes : 100 g ». */
function trailing(t: string): { qty: Qty; rest: string } | null {
  const m = new RegExp(`^(.*?[a-zà-ÿœ)])(?: ?[:–—-] ?| )(${NUM}.*)$`, 'i').exec(t.replace(/([:–—-]) ?(?:environ|~|≈) ?/i, '$1 '));
  const found = m && leading(m[2]);
  return found && !found.rest ? { qty: found.qty, rest: m[1] } : null;
}

const cleanName = (s: string) => s
  .split(/[,;] /)[0]
  .replace(/^(?:de la |de l['’]|de |du |des |d['’]|la |le |les |l['’])/i, '')
  .replace(/^(?:un peu|un filet|une poignée|un trait|quelques) (?:de |d['’])?/i, '')
  .replace(/[\s:.,;–—-]+$/, '').trim();

export function readLine(text: string): ReadLine {
  const inside = [...text.matchAll(/\(([^)]*)\)/g)].map((m) => leading(m[1].trim())).find((q) => q && (!q.rest || q.qty.unit !== 'pc'));
  const t = text.replace(/\([^)]*\)/g, ' ').replace(/ +/g, ' ').trim();
  const found = leading(t) ?? trailing(t);
  return {
    text, name: cleanName(found?.rest ?? t),
    qty: found?.qty ?? inside?.qty ?? null,
    alt: found ? inside?.qty ?? null : null,
  };
}

/** Quantité dans l'unité de l'ingrédient, ou null si elle ne se convertit pas (« 2 carottes » pour un ingrédient en grammes). */
export function convert(line: Pick<ReadLine, 'qty' | 'alt'>, ing: Pick<Ingredient, 'unit' | 'pack'>): number | null {
  for (const q of [line.qty, line.alt]) {
    const n = q && convertOne(q, ing);
    if (n) return Math.round(n * 100) / 100;
  }
  return null;
}

function convertOne({ n, unit }: Qty, ing: Pick<Ingredient, 'unit' | 'pack'>): number | null {
  if (ing.unit === 'pc') return unit === 'pc' ? n : unit === 'pack' ? n * (ing.pack ?? 1) : null;
  if (unit === 'g' || unit === 'ml') return n; // 100 ml ≈ 100 g, assez juste pour cuisiner
  if (unit === 'cas') return n * (ing.unit === 'ml' ? 15 : 10);
  if (unit === 'cac') return n * (ing.unit === 'ml' ? 5 : 3);
  if (unit === 'pinch') return n;
  return unit === 'pack' && ing.pack ? n * ing.pack : null;
}

// ---------- Retrouver l'ingrédient ----------

const stem = (w: string) => (w.length > 3 ? w.replace(/[sx]$/, '').replace(/e+$/, '') : w);
const words = (s: string) => norm(s).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean);
const STOP = new Set(['de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'en', 'a', 'au', 'aux', 'et', 'ou', 'un', 'une', 'pour', 'avec', 'sans']);
const tokens = (s: string) => new Set(words(s).filter((w) => !STOP.has(w)).map(stem));

/** Mots qui précisent sans changer l'ingrédient. */
const DETAILS = tokens(`frais fraîche émincé haché coupé dés cubes rondelles lamelles morceaux râpé entier gros grosse petit moyen moyenne grand
  mûr cuit cru sec sèche jaune rouge blanc blanche vert verte noir noire doux douce nature bio surgelé égoutté rincé épluché paris basmati complet
  moulu poudre fin finement botte environ bien extra vierge facultatif option acheter liquide épaisse semi demi écrémé cuisson garniture goût selon`);
const NOT_TRACKED = tokens('sel poivre eau');
const EXTRA_WORDS = tokens('bouillante chaude froide tiède moulin fleur gros fin cuisson salée goût selon noir blanc moulu table minérale');

const isExtra = (name: string) => {
  const t = [...tokens(name)];
  return t.some((w) => NOT_TRACKED.has(w)) && t.every((w) => NOT_TRACKED.has(w) || EXTRA_WORDS.has(w));
};

/** Une seule lettre d'écart sur un mot long : « paprika » et « papeika ». */
function sameWord(a: string, b: string) {
  if (a === b) return true;
  if (a.length !== b.length || a.length < 6) return false;
  return [...a].filter((c, i) => c !== b[i]).length === 1;
}
const has = (set: Set<string>, w: string) => [...set].some((x) => sameWord(x, w));
const minus = (a: Set<string>, b: Set<string>) => [...a].filter((w) => !has(b, w));

export interface Match {
  /** Ingrédient reconnu, ou null s'il faut demander. */
  ing: Ingredient | null;
  /** Ingrédients ressemblants, les plus proches d'abord. */
  close: Ingredient[];
}

export function matchIngredient(line: ReadLine, ingredients: Ingredient[]): Match {
  const wanted = tokens(line.name);
  if (!wanted.size) return { ing: null, close: [] };
  const scored = ingredients.map((ing) => {
    const own = tokens(ing.name.replace(/\([^)]*\)/g, ' '));
    const more = minus(wanted, own); // mots en plus dans la recette
    const less = minus(own, wanted); // mots en plus dans l'ingrédient
    const common = wanted.size - more.length;
    const [extraMore, extraLess] = [more, less].map((l) => l.filter((w) => !DETAILS.has(w)));
    const level = !common ? 0
      : !more.length && !less.length ? 3
      : !extraMore.length && !extraLess.length && !(more.length && less.length) ? 2
      : !more.length && extraLess.length === 1 ? 1
      : 0;
    return { ing, level, score: common / (wanted.size + less.length) };
  }).filter((x) => x.score > 0).sort((a, b) => b.level - a.level || b.score - a.score);

  const close = scored.slice(0, 5).map((x) => x.ing);
  for (const level of [3, 2, 1]) {
    let found = scored.filter((x) => x.level === level).map((x) => x.ing);
    // Plusieurs possibles (sauce tomate en pot ou en tube) : celui dont l'unité convient, puis celui que tu as.
    for (const keep of [(i: Ingredient) => convert(line, i) !== null, (i: Ingredient) => i.stock > 0]) {
      if (found.length > 1 && found.some(keep)) found = found.filter(keep);
    }
    if (found.length === 1) return { ing: found[0], close };
    if (found.length) return { ing: null, close };
  }
  return { ing: null, close };
}

// ---------- Découpage du texte ----------

const EMOJI = /^(?:\p{Extended_Pictographic}|\uFE0F|\u200D|\p{Emoji_Modifier})+/u;

interface Row {
  t: string;
  /** Ligne mise en avant (# titre ou **gras**). */
  strong: boolean;
}

function clean(raw: string): Row {
  let t = raw.replace(/[\u00A0\u202F\t]/g, ' ').replace(/\u200B/g, '').trim();
  if (/^\|.*\|$/.test(t)) {
    const cells = t.slice(1, -1).split('|').map((c) => c.trim());
    t = cells.every((c) => /^:?-*:?$/.test(c)) ? '' : cells.filter(Boolean).slice(0, 2).join(' : ');
  }
  if (/^[-*_=–— ]{3,}$/.test(t)) t = ''; // séparateur
  const strong = /^#{1,6} /.test(t) || /^\*\*[^*]+\*\*:?$/.test(t);
  t = t.replace(/^#{1,6} +/, '').replace(/\*\*|__|`/g, '').replace(/^(?:[-*•·◦▪–] ?(?!\d*$)|\[[ x]?\] ?|[☐□✓✔] ?)+/i, '').replace(/ +/g, ' ').trim();
  return { t, strong };
}

const headingOf = (t: string) => norm(t.replace(EMOJI, '').replace(/\([^)]*\)/g, ' ')).replace(/[\s:.]+$/, '').replace(/\s+/g, ' ');
const isDropped = (t: string) => /^(?:materiel|ustensiles?|(?:informations?|valeurs?) nutritionnelles?|nutrition|ingredients? (?:manquants?|a acheter)|a acheter)$/.test(headingOf(t));
const isSteps = (t: string) => /^(?:les )?(?:etapes?(?: de (?:la )?preparation)?|preparation|instructions?|deroule|methode|realisation|recette)$/.test(headingOf(t));
/** « Ingrédients », éventuellement suivi du nombre de personnes ou de la liste sur la même ligne. */
function ingredientsHeading(t: string): { inline: string } | null {
  if (isDropped(t)) return null;
  if (/^(?:les |liste des )?ingredients?(?: necessaires?| principaux)?(?: pour .{1,30})?$/.test(headingOf(t))) return { inline: '' };
  const m = /^ingr[ée]dients?([^:]{0,30}):\s*(.+)$/i.exec(t.replace(EMOJI, '').trim());
  return m && !/manqu|acheter/i.test(m[1]) ? { inline: /^quantit/i.test(m[2]) ? '' : m[2] } : null;
}

const COUNT = '(\\d+|une?|deux|trois|quatre|cinq|six)';
function readServings(t: string): number | null {
  const n = norm(t);
  const m = new RegExp(`${COUNT} ?(?:personnes?|pers\\b|parts?\\b|portions?)`).exec(n) ?? /(?:personnes?|parts?|portions?) ?: ?(\d+)/.exec(n);
  const v = m ? WORDS[m[1]] ?? Number(m[1]) : 0;
  return v >= 1 && v <= 20 ? v : null;
}
const isTime = (t: string) => t.length < 90 && /\d ?(?:min|h\b|heures?)/i.test(t) && !/[a-z]{3,}[^:]*\.$/i.test(t);
const isMeta = (t: string) => t.length < 90 && (isTime(t) || readServings(t) !== null || /^(?:difficult|niveau|co[uû]t|budget|temps|calories|\d+ ?kcal)/i.test(t));

const TITLE_LABEL = /^(?:titre|nom(?: du plat)?|(?:recette|option|id[ée]e)(?: ?n?°? ?\d+)?) ?[:–—.-] ?/i;
const cleanTitle = (t: string) => t.replace(EMOJI, '').trim().replace(TITLE_LABEL, '').replace(/^\d+[.)] ?/, '').replace(EMOJI, '').replace(/[\s:]+$/, '').trim();

/** Ligne du titre, en remontant depuis « Ingrédients » jusqu'à la recette précédente. */
function titleIndex(rows: Row[], from: number, min: number): number {
  let guess = -1;
  let last = -1;
  for (let i = from - 1; i >= min; i--) {
    const { t, strong } = rows[i];
    if (isSteps(t) || isDropped(t)) break;
    if (!t || (isMeta(t) && !TITLE_LABEL.test(t))) continue;
    if (strong || TITLE_LABEL.test(t)) return i;
    last = i;
    if (guess < 0 && t.length <= 70 && !/[.!?:]$/.test(t)) guess = i;
  }
  return guess >= 0 ? guess : last;
}

/** Une ligne « sel, poivre » ou « sel et poivre » compte pour deux. */
function readIngredients(t: string): ReadLine[] {
  const line = readLine(t);
  if (line.qty || !/, | et /.test(t)) return [line];
  const parts = t.replace(/\([^)]*\)/g, ' ').split(/, | et /).map((p) => p.trim()).filter(Boolean);
  return parts.every((p) => words(p).length <= 4) ? parts.map(readLine) : [line];
}

function readBlock(rows: Row[], title: number, heading: number, inline: string): ReadRecipe {
  const raw = title >= 0 ? rows[title].t : '';
  const all: ReadLine[] = [];
  const steps: string[] = [];
  const times: string[] = [];
  let servings = heading >= 0 ? readServings(rows[heading].t) : null;
  let state: 'intro' | 'ingredients' | 'steps' | 'drop' = heading >= 0 ? 'intro' : 'ingredients';
  if (inline) all.push(...inline.split(/, (?!\d+ ?$)/).flatMap(readIngredients));

  for (let i = 0; i < rows.length; i++) {
    const { t } = rows[i];
    if (!t || i === title) continue;
    if (i === heading) { state = inline ? 'steps' : 'ingredients'; continue; }
    if (isSteps(t)) { state = 'steps'; continue; }
    if (isDropped(t)) { state = 'drop'; continue; }
    if (state === 'drop' || (state === 'ingredients' && heading >= 0 && ingredientsHeading(t))) continue;

    if (state === 'ingredients') {
      const numbered = /^\d+[.)] /.test(t);
      const body = numbered ? t.replace(/^\d+[.)] /, '') : t;
      const found = readLine(body);
      if (!found.qty && isTime(t)) { times.push(t); servings ??= readServings(t); continue; }
      // Pas de titre « Préparation » : une phrase numérotée marque le début des étapes.
      const sentence = !found.qty && words(body).length > (numbered ? 3 : 9);
      if (sentence || (heading < 0 && (numbered || !found.qty) && !isMeta(t))) {
        if (heading >= 0) state = 'steps';
        steps.push(t);
      } else if (heading < 0 && isMeta(t)) servings ??= readServings(t);
      else if (!/:$/.test(t)) all.push(...readIngredients(body.replace(EMOJI, '').trim())); // « Pour la sauce : » n'est pas un ingrédient
      continue;
    }
    if (state === 'intro') {
      servings ??= readServings(t);
      if (isTime(t)) times.push(t);
      continue;
    }
    if (/^(?:veux-tu|souhaites-tu|souhaitez-vous|voulez-vous|dis-moi|bon app[ée]tit)/i.test(t)) continue;
    if (!steps.length && isTime(t)) { times.push(t); continue; }
    // « 1. » seul sur sa ligne, suivi du texte de l'étape.
    const prev = steps.at(-1);
    if (prev && /^\d+[.)]?$/.test(prev)) steps[steps.length - 1] = `${prev.replace(/[.)]?$/, '.')} ${t}`;
    else steps.push(t);
  }

  const extras = all.filter((l) => isExtra(l.name)).map((l) => l.text);
  return {
    name: cleanTitle(raw).slice(0, 60), icon: EMOJI.exec(raw.replace(TITLE_LABEL, ''))?.[0] ?? '', servings,
    lines: all.filter((l) => l.name && !isExtra(l.name)), extras,
    notes: [
      times.join(' · '),
      extras.length ? `Prévoir aussi : ${extras.join(', ')}.` : '',
      steps.filter((s) => !/^\d+[.)]?$/.test(s)).join('\n'),
    ].filter(Boolean).join('\n\n'),
  };
}

/** Toutes les recettes trouvées dans le texte (une IA en propose souvent plusieurs d'un coup). */
export function parseRecipes(text: string): ReadRecipe[] {
  const rows = text.split(/\r?\n/).map(clean);
  const heads: Array<{ i: number; inline: string }> = [];
  rows.forEach(({ t }, i) => {
    const h = t ? ingredientsHeading(t) : null;
    // Un en-tête de tableau juste sous « Ingrédients » n'ouvre pas une deuxième recette.
    const prev = heads.at(-1);
    if (h && !(prev && !prev.inline && rows.slice(prev.i + 1, i).every((r) => !r.t))) heads.push({ i, inline: h.inline });
  });

  if (!heads.length) {
    const title = rows.findIndex((r) => r.t);
    if (title < 0) return [];
    const one = readBlock(rows, title, -1, '');
    return one.lines.length ? [one] : [];
  }
  const titles = heads.map((h, k) => titleIndex(rows, h.i, k ? heads[k - 1].i + 1 : 0));
  return heads.map((h, k) => {
    const start = titles[k] >= 0 ? titles[k] : h.i;
    const next = k + 1 < heads.length ? (titles[k + 1] >= 0 ? titles[k + 1] : heads[k + 1].i) : rows.length;
    return readBlock(rows.slice(start, next), titles[k] >= 0 ? 0 : -1, h.i - start, h.inline);
  }).filter((r) => r.lines.length);
}
