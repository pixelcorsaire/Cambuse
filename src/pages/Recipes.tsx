import { useState } from 'react';
import type { Recipe } from '../db';
import { getPeople, setFavorite, type Data } from '../data';
import { CategoryFilter, inCategory } from '../components/CategoryFilter';
import { PasteRecipe } from '../components/PasteRecipe';
import { RecipeForm } from '../components/RecipeForm';
import { byFavorite, finishable, finishes, lacking, maxPortions, planNeeds } from '../logic';
import type { ReadRecipe } from '../parseRecipe';
import { norm, todayISO } from '../utils';

export function RecipesPage({ data }: { data: Data }) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [view, setView] = useState<'all' | 'ready'>('all');
  const [pasting, setPasting] = useState(false);
  /** Gardé tant qu'on reste sur l'écran, pour ajouter plusieurs recettes d'un même texte. */
  const [pasted, setPasted] = useState('');
  const [draft, setDraft] = useState<{ recipe: ReadRecipe; several: boolean } | null>(null);
  const [editing, setEditing] = useState<Recipe | 'new' | null>(null);

  const people = getPeople();
  const stock = new Map(data.ingredients.map((i) => [i.id, i.stock]));
  // Ce qui restera une fois les repas déjà prévus cuisinés.
  const { remaining } = planNeeds(data.meals, data.recipeMap, data.ingredientMap.values(), todayISO(), '9999-12-31');
  const nameOf = (id: string) => data.ingredientMap.get(id)?.name;

  const found = data.recipes.filter((r) => norm(r.name).includes(norm(q)) && inCategory(r, category)).sort(byFavorite);
  const soon = finishable(data.ingredients, todayISO(), remaining);
  const finishFirst = (a: Recipe, b: Recipe) => Number(finishes(b, soon).length > 0) - Number(finishes(a, soon).length > 0);
  const ready = found.filter((r) => maxPortions(r, stock) >= people).sort(finishFirst);
  const almost = found
    .map((r) => ({ r, lack: lacking(r, people, stock) }))
    .filter(({ lack }) => lack.length === 1 || lack.length === 2)
    .sort((a, b) => a.lack.length - b.lack.length || finishFirst(a.r, b.r));

  function readyText(r: Recipe) {
    const n = maxPortions(r, stock);
    const portions = `✓ De quoi faire ${n} portion${n > 1 ? 's' : ''}`;
    return maxPortions(r, remaining) >= people ? portions : `${portions}, mais réservé à tes repas prévus`;
  }

  const row = (r: Recipe, sub: string, good = false) => (
    <li key={r.id} className="recipe-row">
      <button className="tx-row" onClick={() => setEditing(r)}>
        <span className="tx-icon" aria-hidden>{r.icon}</span>
        <span className="tx-main">
          <span className="tx-title">{r.name}</span>
          <span className={`tx-sub${good ? ' good' : ''}${view === 'ready' ? ' wrap' : ''}`}>{sub}</span>
          {view === 'ready' && finishes(r, soon).length > 0 && <span className="tx-sub finish-tag">⏰ Pour finir : {finishes(r, soon).map((i) => i.name).join(', ')}</span>}
        </span>
      </button>
      <button className={`star${r.favorite ? ' on' : ''}`} aria-pressed={!!r.favorite} aria-label={`Favori : ${r.name}`}
        onClick={() => void setFavorite(r.id, !r.favorite)}>{r.favorite ? '★' : '☆'}</button>
    </li>
  );

  return (
    <div className="page">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un plat…" aria-label="Chercher un plat" />
      <CategoryFilter recipes={data.recipes} value={category} onChange={setCategory} />
      <div className="segmented">
        <button className={view === 'all' ? 'on' : ''} aria-pressed={view === 'all'} onClick={() => setView('all')}>Tous ({found.length})</button>
        <button className={view === 'ready' ? 'on' : ''} aria-pressed={view === 'ready'} onClick={() => setView('ready')}>Faisables ({ready.length})</button>
      </div>

      <button className="btn" onClick={() => setPasting(true)}>📋 Coller une recette</button>

      {view === 'all' && (
        <section className="card">
          {found.length
            ? <ul className="tx-list">{found.map((r) => row(r, r.lines.map((l) => nameOf(l.ingredientId)).filter(Boolean).join(', ') || 'Aucun ingrédient'))}</ul>
            : <p className="empty">{q || category ? 'Aucun plat ne correspond.' : 'Aucun plat pour le moment. Ajoute le premier avec le bouton +.'}</p>}
        </section>
      )}

      {view === 'ready' && (
        <>
          <section className="card">
            <h3>Avec ce que tu as chez toi</h3>
            {ready.length
              ? <ul className="tx-list">{ready.map((r) => row(r, readyText(r), true))}</ul>
              : <p className="empty">Aucun plat n'est faisable en entier avec ton stock actuel.</p>}
          </section>
          {almost.length > 0 && (
            <section className="card">
              <h3>Il manque 1 ou 2 ingrédients</h3>
              <ul className="tx-list">{almost.map(({ r, lack }) => row(r, `Il manque : ${lack.map((l) => nameOf(l.ingredientId)).join(', ')}`))}</ul>
            </section>
          )}
        </>
      )}

      <button className="fab" onClick={() => setEditing('new')} aria-label="Ajouter un plat">+</button>
      {pasting && (
        <PasteRecipe data={data} text={pasted} onText={setPasted} onClose={() => setPasting(false)}
          onPick={(recipe, several) => { setPasting(false); setDraft({ recipe, several }); }} />
      )}
      {draft && <RecipeForm data={data} recipe={null} draft={draft.recipe} onClose={() => { setPasting(draft.several); setDraft(null); }}
        onSaved={() => { if (!draft.several) setPasted(''); }} />}
      {editing && <RecipeForm data={data} recipe={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
