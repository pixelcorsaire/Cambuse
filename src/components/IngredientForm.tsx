import { useState } from 'react';
import type { Ingredient, Unit } from '../db';
import { saveIngredient, softDelete, type Data } from '../data';
import { AISLES } from '../defaults';
import { addDays, norm, parseQty, qtyToInput, todayISO, uid, UNIT_LABELS } from '../utils';
import { ConfirmButton, Modal } from './ui';

export function IngredientForm({
  data, ingredient, defaultName = '', defaultUnit = 'g', onClose, onSaved,
}: {
  data: Data;
  ingredient: Ingredient | null;
  defaultName?: string;
  defaultUnit?: Unit;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const [name, setName] = useState(ingredient?.name ?? defaultName);
  const [aisle, setAisle] = useState(ingredient?.aisle ?? 'epicerie');
  const [unit, setUnit] = useState<Unit>(ingredient?.unit ?? defaultUnit);
  const [stock, setStock] = useState(ingredient ? qtyToInput(ingredient.stock) : '');
  const [pack, setPack] = useState(ingredient?.pack ? qtyToInput(ingredient.pack) : '');
  const [min, setMin] = useState(ingredient?.minStock ? qtyToInput(ingredient.minStock) : '');
  const [useBy, setUseBy] = useState(ingredient?.useBy ?? '');
  const [error, setError] = useState('');

  const usedIn = ingredient ? data.recipes.filter((r) => r.lines.some((l) => l.ingredientId === ingredient.id)) : [];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return setError('Donne un nom à cet ingrédient');
    if (data.ingredients.some((i) => i.id !== ingredient?.id && norm(i.name) === norm(clean))) {
      return setError(`« ${clean} » existe déjà`);
    }
    const [s, p, m] = [stock, pack, min].map((t) => (t.trim() ? parseQty(t, unit) : 0));
    if (s === null || p === null || m === null) return setError('Une des quantités est invalide');
    const id = ingredient?.id ?? uid();
    await saveIngredient({ id, name: clean, aisle, unit, stock: s, pack: p || null, minStock: m, useBy: s > 0 && useBy ? useBy : null });
    onSaved?.(id);
    onClose();
  }

  async function remove() {
    await softDelete('ingredients', ingredient!.id);
    onClose();
  }

  const u = UNIT_LABELS[unit];
  return (
    <Modal title={ingredient ? "Modifier l'ingrédient" : 'Nouvel ingrédient'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field"><span>Nom</span>
          <input value={name} onChange={(e) => { setName(e.target.value); setError(''); }} maxLength={50} autoFocus={!ingredient} />
        </label>
        <div className="row2">
          <label className="field"><span>Rayon</span>
            <select value={aisle} onChange={(e) => setAisle(e.target.value)}>
              {AISLES.map((a) => <option key={a.id} value={a.id}>{a.icon} {a.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Se compte en</span>
            <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)} disabled={usedIn.length > 0}>
              <option value="g">grammes</option>
              <option value="ml">millilitres</option>
              <option value="pc">pièces</option>
            </select>
          </label>
        </div>
        <label className="field"><span>J'en ai chez moi ({u})</span>
          <input inputMode="decimal" value={stock} onChange={(e) => setStock(e.target.value)} placeholder="0" />
        </label>
        <div className="field">
          <label className="field"><span>⏰ À finir avant le (facultatif)</span>
            <input type="date" value={useBy} onChange={(e) => setUseBy(e.target.value)} />
          </label>
          <div className="chips">
            <button type="button" className="btn small" onClick={() => setUseBy(addDays(todayISO(), 3))}>Ouvert : 3 jours</button>
            <button type="button" className="btn small" onClick={() => setUseBy(addDays(todayISO(), 7))}>7 jours</button>
            {useBy && <button type="button" className="btn small" onClick={() => setUseBy('')}>Pas de date</button>}
          </div>
        </div>
        <div className="row2">
          <label className="field"><span>Vendu par ({u})</span>
            <input inputMode="decimal" value={pack} onChange={(e) => setPack(e.target.value)} placeholder="ex. 500" />
          </label>
          <label className="field"><span>Toujours en avoir ({u})</span>
            <input inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder="facultatif" />
          </label>
        </div>
        <p className="hint">« Vendu par » arrondit la liste de courses au paquet. « Toujours en avoir » l'ajoute à la liste dès que tu passes en dessous.</p>
        {error && <p className="error" role="alert">{error}</p>}
        {usedIn.length > 0 && (
          <p className="hint">Utilisé dans : {usedIn.map((r) => r.name).join(', ')}. Retire-le de ces plats pour pouvoir changer son unité ou le supprimer.</p>
        )}
        <div className="form-actions">
          {ingredient && !usedIn.length && (
            <ConfirmButton label="Supprimer" message="Supprimer cet ingrédient et son stock ?" confirmLabel="Oui, supprimer" onConfirm={remove} />
          )}
          <button className="btn primary">Enregistrer</button>
        </div>
      </form>
    </Modal>
  );
}
