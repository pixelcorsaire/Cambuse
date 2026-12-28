import type { Ingredient, Line, Meal, Recipe, ShoppingItem, Slot } from './db';
import { AISLES, RECIPE_CATEGORIES } from './defaults.ts';
import { addDays, fmtQty } from './utils.ts';

/** Calculs purs (sans base de données ni écran), testés dans tests/logic.test.ts. */

const round = (n: number) => Math.round(n * 100) / 100;
const add = (m: Map<string, number>, id: string, q: number) => m.set(id, round((m.get(id) ?? 0) + q));

/** Ingrédients nécessaires pour un plat, mis à l'échelle du nombre de personnes. */
export function recipeNeeds(recipe: Pick<Recipe, 'lines' | 'servings'>, servings: number): Line[] {
  const total = new Map<string, number>();
  for (const l of recipe.lines) add(total, l.ingredientId, (l.qty * servings) / (recipe.servings || 1));
  return [...total].map(([ingredientId, qty]) => ({ ingredientId, qty }));
}

const slotRank = { lunch: 0, dinner: 1 };
export const byTime = (a: Meal, b: Meal) =>
  a.date.localeCompare(b.date) || slotRank[a.slot] - slotRank[b.slot] || a.id.localeCompare(b.id);

// ---------- Restes ----------

export interface When { date: string; slot: Slot }

const compareWhen = (a: When, b: When) => a.date.localeCompare(b.date) || slotRank[a.slot] - slotRank[b.slot];

/** Un repas de restes reprend un plat, mais avec 0 portion à préparer. */
export const isLeftover = (m: Meal) => m.recipeId !== null && m.servings === 0;

/** Le repas dont proviennent ces restes : la dernière fois que ce plat est préparé avant. */
export const leftoverSource = (meal: Meal, meals: Meal[]): Meal | undefined =>
  meals.filter((m) => m.recipeId === meal.recipeId && m.servings > 0 && compareWhen(m, meal) < 0).sort(byTime).at(-1);

/** Les repas de restes qui proviennent de ce repas. */
export const leftoversOf = (source: Meal, meals: Meal[]) =>
  meals.filter((m) => isLeftover(m) && m.recipeId === source.recipeId && leftoverSource(m, meals)?.id === source.id);

/** Portions encore disponibles après ce repas et ses restes déjà prévus (négatif s'il en manque). */
export const portionsLeft = (source: Meal, meals: Meal[], people: number) =>
  source.servings - people * (1 + leftoversOf(source, meals).length);

/** Durée raisonnable de conservation d'un plat cuisiné au frigo. */
const LEFTOVER_DAYS = 3;

/** Les prochains repas encore libres après celui-ci, dans la limite de conservation. */
export function freeSlotsAfter(from: When, meals: Meal[]): When[] {
  const taken = new Set(meals.map((m) => m.date + m.slot));
  const out: When[] = [];
  for (let d = 0; d <= LEFTOVER_DAYS; d++) {
    for (const slot of ['lunch', 'dinner'] as const) {
      const w = { date: addDays(from.date, d), slot };
      if (compareWhen(w, from) > 0 && !taken.has(w.date + slot)) out.push(w);
    }
  }
  return out;
}

/** Plats préparés peu avant ce repas dont il reste au moins de quoi manger une fois. */
export const availableLeftovers = (at: When, meals: Meal[], people: number) =>
  meals.filter((m) => m.recipeId && m.servings > 0 && compareWhen(m, at) < 0 && m.date >= addDays(at.date, -LEFTOVER_DAYS)
    && portionsLeft(m, meals, people) >= people).sort(byTime);

// ---------- Besoins ----------

export interface Plan {
  /** Ce qui manque au total, par ingrédient (hors stock minimum). */
  missing: Map<string, number>;
  /** Ce qui manque pour chaque repas, dans l'ordre où ils seront cuisinés. */
  perMeal: Map<string, Line[]>;
  /** Ce qui restera à la maison une fois ces repas cuisinés. */
  remaining: Map<string, number>;
}

/**
 * Déroule les repas prévus dans l'ordre en piochant dans le stock.
 * Les repas passés ou déjà cuisinés ne comptent plus.
 */
export function planNeeds(
  meals: Meal[], recipes: Map<string, Recipe>, ingredients: Iterable<Ingredient>, from: string, until: string,
): Plan {
  const remaining = new Map<string, number>();
  for (const i of ingredients) remaining.set(i.id, i.stock);
  const missing = new Map<string, number>();
  const perMeal = new Map<string, Line[]>();

  for (const meal of meals.filter((m) => !m.cooked && m.date >= from && m.date <= until).sort(byTime)) {
    const recipe = meal.recipeId ? recipes.get(meal.recipeId) : undefined;
    if (!recipe) continue;
    const short: Line[] = [];
    for (const { ingredientId, qty } of recipeNeeds(recipe, meal.servings)) {
      const have = remaining.get(ingredientId) ?? 0;
      const lack = round(qty - have);
      remaining.set(ingredientId, Math.max(0, round(have - qty)));
      if (lack > 0) {
        add(missing, ingredientId, lack);
        short.push({ ingredientId, qty: lack });
      }
    }
    perMeal.set(meal.id, short);
  }
  return { missing, perMeal, remaining };
}

