import { useState } from 'react';
import type { Ingredient } from '../db';
import { norm } from '../utils';

/** Champ de recherche d'ingrédient avec suggestions, et une action si le nom n'existe pas. */
export function IngredientSearch({
  ingredients, onPick, onUnknown, unknownLabel, placeholder,
}: {
  ingredients: Ingredient[];
  onPick: (i: Ingredient) => void;
  onUnknown: (name: string) => void;
  unknownLabel: (name: string) => string;
  placeholder: string;
}) {
  const [text, setText] = useState('');
  const q = norm(text);
  const matches = q
    ? ingredients.filter((i) => norm(i.name).includes(q))
      .sort((a, b) => Number(norm(b.name).startsWith(q)) - Number(norm(a.name).startsWith(q)))
      .slice(0, 6)
    : [];
  const exact = matches.find((i) => norm(i.name) === q);

  const pick = (i: Ingredient) => { setText(''); onPick(i); };
  const unknown = () => { setText(''); onUnknown(text.trim()); };

  return (
    <div className="search">
      <input
        value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={placeholder} maxLength={50}
        autoComplete="off" enterKeyHint="done"
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault(); // ne pas valider le formulaire qui contient ce champ
          if (!q) return;
          const first = exact ?? matches[0];
          if (first) pick(first); else unknown();
        }}
      />
      {q && (
        <div className="suggestions">
          {matches.map((i) => <button type="button" key={i.id} onClick={() => pick(i)}>{i.name}</button>)}
          {!exact && <button type="button" className="create" onClick={unknown}>+ {unknownLabel(text.trim())}</button>}
        </div>
      )}
    </div>
  );
}
