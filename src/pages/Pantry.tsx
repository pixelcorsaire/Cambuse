import { useState } from 'react';
import type { Ingredient } from '../db';
import { getPeople, setStock, stepStock, type Data } from '../data';
import { AISLES } from '../defaults';
import { IngredientForm } from '../components/IngredientForm';
import { Modal, QtyInput } from '../components/ui';
import { stockText } from '../logic';
import { dueLabel, fmtQty, norm, todayISO } from '../utils';

/** Pas des boutons − et + : un paquet, une pièce, ou 100 g / 100 ml. */
const stepOf = (i: Ingredient) => i.pack ?? (i.unit === 'pc' ? 1 : 100);

export function PantryPage({ data }: { data: Data }) {
  const inStock = data.ingredients.filter((i) => i.stock > 0).length;
  const [view, setView] = useState<'stock' | 'all'>(inStock ? 'stock' : 'all');
  const [q, setQ] = useState('');
  const [exporting, setExporting] = useState(false);
  const [editing, setEditing] = useState<Ingredient | 'new' | null>(null);
  // Un article mis à 0 reste affiché tant qu'on ne quitte pas l'écran, pour pouvoir corriger une erreur.
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const touch = (id: string) => setTouched((s) => new Set(s).add(id));

  // Une recherche porte toujours sur tous les ingrédients.
  const list = data.ingredients.filter((i) =>
    q.trim() ? norm(i.name).includes(norm(q)) : view === 'all' || i.stock > 0 || touched.has(i.id));

  return (
    <div className="page">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un ingrédient…" aria-label="Chercher un ingrédient" />
      <div className="segmented">
        <button className={view === 'stock' ? 'on' : ''} aria-pressed={view === 'stock'} onClick={() => setView('stock')}>Chez moi ({inStock})</button>
        <button className={view === 'all' ? 'on' : ''} aria-pressed={view === 'all'} onClick={() => setView('all')}>Tout ({data.ingredients.length})</button>
      </div>
      {inStock > 0 && !q.trim() && <button className="btn" onClick={() => setExporting(true)}>📋 Exporter pour une IA</button>}
      {!list.length && (
        <section className="card">
          <p className="empty">{q ? `« ${q} » n'existe pas encore : ajoute-le avec le bouton +.` : 'Ton stock est vide. Va dans « Tout » pour indiquer ce que tu as.'}</p>
        </section>
      )}
      {AISLES.map((a) => {
        const rows = list.filter((i) => i.aisle === a.id);
        if (!rows.length) return null;
        return (
          <section className="card" key={a.id}>
            <h3><span aria-hidden>{a.icon}</span> {a.name}</h3>
            <ul className="stock-list">
              {rows.map((i) => (
                <li key={i.id} className={i.stock > 0 ? '' : 'none'}>
                  <button className="stock-name" onClick={() => setEditing(i)} aria-label={`Modifier ${i.name}`}>
                    {i.name}
                    {i.stock < i.minStock && <span className="stock-low">sous le minimum ({fmtQty(i.minStock, i.unit)})</span>}
                    {i.useBy && i.stock > 0 && <span className={`use-by${i.useBy < todayISO() ? ' late' : ''}`}>⏰ {i.useBy < todayISO() ? '' : 'à finir : '}{dueLabel(i.useBy, todayISO())}</span>}
                  </button>
                  <button className="icon-btn small" disabled={i.stock <= 0} aria-label={`Moins de ${i.name}`}
                    onClick={() => { touch(i.id); void stepStock(i.id, -stepOf(i)); }}>−</button>
                  <QtyInput value={i.stock} unit={i.unit} label={`Stock de ${i.name}`}
                    onCommit={(v) => { touch(i.id); void setStock(i.id, v); }} />
                  <button className="icon-btn small" aria-label={`Plus de ${i.name}`}
                    onClick={() => { touch(i.id); void stepStock(i.id, stepOf(i)); }}>+</button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <button className="fab" onClick={() => setEditing('new')} aria-label="Ajouter un ingrédient">+</button>
      {exporting && <ExportModal initial={stockText(data.ingredients, getPeople())} onClose={() => setExporting(false)} />}
      {editing && (
        <IngredientForm data={data} ingredient={editing === 'new' ? null : editing} defaultName={editing === 'new' && !list.length ? q.trim() : ''}
          onClose={() => setEditing(null)} onSaved={touch} />
      )}
    </div>
  );
}

/** Texte modifiable avant de le copier. */
function ExportModal({ initial, onClose }: { initial: string; onClose: () => void }) {
  const [text, setText] = useState(initial);
  const [msg, setMsg] = useState('');

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMsg('✓ Copié. Colle-le dans ton IA.');
    } catch {
      setMsg('La copie automatique est bloquée : sélectionne le texte et copie-le à la main.');
    }
  }

  async function share() {
    try {
      await navigator.share({ text });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setMsg('Le partage n’a pas fonctionné sur cet appareil.');
    }
  }

  return (
    <Modal title="Mon stock pour une IA" onClose={onClose}>
      <div className="form">
        {initial ? (
          <>
            <p className="hint">Tu peux modifier le texte avant de le copier, par exemple pour ajouter tes envies.</p>
            <textarea className="export-text" value={text} onChange={(e) => { setText(e.target.value); setMsg(''); }} aria-label="Texte à copier" />
            {msg && <p className="hint" role="status">{msg}</p>}
            <div className="form-actions">
              {'share' in navigator && <button type="button" className="btn" onClick={() => void share()}>Partager</button>}
              <button type="button" className="btn primary" onClick={() => void copy()}>Copier</button>
            </div>
          </>
        ) : <p className="empty">Aucun ingrédient à cuisiner dans ton stock.</p>}
      </div>
    </Modal>
  );
}
