import { useState } from 'react';
import type { Recipe } from '../db';
import type { Data } from '../data';
import { RecipeForm } from '../components/RecipeForm';
import { norm } from '../utils';

export function RecipesPage({ data }: { data: Data }) {
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Recipe | 'new' | null>(null);
  const list = data.recipes.filter((r) => norm(r.name).includes(norm(q)));
  return (
    <div className="page">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un plat…" aria-label="Chercher un plat" />
      <section className="card">
        {list.length ? (
          <ul className="tx-list">
            {list.map((r) => (
              <li key={r.id}>
                <button className="tx-row" onClick={() => setEditing(r)}>
                  <span className="tx-icon" aria-hidden>{r.icon}</span>
                  <span className="tx-main">
                    <span className="tx-title">{r.name}</span>
                    <span className="tx-sub">{r.lines.map((l) => data.ingredientMap.get(l.ingredientId)?.name).filter(Boolean).join(', ') || 'Aucun ingrédient'}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="empty">{q ? 'Aucun plat ne correspond.' : 'Aucun plat pour le moment. Ajoute le premier avec le bouton +.'}</p>}
      </section>
      <button className="fab" onClick={() => setEditing('new')} aria-label="Ajouter un plat">+</button>
      {editing && <RecipeForm data={data} recipe={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
