import { useState } from 'react';
import { db, type Recipe } from '../db';
import { RECIPE_CATEGORIES } from '../defaults';
import { usedCategories } from '../logic';
import { getPeople, saveRecipe, softDelete, type Data } from '../data';
import { convert, matchIngredient, type ReadLine, type ReadRecipe } from '../parseRecipe';
import { norm, parseQty, qtyToInput, uid } from '../utils';
import { IngredientForm } from './IngredientForm';
import { LineEditor, type DraftLine } from './LineEditor';
import { ConfirmButton, Modal, PeopleStepper } from './ui';
import { UnknownLines, type Unknown } from './UnknownLines';

/** Choix « Nouvelle catégorie » de la liste. */
const NEW = '+';

/** Ajoute une ligne lue ; un ingrédient cité deux fois est additionné. */
function mergeLine(lines: DraftLine[], id: string, qty: number | null, read: string): DraftLine[] {
  const old = lines.find((l) => l.id === id);
  if (!old) return [...lines, { id, qty: qty ? qtyToInput(qty) : '', read }];
  const before = Number(old.qty.replace(',', '.'));
  return lines.map((l) => (l === old ? { id, qty: before && qty ? qtyToInput(before + qty) : '', read: [old.read, read].filter(Boolean).join(' + ') } : l));
}

/** Complète la ligne « Prévoir aussi » des étapes, ou la crée. */
const addExtra = (notes: string, text: string) =>
  /^Prévoir aussi : .*\.$/m.test(notes)
    ? notes.replace(/^(Prévoir aussi : .*)\.$/m, (_, l: string) => `${l}, ${text}.`)
    : `Prévoir aussi : ${text}.\n\n${notes}`.trim();

/** Relie chaque ligne lue à un ingrédient ; celles qui laissent un doute sont à préciser. */
function linkLines(read: ReadLine[], data: Data) {
  let lines: DraftLine[] = [];
  const unknown: Unknown[] = [];
  for (const line of read) {
    const { ing, close } = matchIngredient(line, data.ingredients);
    if (ing) lines = mergeLine(lines, ing.id, convert(line, ing), line.text);
    else unknown.push({ line, close });
  }
  return { lines, unknown };
}

/** `draft` : recette collée, à vérifier avant de l'enregistrer. */
export function RecipeForm({ data, recipe, draft, onClose, onSaved }: { data: Data; recipe: Recipe | null; draft?: ReadRecipe; onClose: () => void; onSaved?: () => void }) {
  const [linked] = useState(() => linkLines(draft?.lines ?? [], data));
  const [name, setName] = useState(recipe?.name ?? draft?.name ?? '');
  const [icon, setIcon] = useState(recipe?.icon ?? (draft?.icon || '🍽️'));
  const [servings, setServings] = useState(recipe?.servings ?? draft?.servings ?? getPeople());
  const [lines, setLines] = useState<DraftLine[]>(recipe?.lines.map((l) => ({ id: l.ingredientId, qty: qtyToInput(l.qty) })) ?? linked.lines);
  const [unknown, setUnknown] = useState(linked.unknown);
  /** Ligne non reconnue dont on est en train de créer l'ingrédient. */
  const [creatingFor, setCreatingFor] = useState<Unknown | null>(null);
  const [category, setCategory] = useState(recipe?.category ?? '');
  /** Nom d'une nouvelle catégorie en cours de saisie. */
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [notes, setNotes] = useState(recipe?.notes ?? draft?.notes ?? '');
  const [creating, setCreating] = useState<string | null>(null);
  const [error, setError] = useState('');

  const addLine = (id: string) => {
    setError('');
    setLines((ls) => (ls.some((l) => l.id === id) ? ls : [...ls, { id, qty: '' }]));
  };

  const settle = (u: Unknown) => { setError(''); setUnknown((us) => us.filter((x) => x !== u)); };

  async function useFor(u: Unknown, id: string) {
    // Lu dans la base : un ingrédient tout juste créé n'est pas encore dans `data`.
    const ing = await db.ingredients.get(id);
    if (!ing) return;
    setLines((ls) => mergeLine(ls, id, convert(u.line, ing), u.line.text));
    settle(u);
  }

  const categories = [...new Set([...RECIPE_CATEGORIES, ...usedCategories(data.recipes), ...(category ? [category] : [])])];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Donne un nom au plat');
    if (unknown.length) return setError(`À préciser : ${unknown[0].line.text}`);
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
    onSaved?.();
    onClose();
  }

  async function remove() {
    await softDelete('recipes', recipe!.id);
    onClose();
  }

  return (
    <Modal title={recipe ? 'Modifier le plat' : draft ? 'Vérifier la recette' : 'Nouveau plat'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="row2 icon-row">
          <label className="field"><span>Icône</span><input value={icon} onChange={(e) => setIcon(e.target.value)} maxLength={8} /></label>
          <label className="field"><span>Nom du plat</span>
            <input value={name} onChange={(e) => { setName(e.target.value); setError(''); }} maxLength={60} autoFocus={!recipe && !draft} />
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

        <UnknownLines data={data} items={unknown} onUse={(u, id) => void useFor(u, id)} onCreate={setCreatingFor}
          onIgnore={(u) => { setNotes((n) => addExtra(n, u.line.text)); settle(u); }} />

        <div className="field">
          <span>Ingrédients</span>
          <LineEditor data={data} lines={lines} onChange={(l) => { setError(''); setLines(l); }} onUnknown={setCreating} />
        </div>

        <label className="field"><span>Préparation, lien de recette… (facultatif)</span>
          <textarea rows={draft ? 8 : 4} value={notes} onChange={(e) => setNotes(e.target.value)} />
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
      {creatingFor && (
        <IngredientForm data={data} ingredient={null} defaultName={creatingFor.line.name.charAt(0).toUpperCase() + creatingFor.line.name.slice(1)}
          defaultUnit={creatingFor.line.qty?.unit === 'ml' ? 'ml' : creatingFor.line.qty?.unit === 'pc' ? 'pc' : 'g'}
          onClose={() => setCreatingFor(null)} onSaved={(id) => void useFor(creatingFor, id)} />
      )}
    </Modal>
  );
}
