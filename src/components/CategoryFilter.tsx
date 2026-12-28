import type { Recipe } from '../db';
import { usedCategories } from '../logic';

/** '' = tous les plats, NONE = ceux sans catégorie, FAVORITES = les favoris. */
const NONE = '-';
const FAVORITES = '★';
export const inCategory = (r: Recipe, filter: string) => !filter || (filter === FAVORITES ? !!r.favorite : filter === NONE ? !r.category : r.category === filter);

/** Invisible tant qu'aucun plat n'a de catégorie ni n'est favori. */
export function CategoryFilter({ recipes, value, onChange }: { recipes: Recipe[]; value: string; onChange: (v: string) => void }) {
  const used = usedCategories(recipes);
  const favorites = recipes.some((r) => r.favorite);
  if (!used.length && !favorites && !value) return null;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Filtrer par catégorie">
      <option value="">Toutes les catégories</option>
      {(favorites || value === FAVORITES) && <option value={FAVORITES}>★ Favoris</option>}
      {used.map((c) => <option key={c} value={c}>{c}</option>)}
      {value && value !== NONE && value !== FAVORITES && !used.includes(value) && <option value={value}>{value}</option>}
      <option value={NONE}>Sans catégorie</option>
    </select>
  );
}
