import { useState } from 'react';
import { cookMeal, type Data } from '../data';
import type { Line, Meal, Recipe } from '../db';
import { recipeNeeds } from '../logic';
import { parseQty, qtyToInput } from '../utils';
import { IngredientForm } from './IngredientForm';
import { LineEditor, type DraftLine } from './LineEditor';
import { Modal } from './ui';

/** Ce qui a vraiment été utilisé : prérempli avec la recette, à corriger avant de toucher au stock. */
export function CookModal({ meal, recipe, data, onClose }: { meal: Meal; recipe: Recipe; data: Data; onClose: () => void }) {
  const [lines, setLines] = useState<DraftLine[]>(() =>
    recipeNeeds(recipe, meal.servings).filter((l) => data.ingredientMap.has(l.ingredientId)).map((l) => ({ id: l.ingredientId, qty: qtyToInput(l.qty) })));
  const [creating, setCreating] = useState<string | null>(null);
  const [error, setError] = useState('');
  const change = (l: DraftLine[]) => { setError(''); setLines(l); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const used: Line[] = [];
    for (const l of lines) {
      const ing = data.ingredientMap.get(l.id)!;
      const qty = l.qty.trim() ? parseQty(l.qty, ing.unit) : 0;
      if (qty === null) return setError(`Quantité à corriger : ${ing.name}`);
      if (qty > 0) used.push({ ingredientId: l.id, qty });
    }
    await cookMeal(meal.id, used);
    onClose();
  }

  return (
    <Modal title={`${recipe.icon} ${recipe.name}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p className="hint">Corrige ce que tu as vraiment utilisé. Mets 0 si tu n’en as pas pris. La recette ne change pas.</p>
        <div className="field">
          <span>Retirer du stock</span>
          <LineEditor data={data} lines={lines} onChange={change} onUnknown={setCreating} showStock />
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
          <button className="btn primary">C'est cuisiné</button>
        </div>
      </form>
      {creating !== null && (
        <IngredientForm data={data} ingredient={null} defaultName={creating} onClose={() => setCreating(null)}
          onSaved={(id) => change([...lines.filter((l) => l.id !== id), { id, qty: '' }])} />
      )}
    </Modal>
  );
}
