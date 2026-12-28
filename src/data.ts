import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Ingredient, type Line, type Meal, type Recipe, type ShoppingItem, type TableName } from './db';
import { shoppingId, type ShoppingLine, type When } from './logic';
import { scheduleSync } from './sync';
import { addDays, uid } from './utils';

// ---------- Lecture (réactive : l'écran se met à jour tout seul) ----------

export interface Data {
  /** Listes affichées, triées par nom, sans les éléments supprimés. */
  ingredients: Ingredient[];
  recipes: Recipe[];
  meals: Meal[];
  shopping: ShoppingItem[];
  /** Avec les éléments supprimés : un repas déjà prévu garde son plat. */
  ingredientMap: Map<string, Ingredient>;
  recipeMap: Map<string, Recipe>;
}

export function useData(): Data | undefined {
  return useLiveQuery(async () => {
    const [ings, recs, meals, shopping] = await Promise.all([
      db.ingredients.toArray(), db.recipes.toArray(), db.meals.toArray(), db.shopping.toArray(),
    ]);
    const alive = <T extends { deleted: boolean }>(l: T[]) => l.filter((x) => !x.deleted);
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'fr');
    return {
      ingredients: alive(ings).sort(byName),
      recipes: alive(recs).sort(byName),
      meals: alive(meals),
      shopping: alive(shopping),
      ingredientMap: new Map(ings.map((i) => [i.id, i])),
      recipeMap: new Map(recs.map((r) => [r.id, r])),
    };
  }, []);
}

// ---------- Écriture (toujours en local d'abord, puis synchro) ----------

type Editable<T> = Omit<T, 'updatedAt' | 'deleted' | 'dirty'>;

const touch = () => ({ updatedAt: Date.now(), dirty: 1 as const });
const stamp = () => ({ ...touch(), deleted: false });

export async function saveIngredient(i: Editable<Ingredient>) {
  await db.ingredients.put({ ...i, ...stamp() });
  scheduleSync();
}

export async function saveRecipe(r: Editable<Recipe>) {
  await db.recipes.put({ ...r, ...stamp() });
  scheduleSync();
}

export async function setFavorite(id: string, favorite: boolean) {
  await db.recipes.update(id, { favorite, ...touch() });
  scheduleSync();
}

export async function saveMeal(m: Editable<Meal>) {
  await db.meals.put({ ...m, ...stamp() });
  scheduleSync();
}

export async function softDelete(table: TableName, id: string) {
  await db.table(table).update(id, { deleted: true, ...touch() });
  scheduleSync();
}

/** Prévoit les restes d'un plat à ces repas. */
export async function addLeftovers(recipeId: string, slots: When[]) {
  for (const w of slots) await saveMeal({ id: uid(), ...w, recipeId, label: '', servings: 0, cooked: false, used: [] });
}

// ---------- Stock ----------

const round = (n: number) => Math.round(n * 100) / 100;

export async function setStock(id: string, stock: number) {
  await db.ingredients.update(id, { stock: Math.max(0, round(stock)), ...freshDate(await db.ingredients.get(id), stock), ...touch() });
  scheduleSync();
}

/** Un ingrédient qui était fini et qu'on rachète : l'ancienne date limite ne vaut plus. */
const freshDate = (ing: Ingredient | undefined, stock: number) => (ing?.useBy && ing.stock <= 0 && stock > 0 ? { useBy: null } : {});

/** Ajoute au stock (ou retire si négatif). Renvoie la variation réelle : le stock ne descend pas sous 0. */
async function moveStock(id: string, delta: number, undo = false) {
  const ing = await db.ingredients.get(id);
  if (!ing) return 0;
  const stock = Math.max(0, round(ing.stock + delta));
  await db.ingredients.update(id, { stock, ...(undo ? {} : freshDate(ing, stock)), ...touch() });
  return round(stock - ing.stock);
}

export async function stepStock(id: string, delta: number) {
  await db.transaction('rw', db.ingredients, () => moveStock(id, delta));
  scheduleSync();
}

// ---------- Repas ----------

/** Marque le repas comme cuisiné et retire du stock ce qui a été utilisé. */
export async function cookMeal(id: string, lines: Line[]) {
  await db.transaction('rw', db.meals, db.ingredients, async () => {
    const meal = await db.meals.get(id);
    if (!meal || meal.cooked) return;
    const used: Line[] = [];
    for (const l of lines) {
      const moved = -(await moveStock(l.ingredientId, -l.qty));
      if (moved > 0) used.push({ ingredientId: l.ingredientId, qty: moved });
    }
    await db.meals.update(id, { cooked: true, used, ...touch() });
  });
  scheduleSync();
}

/** Annule « cuisiné » et remet dans le stock exactement ce qui en avait été retiré. */
export async function uncookMeal(id: string) {
  await db.transaction('rw', db.meals, db.ingredients, async () => {
    const meal = await db.meals.get(id);
    if (!meal?.cooked) return;
    for (const l of meal.used) await moveStock(l.ingredientId, l.qty, true);
    await db.meals.update(id, { cooked: false, used: [], ...touch() });
  });
  scheduleSync();
}

/** Recopie les repas de la semaine précédente dans la semaine qui commence ce lundi. */
export async function copyPreviousWeek(monday: string) {
  const prev = await db.meals.where('date').between(addDays(monday, -7), monday, true, false).toArray();
  await db.meals.bulkPut(
    prev.filter((m) => !m.deleted).map((m) => ({ ...m, id: uid(), date: addDays(m.date, 7), cooked: false, used: [], ...stamp() })),
  );
  scheduleSync();
}

// ---------- Courses ----------

/** Coche un article avec la quantité prise, ou le décoche. */
export async function checkLine(line: ShoppingLine, checked: boolean, taken = line.qty) {
  await db.shopping.put({
    id: line.id, ingredientId: line.ingredient?.id ?? null, name: line.name, extra: line.extra,
    taken: checked ? taken : 0, checked, ...stamp(),
  });
  scheduleSync();
}

export async function addFreeItem(name: string) {
  await db.shopping.put({ id: uid(), ingredientId: null, name, extra: 0, taken: 0, checked: false, ...stamp() });
  scheduleSync();
}

/** Fixe la quantité voulue en plus des besoins des repas. */
export async function setExtra(ing: Ingredient, extra: number) {
  const id = shoppingId(ing.id);
  await db.shopping.put({
    id, ingredientId: ing.id, name: ing.name, extra: Math.max(0, extra), taken: 0, checked: false, ...stamp(),
  });
  scheduleSync();
}

/** Range les articles cochés : ils rejoignent le stock et quittent la liste. */
export async function putAway() {
  await db.transaction('rw', db.shopping, db.ingredients, async () => {
    for (const i of await db.shopping.filter((x) => x.checked && !x.deleted).toArray()) {
      if (i.ingredientId) await moveStock(i.ingredientId, i.taken);
      await db.shopping.update(i.id, { deleted: true, checked: false, extra: 0, taken: 0, ...touch() });
    }
  });
  scheduleSync();
}

// ---------- Préférence locale ----------

export const getPeople = () => Number(localStorage.getItem('people')) || 1;
export const setPeople = (n: number) => localStorage.setItem('people', String(n));