/** Ingrédients qui manqueraient pour cuisiner ce plat avec le stock donné. */
export const lacking = (recipe: Recipe, servings: number, stock: Map<string, number>) =>
  recipeNeeds(recipe, servings).filter((l) => l.qty > (stock.get(l.ingredientId) ?? 0));

/** Pour trier : les favoris d'abord. */
export const byFavorite = (a: Recipe, b: Recipe) => Number(!!b.favorite) - Number(!!a.favorite);

/** Catégories utilisées par ces plats : celles proposées d'abord, puis les tiennes par ordre alphabétique. */
export function usedCategories(recipes: Recipe[]) {
  const used = new Set(recipes.flatMap((r) => r.category || []));
  const own = [...used].filter((c) => !RECIPE_CATEGORIES.includes(c)).sort((a, b) => a.localeCompare(b, 'fr'));
  return [...RECIPE_CATEGORIES.filter((c) => used.has(c)), ...own];
}

/** Nombre de portions faisables avec ce stock (0 si le plat n'a pas d'ingrédients : on ne peut pas savoir). */
export function maxPortions(recipe: Recipe, stock: Map<string, number>) {
  const perPortion = recipeNeeds(recipe, recipe.servings).filter((l) => l.qty > 0);
  if (!perPortion.length) return 0;
  return Math.min(...perPortion.map((l) => Math.floor(((stock.get(l.ingredientId) ?? 0) * recipe.servings) / l.qty + 1e-9)));
}

/** Stock en texte, avec une demande de recettes, à coller dans une IA. */
export function stockText(ingredients: Ingredient[], people: number) {
  // « Maison et hygiène » ne se mange pas.
  const aisles = AISLES.filter((a) => a.id !== 'maison').flatMap((a) => {
    const rows = ingredients.filter((i) => i.aisle === a.id && i.stock > 0);
    return rows.length ? [`${a.name} :\n${rows.map((i) => `- ${i.name} : ${fmtQty(i.stock, i.unit)}`).join('\n')}`] : [];
  });
  if (!aisles.length) return '';
  return [
    'Voici les ingrédients que j\'ai chez moi :',
    ...aisles,
    `Propose-moi 5 recettes simples pour ${people} personne${people > 1 ? 's' : ''}, en utilisant surtout ces ingrédients. `
      + 'Pour chaque recette, donne les quantités en grammes, millilitres ou pièces, les étapes de préparation, '
      + 'et signale clairement les ingrédients qu\'il me manque.',
  ].join('\n\n');
}

/** Arrondit à ce qu'on peut vraiment acheter : paquets entiers, pièces entières. */
export function toBuy(qty: number, ing: Pick<Ingredient, 'unit' | 'pack'>) {
  if (qty <= 0) return 0;
  if (ing.pack) return round(Math.ceil(qty / ing.pack - 1e-9) * ing.pack);
  return Math.ceil(qty);
}

export interface ShoppingLine {
  id: string;
  ingredient: Ingredient | null;
  name: string;
  aisle: string;
  /** Quantité à acheter, ou quantité prise si l'article est coché. */
  qty: number;
  checked: boolean;
  /** Quantité ajoutée à la main. */
  extra: number;
  /** Besoin exact des repas et du stock minimum, avant arrondi au paquet. */
  need: number;
}

export const shoppingId = (ingredientId: string) => `ing:${ingredientId}`;

/** Liste de courses : besoins des repas + stocks minimum + ajouts à la main − stock. */
export function shoppingList(plan: Plan, ingredients: Map<string, Ingredient>, items: ShoppingItem[]): ShoppingLine[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const lines: ShoppingLine[] = [];
  for (const ing of ingredients.values()) {
    const item = byId.get(shoppingId(ing.id));
    const missing = plan.missing.get(ing.id) ?? 0;
    const refill = ing.deleted ? 0 : Math.max(0, ing.minStock - (plan.remaining.get(ing.id) ?? 0));
    const need = round(missing + refill);
    const extra = item?.extra ?? 0;
    const checked = item?.checked ?? false;
    const qty = checked ? item!.taken : toBuy(need + extra, ing);
    if (qty > 0 || checked) {
      lines.push({ id: shoppingId(ing.id), ingredient: ing, name: ing.name, aisle: ing.aisle, qty, checked, extra, need });
    }
  }
  for (const i of items) {
    if (!i.ingredientId) lines.push({ id: i.id, ingredient: null, name: i.name, aisle: 'autre', qty: 0, checked: i.checked, extra: 0, need: 0 });
  }
  return lines.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
