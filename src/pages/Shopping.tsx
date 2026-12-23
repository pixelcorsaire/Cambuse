import { useState } from 'react';
import { addFreeItem, checkLine, putAway, setExtra, softDelete, type Data } from '../data';
import { AISLES } from '../defaults';
import type { Ingredient } from '../db';
import { IngredientSearch } from '../components/IngredientSearch';
import { ConfirmButton, Modal } from '../components/ui';
import { planNeeds, shoppingList, toBuy, type ShoppingLine } from '../logic';
import { addDays, fmtQty, mondayOf, parseQty, qtyToInput, todayISO, UNIT_LABELS } from '../utils';

export function ShoppingPage({ data }: { data: Data }) {
  const today = todayISO();
  const sunday = addDays(mondayOf(today), 6);
  // À partir du vendredi, on fait en général les courses pour la semaine suivante.
  const [weeks, setWeeks] = useState<1 | 2>(today >= addDays(sunday, -2) ? 2 : 1);
  const until = weeks === 1 ? sunday : addDays(sunday, 7);
  const [editing, setEditing] = useState<ShoppingLine | null>(null);
  const [msg, setMsg] = useState('');

  const plan = planNeeds(data.meals, data.recipeMap, data.ingredientMap.values(), today, until);
  const list = shoppingList(plan, data.ingredientMap, data.shopping);
  const done = list.filter((l) => l.checked).length;

  /** Ajoute un paquet (ou une pièce, ou 100 g) à la main, en plus des repas. */
  function addIngredient(ing: Ingredient) {
    const line = list.find((l) => l.ingredient?.id === ing.id);
    if (line?.checked) return setMsg(`${ing.name} est déjà dans le chariot.`);
    setMsg('');
    void setExtra(ing, (line?.extra ?? 0) + (ing.pack ?? (ing.unit === 'pc' ? 1 : 100)));
  }

  async function share() {
    const text = AISLES.flatMap((a) => {
      const rows = list.filter((l) => l.aisle === a.id && !l.checked);
      return rows.length ? [`${a.icon} ${a.name}`, ...rows.map((l) => `- ${l.name}${l.ingredient ? ` : ${fmtQty(l.qty, l.ingredient.unit)}` : ''}`), ''] : [];
    }).join('\n').trim();
    try {
      if (navigator.share) await navigator.share({ title: 'Liste de courses', text });
      else { await navigator.clipboard.writeText(text); setMsg('✓ Liste copiée.'); }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMsg('Le partage n’a pas fonctionné sur cet appareil.');
    }
  }

  return (
    <div className="page">
      <div className="segmented">
        <button className={weeks === 1 ? 'on' : ''} aria-pressed={weeks === 1} onClick={() => setWeeks(1)}>Jusqu'à dimanche</button>
        <button className={weeks === 2 ? 'on' : ''} aria-pressed={weeks === 2} onClick={() => setWeeks(2)}>+ semaine prochaine</button>
      </div>

      <IngredientSearch ingredients={data.ingredients} placeholder="Ajouter à la liste…" onPick={addIngredient}
        onUnknown={(n) => void addFreeItem(n)} unknownLabel={(n) => `Ajouter « ${n} »`} />

      {list.length > 0 && (
        <div className="summary-bar">
          <span>{done} / {list.length} dans le chariot</span>
          {done < list.length && <button className="link" onClick={() => void share()}>Partager la liste</button>}
        </div>
      )}
      {msg && <p className="hint" role="status">{msg}</p>}

      {!list.length && (
        <section className="card">
          <p className="empty">Rien à acheter : tu as tout ce qu'il faut pour les repas prévus sur cette période.</p>
        </section>
      )}

      {AISLES.map((a) => {
        const rows = list.filter((l) => l.aisle === a.id);
        if (!rows.length) return null;
        return (
          <section className="card" key={a.id}>
            <h3><span aria-hidden>{a.icon}</span> {a.name}</h3>
            <ul className="shop-list">
              {rows.map((l) => (
                <li key={l.id} className={l.checked ? 'done' : ''}>
                  <label>
                    <input type="checkbox" checked={l.checked} onChange={(e) => { setMsg(''); void checkLine(l, e.target.checked); }} />
                    <span>{l.name}</span>
                  </label>
                  {l.ingredient
                    ? <button className="shop-qty" onClick={() => setEditing(l)} aria-label={`Changer la quantité de ${l.name}`}>{fmtQty(l.qty, l.ingredient.unit)}</button>
                    : <button className="icon-btn small" onClick={() => void softDelete('shopping', l.id)} aria-label={`Retirer ${l.name}`}>✕</button>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {done > 0 && (
        <div className="put-away">
          <ConfirmButton className="btn primary" label={`Ranger mes courses (${done})`} confirmLabel="Oui, ranger"
            message="Ajouter les articles cochés à ton stock et les enlever de la liste ?" onConfirm={putAway} />
        </div>
      )}
      {editing?.ingredient && <QtyForm line={editing} ingredient={editing.ingredient} onClose={() => setEditing(null)} />}
    </div>
  );
}

function QtyForm({ line, ingredient, onClose }: { line: ShoppingLine; ingredient: Ingredient; onClose: () => void }) {
  const [text, setText] = useState(qtyToInput(line.qty));
  const [error, setError] = useState('');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const q = parseQty(text, ingredient.unit);
    if (!q) return setError('Quantité invalide');
    void checkLine(line, true, q);
    onClose();
  }

  return (
    <Modal title={line.name} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p className="hint">
          {line.need > 0 && <>Besoin : {fmtQty(line.need, ingredient.unit)}. </>}
          {line.extra > 0 && <>Ajouté à la main : {fmtQty(line.extra, ingredient.unit)}. </>}
          {toBuy(line.need + line.extra, ingredient) > line.need + line.extra && ingredient.pack && <>Vendu par {fmtQty(ingredient.pack, ingredient.unit)}.</>}
        </p>
        <label className="field"><span>Quantité que je prends ({UNIT_LABELS[ingredient.unit]})</span>
          <input inputMode="decimal" value={text} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => { setText(e.target.value); setError(''); }} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          {line.extra > 0 && <button type="button" className="btn" onClick={() => { void setExtra(ingredient, 0); onClose(); }}>Annuler l'ajout</button>}
          <button className="btn primary">Mettre dans le chariot</button>
        </div>
      </form>
    </Modal>
  );
}
