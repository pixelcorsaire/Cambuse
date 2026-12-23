import { useState } from 'react';
import type { Recipe } from '../db';
import { getPeople, saveRecipe, softDelete, type Data } from '../data';
import { parseQty, qtyToInput, uid } from '../utils';
import { IngredientForm } from './IngredientForm';
import { IngredientSearch } from './IngredientSearch';
import { ConfirmButton, Modal, PeopleStepper } from './ui';

export function RecipeForm({ data, recipe, onClose }: { data: Data; recipe: Recipe | null; onClose: () => void }) {
  const [name, setName] = useState(recipe?.name ?? '');
  const [icon, setIcon] = useState(recipe?.icon ?? '🍽️');
  const [servings, setServings] = useState(recipe?.servings ?? getPeople());
  const [lines, setLines] = useState(recipe?.lines.map((l) => ({ id: l.ingredientId, qty: qtyToInput(l.qty) })) ?? []);
  const [notes, setNotes] = useState(recipe?.notes ?? '');
  const [creating, setCreating] = useState<string | null>(null);
  const [error, setError] = useState('');

  const addLine = (id: string) => {
    setError('');
    setLines((ls) => (ls.some((l) => l.id === id) ? ls : [...ls, { id, qty: '' }]));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Donne un nom au plat');
    const parsed = [];
    for (const l of lines) {
      const ing = data.ingredientMap.get(l.id);
      const qty = ing ? parseQty(l.qty, ing.unit) : null;
      if (!qty) return setError(`Quantité à compléter : ${ing?.name ?? 'ingrédient'}`);
      parsed.push({ ingredientId: l.id, qty });
    }
    await saveRecipe({ id: recipe?.id ?? uid(), name: name.trim(), icon: icon.trim() || '🍽️', servings, lines: parsed, notes: notes.trim() });
    onClose();
  }

  async function remove() {
    await softDelete('recipes', recipe!.id);
    onClose();
  }

  return (
    <Modal title={recipe ? 'Modifier le plat' : 'Nouveau plat'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="row2 icon-row">
          <label className="field"><span>Icône</span><input value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={8} /></label>
          <label className="field"><span>Nom du plat</span>
            <input value={name} onChange={(e) => { setName(e.target.value); setError(''); }} maxLength={60} autoFocus={!recipe} />
          </label>
        </div>

        <div className="field-row"><span className="field-label">Quantités pour</span><PeopleStepper value={servings} onChange={setServings} /></div>

        <div className="field">
          <span>Ingrédients</span>
          {lines.length > 0 && (
            <ul className="line-list">
              {lines.map((l) => {
                const ing = data.ingredientMap.get(l.id);
                if (!ing) return null;
                return (
                  <li key={l.id}>
                    <span className="line-name">{ing.name}</span>
                    <input className="line-qty" inputMode="decimal" value={l.qty} placeholder="0" autoFocus={!l.qty}
                      aria-label={`Quantité de ${ing.name}`}
                      onChange={(e) => { setError(''); setLines((ls) => ls.map((x) => (x.id === l.id ? { ...x, qty: e.target.value } : x))); }} />
                    <span className="line-unit muted">{ing.unit === 'pc' ? 'pce' : ing.unit}</span>
                    <button type="button" className="icon-btn small" aria-label={`Retirer ${ing.name}`}
                      onClick={() => setLines((ls) => ls.filter((x) => x.id !== l.id))}>✕</button>
                  </li>
                );
              })}
            </ul>
          )}
          <IngredientSearch
            ingredients={data.ingredients.filter((i) => !lines.some((l) => l.id === i.id))}
            placeholder="Ajouter un ingrédient…" onPick={(i) => addLine(i.id)}
            onUnknown={setCreating} unknownLabel={(n) => `Créer « ${n} »`} />
        </div>

        <label className="field"><span>Préparation, lien de recette… (facultatif)</span>
          <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>

        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          {recipe && <ConfirmButton label="Supprimer" message="Supprimer ce plat ? Les repas déjà prévus le gardent." confirmLabel="Oui, supprimer" onConfirm={remove} />}
          <button className="btn primary">Enregistrer</button>
        </div>
      </form>
      {/* Hors du <form> : les formulaires ne peuvent pas être imbriqués. */}
      {creating !== null && (
        <IngredientForm data={data} ingredient={null} defaultName={creating} onClose={() => setCreating(null)} onSaved={addLine} />
      )}
    </Modal>
  );
}
