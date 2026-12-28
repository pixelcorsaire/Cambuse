import type { Recipe } from '../db';
import { usedCategories } from '../logic';

/** '' = toutes les catégories, NONE = les plats sans catégorie. */
export const NONE = '-';
export const inCategory = (r: Recipe, filter: string) => !filter || (filter === NONE ? !r.category : r.category === filter);

/** Invisible tant qu'aucun plat n'a de catégorie. */
export function CategoryFilter({ recipes, value, onChange }: { recipes: Recipe[]; value: string; onChange: (v: string) => void }) {
  const used = usedCategories(recipes);
  if (!used.length && !value) return null;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Filtrer par catégorie">
      <option value="">Toutes les catégories</option>
      {used.map((c) => <option key={c} value={c}>{c}</option>)}
      {value && value !== NONE && !used.includes(value) && <option value={value}>{value}</option>}
      <option value={NONE}>Sans catégorie</option>
    </select>
  );
}
