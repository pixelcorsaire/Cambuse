import { useState } from 'react';
import type { Recipe } from '../db';
import { RECIPE_CATEGORIES } from '../defaults';
import { usedCategories } from '../logic';
import { getPeople, saveRecipe, softDelete, type Data } from '../data';
import { norm, parseQty, qtyToInput, uid } from '../utils';
import { IngredientForm } from './IngredientForm';
import { LineEditor } from './LineEditor';
import { ConfirmButton, Modal, PeopleStepper } from './ui';

/** Choix « Nouvelle catégorie » de la liste. */
const NEW = '+';

export function RecipeForm({ data, recipe, onClose }: { data: Data; recipe: Recipe | null; onClose: () => void }) {
  const [name, setName] = useState(recipe?.name ?? '');
  const [icon, setIcon] = useState(recipe?.icon ?? '🍽️');
  const [servings, setServings] = useState(recipe?.servings ?? getPeople());
  const [lines, setLines] = useState(recipe?.lines.map((l) => ({ id: l.ingredientId, qty: qtyToInput(l.qty) })) ?? []);
  const [category, setCategory] = useState(recipe?.category ?? '');
  /** Nom d'une nouvelle catégorie en cours de saisie. */
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [notes, setNotes] = useState(recipe?.notes ?? '');
  const [creating, setCreating] = useState<string | null>(null);
  const [error, setError] = useState('');

  const addLine = (id: string) => {
    setError('');
    setLines((ls) => (ls.some((l) => l.id === id) ? ls : [...ls, { id, qty: '' }]));
  };

  const categories = [...new Set([...RECIPE_CATEGORIES, ...usedCategories(data.recipes), ...(category ? [category] : [])])];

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
    const typed = newCategory?.trim() ?? category;
    // « pates » reprend la catégorie « Pâtes » au lieu d'en créer une deuxième.
    const finalCategory = categories.find((c) => norm(c) === norm(typed)) ?? typed;
    await saveRecipe({ id: recipe?.id ?? uid(), name: name.trim(), icon: icon.trim() || '🍽️', servings, lines: parsed, notes: notes.trim(), category: finalCategory || null, favorite: recipe?.favorite ?? false });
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

        <label className="field"><span>Catégorie (facultatif)</span>
          <select value={newCategory === null ? category : NEW} onChange={(e) => {
            if (e.target.value === NEW) setNewCategory('');
            else { setNewCategory(null); setCategory(e.target.value); }
          }}>
            <option value="">Sans catégorie</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            <option value={NEW}>+ Nouvelle catégorie…</option>
          </select>
        </label>
        {newCategory !== null && (
          <label className="field"><span>Nom de la nouvelle catégorie</span>
            <input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} maxLength={40} autoFocus />
          </label>
        )}

        <div className="field-row"><span className="field-label">Quantités pour</span><PeopleStepper value={servings} onChange={setServings} /></div>

        <div className="field">
          <span>Ingrédients</span>
          <LineEditor data={data} lines={lines} onChange={(l) => { setError(''); setLines(l); }} onUnknown={setCreating} />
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
