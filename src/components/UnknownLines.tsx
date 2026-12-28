import type { Data } from '../data';
import type { Ingredient } from '../db';
import type { ReadLine } from '../parseRecipe';

export interface Unknown {
  line: ReadLine;
  close: Ingredient[];
}

const CREATE = '+';
const IGNORE = '-';

/** Ingrédients d'une recette collée que l'appli n'a pas reconnus avec certitude. */
export function UnknownLines({ data, items, onUse, onCreate, onIgnore }: {
  data: Data; items: Unknown[]; onUse: (u: Unknown, id: string) => void; onCreate: (u: Unknown) => void; onIgnore: (u: Unknown) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="field unknown">
      <span>À préciser ({items.length})</span>
      <ul>
        {items.map((u, i) => {
          const close = new Set(u.close.map((c) => c.id));
          return (
            <li key={`${i}-${u.line.text}`}>
              <span className="line-name">{u.line.text}</span>
              <select value="" aria-label={`Que faire de ${u.line.name}`} onChange={(e) => {
                if (e.target.value === CREATE) onCreate(u);
                else if (e.target.value === IGNORE) onIgnore(u);
                else if (e.target.value) onUse(u, e.target.value);
              }}>
                <option value="">Choisir…</option>
                <option value={CREATE}>+ Créer « {u.line.name} »</option>
                <option value={IGNORE}>Ne pas suivre dans le stock</option>
                {u.close.length > 0 && <optgroup label="Ressemblants">{u.close.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>}
                <optgroup label="Tous tes ingrédients">
                  {data.ingredients.filter((c) => !close.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </optgroup>
              </select>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
