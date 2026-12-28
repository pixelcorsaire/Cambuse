import Dexie, { type Table } from 'dexie';
import { DEFAULT_INGREDIENTS, DEFAULT_RECIPES } from './defaults';

/** Unité de base d'un ingrédient : tout est stocké en grammes, millilitres ou pièces. */
export type Unit = 'g' | 'ml' | 'pc';
export type Slot = 'lunch' | 'dinner';

/** Champs communs à toutes les données synchronisées. */
interface SyncFields {
  id: string;
  /** Date de dernière modification (ms) : la plus récente gagne lors de la synchro. */
  updatedAt: number;
  /** Suppression « douce » pour que la suppression se propage aux autres appareils. */
  deleted: boolean;
  /** 1 = modifié localement, pas encore envoyé au serveur. */
  dirty: 0 | 1;
}

export interface Ingredient extends SyncFields {
  name: string;
  aisle: string;
  unit: Unit;
  /** Quantité possédée à la maison, en unité de base. */
  stock: number;
  /** Taille d'un paquet (ex. 500 g) : la liste de courses arrondit au paquet supérieur. */
  pack: number | null;
  /** Quantité à toujours avoir chez soi (0 = aucune). */
  minStock: number;
  /** À finir avant cette date (AAAA-MM-JJ) : paquet ouvert ou date limite. Absent ou null = pas de date. */
  useBy?: string | null;
}

export interface Line {
  ingredientId: string;
  qty: number;
}

export interface Recipe extends SyncFields {
  name: string;
  icon: string;
  /** Nombre de personnes pour lequel les quantités sont données. */
  servings: number;
  lines: Line[];
  notes: string;
  /** Nom de la catégorie ; absent ou null = sans catégorie. */
  category?: string | null;
  /** Absent ou null = pas favori. */
  favorite?: boolean | null;
}

export interface Meal extends SyncFields {
  /** Format AAAA-MM-JJ */
  date: string;
  slot: Slot;
  recipeId: string | null;
  /** Texte libre quand il n'y a pas de plat (restaurant, restes…). */
  label: string;
  /** Portions à préparer. 0 = on mange les restes d'un repas précédent : rien à cuisiner ni à acheter. */
  servings: number;
  cooked: boolean;
  /** Ce qui a réellement été retiré du stock, pour pouvoir annuler. */
  used: Line[];
}

export interface ShoppingItem extends SyncFields {
  /** null = article libre (piles, sacs poubelle…). */
  ingredientId: string | null;
  name: string;
  /** Quantité ajoutée à la main, en plus des besoins des repas. */
  extra: number;
  /** Quantité mise dans le chariot (quand l'article est coché). */
  taken: number;
  checked: boolean;
}

export const TABLES = ['ingredients', 'recipes', 'meals', 'shopping'] as const;
export type TableName = (typeof TABLES)[number];

class AppDB extends Dexie {
  ingredients!: Table<Ingredient, string>;
  recipes!: Table<Recipe, string>;
  meals!: Table<Meal, string>;
  shopping!: Table<ShoppingItem, string>;

  constructor() {
    super('cambuse');
    this.version(1).stores({
      ingredients: 'id, dirty',
      recipes: 'id, dirty',
      meals: 'id, date, dirty',
      shopping: 'id, dirty',
    });
  }
}

export const db = new AppDB();

/**
 * Crée les ingrédients et plats de départ absents. Les ids sont fixes (pas de doublon entre appareils)
 * et un élément supprimé reste marqué supprimé : il n'est pas recréé.
 */
export async function seedDefaults() {
  // updatedAt = 0 : la version du serveur, si elle existe, l'emporte toujours.
  const base = { updatedAt: 0, deleted: false, dirty: 1 as const };
  await db.transaction('rw', db.ingredients, db.recipes, async () => {
    const ings = new Set(await db.ingredients.toCollection().primaryKeys());
    await db.ingredients.bulkPut(
      DEFAULT_INGREDIENTS.filter(([id]) => !ings.has(id)).map(([id, name, aisle, unit, pack]) => ({
        id, name, aisle, unit, pack, stock: 0, minStock: 0, ...base,
      })),
    );
    const recs = new Set(await db.recipes.toCollection().primaryKeys());
    await db.recipes.bulkPut(
      DEFAULT_RECIPES.filter((r) => !recs.has(r.id)).map((r) => ({
        id: r.id, name: r.name, icon: r.icon, servings: 4, notes: r.notes,
        lines: Object.entries(r.lines).map(([ingredientId, qty]) => ({ ingredientId, qty })), ...base,
      })),
    );
  });
}
