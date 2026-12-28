import { useState } from 'react';
import type { Data } from '../data';
import { parseRecipes, type ReadRecipe } from '../parseRecipe';
import { norm } from '../utils';
import { Modal } from './ui';

/** Colle un texte, puis choisit la recette à ajouter s'il y en a plusieurs. */
export function PasteRecipe({ data, text, onText, onPick, onClose }: {
  data: Data; text: string; onText: (t: string) => void; onPick: (r: ReadRecipe, several: boolean) => void; onClose: () => void;
}) {
  const [found, setFound] = useState<ReadRecipe[] | null>(() => {
    const again = parseRecipes(text);
    return again.length > 1 ? again : null;
  });
  const [error, setError] = useState('');
  const known = new Set(data.recipes.map((r) => norm(r.name)));

  function read() {
    const recipes = parseRecipes(text);
    if (!recipes.length) return setError('Je ne trouve pas d’ingrédients dans ce texte. Il faut une ligne « Ingrédients », puis un ingrédient par ligne.');
    if (recipes.length === 1) return onPick(recipes[0], false);
    setFound(recipes);
  }

  return (
    <Modal title="Coller une recette" onClose={onClose}>
      <div className="form">
        {found ? (
          <>
            <p className="hint">{found.length} recettes trouvées. Touche celle que tu veux ajouter.</p>
            <ul className="tx-list">
              {found.map((r, i) => (
                <li key={i}>
                  <button className="tx-row" onClick={() => onPick(r, true)}>
                    <span className="tx-icon" aria-hidden>{r.icon || '🍽️'}</span>
                    <span className="tx-main">
                      <span className="tx-title">{r.name || `Recette ${i + 1}`}</span>
                      <span className={`tx-sub${known.has(norm(r.name)) ? ' good' : ''}`}>{known.has(norm(r.name)) ? '✓ Déjà dans tes plats' : r.lines.map((l) => l.name).join(', ')}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <button className="btn" onClick={() => setFound(null)}>Changer le texte</button>
          </>
        ) : (
          <>
            <p className="hint">Colle ici la réponse d’une IA ou une recette copiée d’un site. Tu vérifies tout avant d’enregistrer.</p>
            <textarea className="export-text" value={text} onChange={(e) => { onText(e.target.value); setError(''); }} aria-label="Texte de la recette" autoFocus
              placeholder={'Pâtes au thon\nPour 1 personne\n\nIngrédients\n- 100 g de pâtes\n- 1 boîte de thon\n\nPréparation\n1. …'} />
            {error && <p className="error" role="alert">{error}</p>}
            <div className="form-actions">
              {text && <button className="btn" onClick={() => { onText(''); setError(''); }}>Effacer</button>}
              <button className="btn primary" disabled={!text.trim()} onClick={read}>Lire la recette</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
