import type { Data } from '../data';
import { fmtQty } from '../utils';
import { IngredientSearch } from './IngredientSearch';

/** Quantité en cours de saisie (texte, pas encore vérifiée). */
export interface DraftLine {
  id: string;
  qty: string;
  /** Texte lu dans une recette collée, à comparer. */
  read?: string;
}

/** Liste d'ingrédients avec leur quantité, et un champ pour en ajouter. */
export function LineEditor({ data, lines, onChange, onUnknown, showStock = false }: {
  data: Data; lines: DraftLine[]; onChange: (l: DraftLine[]) => void; onUnknown: (name: string) => void; showStock?: boolean;
}) {
  return (
    <>
      {lines.length > 0 && (
        <ul className="line-list">
          {lines.map((l) => {
            const ing = data.ingredientMap.get(l.id);
            if (!ing) return null;
            return (
              <li key={l.id}>
                <span className="line-name">{ing.name}{showStock && <span className="line-stock">En stock : {fmtQty(ing.stock, ing.unit)}</span>}{l.read && <span className="line-stock">Lu : {l.read}</span>}</span>
                <input className="line-qty" inputMode="decimal" value={l.qty} placeholder="0" autoFocus={!l.qty && !l.read}
                  aria-label={`Quantité de ${ing.name}`}
                  onChange={(e) => onChange(lines.map((x) => (x.id === l.id ? { ...x, qty: e.target.value } : x)))} />
                <span className="line-unit muted">{ing.unit === 'pc' ? 'pce' : ing.unit}</span>
                <button type="button" className="icon-btn small" aria-label={`Retirer ${ing.name}`}
                  onClick={() => onChange(lines.filter((x) => x.id !== l.id))}>✕</button>
              </li>
            );
          })}
        </ul>
      )}
      <IngredientSearch
        ingredients={data.ingredients.filter((i) => !lines.some((l) => l.id === i.id))}
        placeholder="Ajouter un ingrédient…" onPick={(i) => onChange([...lines, { id: i.id, qty: '' }])}
        onUnknown={onUnknown} unknownLabel={(n) => `Créer « ${n} »`} />
    </>
  );
}
