import { useState } from 'react';
import type { Ingredient, Meal, Slot } from '../db';
import { addLeftovers, copyPreviousWeek, getPeople, saveMeal, softDelete, uncookMeal, type Data } from '../data';
import { CategoryFilter, inCategory } from '../components/CategoryFilter';
import { CookModal } from '../components/CookModal';
import { IngredientForm } from '../components/IngredientForm';
import { ConfirmButton, Modal, PeopleStepper } from '../components/ui';
import {
  availableLeftovers, byFavorite, byTime, finishable, finishes, freeSlotsAfter, isLeftover, lacking, leftoversOf, leftoverSource, plannedUse, planNeeds, portionsLeft, recipeNeeds, toFinish, type Plan, type When,
} from '../logic';
import { addDays, dayLabel, dueLabel, fmtQty, mondayOf, norm, todayISO, uid, weekDays, weekLabel, whenLabel } from '../utils';

const SLOTS: Array<{ id: Slot; label: string }> = [{ id: 'lunch', label: 'Midi' }, { id: 'dinner', label: 'Soir' }];
const FAR = '9999-12-31';

export function Planner({ data, monday, setMonday }: { data: Data; monday: string; setMonday: (m: string) => void }) {
  const today = todayISO();
  const thisMonday = mondayOf(today);
  const days = weekDays(monday);
  const [adding, setAdding] = useState<{ date: string; slot: Slot } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Ingredient | null>(null);
  const [cookingId, setCookingId] = useState<string | null>(null);

  const plan = planNeeds(data.meals, data.recipeMap, data.ingredientMap.values(), today, FAR);
  const inWeek = (m: Meal, start: string) => m.date >= start && m.date <= addDays(start, 6);
  const meals = data.meals.filter((m) => inWeek(m, monday)).sort(byTime);
  const canCopy = !meals.length && monday >= thisMonday && data.meals.some((m) => inWeek(m, addDays(monday, -7)));
  const open = data.meals.find((m) => m.id === openId);
  const cooking = data.meals.find((m) => m.id === cookingId);
  const cookingRecipe = cooking?.recipeId ? data.recipeMap.get(cooking.recipeId) : undefined;

  return (
    <div className="page">
      <div className="period-nav">
        <button className="icon-btn" onClick={() => setMonday(addDays(monday, -7))} aria-label="Semaine précédente">‹</button>
        <button className="period-label" onClick={() => setMonday(thisMonday)} title="Revenir à cette semaine">
          {weekLabel(monday)}
          <span className="period-sub">
            {monday === thisMonday ? 'Cette semaine' : monday === addDays(thisMonday, 7) ? 'Semaine prochaine' : 'Revenir à aujourd’hui'}
          </span>
        </button>
        <button className="icon-btn" onClick={() => setMonday(addDays(monday, 7))} aria-label="Semaine suivante">›</button>
      </div>

      {canCopy && <button className="btn" onClick={() => void copyPreviousWeek(monday)}>Reprendre les repas de la semaine d'avant</button>}

      {monday === thisMonday && <FinishCard data={data} plan={plan} today={today} onOpen={setEditing} />}

      <div className="days">
        {days.map((date) => (
          <section key={date} className={`card day${date === today ? ' today' : ''}${date < today ? ' past' : ''}`}>
            <h3>{dayLabel(date)}{date === today && <span className="badge">Aujourd'hui</span>}</h3>
            {SLOTS.map((s) => {
              const here = meals.filter((m) => m.date === date && m.slot === s.id);
              return (
                <div className="slot" key={s.id}>
                  <span className="slot-label">{s.label}</span>
                  <div className="slot-meals">
                    {here.map((m) => <MealRow key={m.id} meal={m} data={data} plan={plan} today={today} onOpen={() => setOpenId(m.id)} onCook={() => setCookingId(m.id)} />)}
                    {!here.length && <button className="slot-add" onClick={() => setAdding({ date, slot: s.id })}>+ Choisir un plat</button>}
                  </div>
                  {here.length > 0 && (
                    <button className="icon-btn small" onClick={() => setAdding({ date, slot: s.id })} aria-label={`Ajouter un autre plat, ${s.label} ${dayLabel(date)}`}>+</button>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>

      {adding && <MealPicker data={data} plan={plan} {...adding} onClose={() => setAdding(null)} />}
      {open && <MealDetail key={open.id} meal={open} data={data} plan={plan} onClose={() => setOpenId(null)} onCook={() => { setOpenId(null); setCookingId(open.id); }} />}
      {editing && <IngredientForm data={data} ingredient={editing} onClose={() => setEditing(null)} />}
      {cooking && cookingRecipe && <CookModal key={cooking.id} meal={cooking} recipe={cookingRecipe} data={data} onClose={() => setCookingId(null)} />}
    </div>
  );
}

/** Rappel des ingrédients à finir, avec le repas qui les utilise ou des idées. */
function FinishCard({ data, plan, today, onOpen }: { data: Data; plan: Plan; today: string; onOpen: (i: Ingredient) => void }) {
  const items = toFinish(data.ingredients, today);
  if (!items.length) return null;

  function advice(i: Ingredient) {
    if (i.useBy! < today) return 'À vérifier avant de l’utiliser. Si tu l’as jeté, remets son stock à 0.';
    const meal = plannedUse(i, data.meals, data.recipeMap, today);
    if (meal) return `✓ Prévu ${whenLabel(meal.date, meal.slot)} : ${data.recipeMap.get(meal.recipeId!)?.name}`;
    const ideas = data.recipes.filter((r) => r.lines.some((l) => l.ingredientId === i.id))
      .map((r) => ({ r, lack: lacking(r, getPeople(), plan.remaining).length }))
      .sort((a, b) => a.lack - b.lack || byFavorite(a.r, b.r)).slice(0, 3);
    return ideas.length ? `Idées : ${ideas.map(({ r }) => r.name).join(' · ')}` : 'Aucun de tes plats ne l’utilise.';
  }

  return (
    <section className="card finish">
      <h3>⏰ À finir vite</h3>
      <ul>
        {items.map((i) => (
          <li key={i.id}>
            <button className="finish-row" onClick={() => onOpen(i)}>
              <span className="finish-name">{i.name} <span className="muted">{fmtQty(i.stock, i.unit)}</span></span>
              <strong className={i.useBy! < today ? 'late' : ''}>{dueLabel(i.useBy!, today)}</strong>
              <span className="finish-sub">{advice(i)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const slotLabel = (s: Slot) => (s === 'lunch' ? 'midi' : 'soir');
const portionsText = (n: number) => `${n} portion${n > 1 ? 's' : ''}`;

/** D'où viennent ces restes, ou ce qui cloche. */
function leftoverText(meal: Meal, meals: Meal[]) {
  const source = leftoverSource(meal, meals);
  if (!source) return '⚠️ Ce plat n’est pas préparé avant';
  const from = `Préparé ${whenLabel(source.date, source.slot)}`;
  return portionsLeft(source, meals, getPeople()) < 0 ? `${from} · ⚠️ pas assez de portions` : from;
}

const whenKey = (w: When) => `${w.date} ${w.slot}`;

/** Choix du repas où manger une portion de restes. */
function LeftoverSelect({ label, slots, value, none, onChange }: { label: string; slots: When[]; value: string; none: string; onChange: (w: When | null) => void }) {
  return (
    <label className="field-row">
      <span className="field-label">{label}</span>
      <select className="leftover-select" value={value} onChange={(e) => onChange(slots.find((w) => whenKey(w) === e.target.value) ?? null)}>
        <option value="">{none}</option>
        {slots.map((w) => <option key={whenKey(w)} value={whenKey(w)}>{whenLabel(w.date, w.slot)}</option>)}
      </select>
    </label>
  );
}

const missingText = (n: number) => (n ? `🛒 ${n} à acheter` : '✓ Tout est en stock');

function MealRow({ meal, data, plan, today, onOpen, onCook }: { meal: Meal; data: Data; plan: Plan; today: string; onOpen: () => void; onCook: () => void }) {
  const recipe = meal.recipeId ? data.recipeMap.get(meal.recipeId) : undefined;
  const rest = isLeftover(meal);
  const due = recipe && !rest && !meal.cooked && meal.date <= today;
  const status = !recipe || rest ? null
    : meal.cooked ? '✓ Cuisiné'
    : meal.date < today ? 'Tu l’as cuisiné ?'
    : missingText(plan.perMeal.get(meal.id)?.length ?? 0);
  return (
    <div className={`meal${meal.cooked ? ' cooked' : ''}`}>
      <button className="meal-main" onClick={onOpen}>
        <span className="meal-name"><span aria-hidden>{rest ? '🥡' : recipe?.icon ?? '📝'}</span> {rest && 'Restes : '}{recipe?.name ?? meal.label}</span>
        {recipe && <span className="meal-sub">{rest ? leftoverText(meal, data.meals) : `${portionsText(meal.servings)} · ${status}`}</span>}
      </button>
      {due && <button className="btn small" onClick={onCook}>Cuisiné</button>}
    </div>
  );
}

function MealPicker({ data, plan, date, slot, onClose }: { data: Data; plan: Plan; date: string; slot: Slot; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const people = getPeople();
  const [servings, setServings] = useState(people);
  /** Choix fait pour chaque portion de restes : un repas, ou null pour ne pas la prévoir. */
  const [chosen, setChosen] = useState<Record<number, When | null>>({});
  const free = freeSlotsAfter({ date, slot }, data.meals);
  const count = Math.min(free.length, Math.max(0, Math.floor(servings / people) - 1));
  // Sans choix de ta part, chaque portion prend le premier repas libre restant.
  const taken = new Set(Object.entries(chosen).filter(([i, w]) => w && Number(i) < count).map(([, w]) => whenKey(w!)));
  const rests = Array.from({ length: count }, (_, i) => {
    if (i in chosen) return chosen[i];
    const w = free.find((x) => !taken.has(whenKey(x))) ?? null;
    if (w) taken.add(whenKey(w));
    return w;
  });
  const leftovers = availableLeftovers({ date, slot }, data.meals, people);
  const soon = finishable(data.ingredients, date, plan.remaining);
  const list = data.recipes
    .filter((r) => norm(r.name).includes(norm(q)) && inCategory(r, category))
    // Ce qui restera une fois les repas déjà prévus cuisinés : les plats faisables sans courses d'abord.
    .map((r) => ({ r, lack: lacking(r, servings, plan.remaining).length, finish: finishes(r, soon) }))
    // Ceux qui finissent un ingrédient passent devant, sauf s'il faut acheter presque tout le reste.
    .sort((a, b) => Number(b.finish.length > 0 && b.lack <= 2) - Number(a.finish.length > 0 && a.lack <= 2) || a.lack - b.lack || byFavorite(a.r, b.r));

  async function add(recipeId: string | null, label: string) {
    await saveMeal({ id: uid(), date, slot, recipeId, label, servings, cooked: false, used: [] });
    if (recipeId) await addLeftovers(recipeId, rests.filter((w) => w !== null));
    onClose();
  }

  return (
    <Modal title={`${dayLabel(date)}, ${slotLabel(slot)}`} onClose={onClose}>
      <div className="form">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher, ou écrire « Restaurant », « Restes »…" aria-label="Chercher un plat ou écrire un texte libre" maxLength={60} />
        {!q.trim() && leftovers.map((m) => (
          <button key={m.id} className="btn leftover" onClick={async () => { await addLeftovers(m.recipeId!, [{ date, slot }]); onClose(); }}>
            🥡 Finir les restes : {data.recipeMap.get(m.recipeId!)?.name} ({whenLabel(m.date, m.slot)})
          </button>
        ))}
        <div className="field-row"><span className="field-label">Je prépare</span><PeopleStepper portions value={servings} onChange={setServings} /></div>
        {rests.map((w, i) => (
          <LeftoverSelect key={i} label={count > 1 ? `🥡 Restes, portion ${i + 1}` : '🥡 Manger les restes'} none="Ne pas prévoir"
            slots={free.filter((x) => !rests.some((y, j) => j !== i && j in chosen && y && whenKey(y) === whenKey(x)))}
            value={w ? whenKey(w) : ''} onChange={(v) => setChosen((c) => ({ ...c, [i]: v }))} />
        ))}
        {q.trim() && <button className="btn" onClick={() => void add(null, q.trim())}>📝 Noter « {q.trim()} » sans ingrédients</button>}
        <CategoryFilter recipes={data.recipes} value={category} onChange={setCategory} />
        {category && !list.length && <p className="empty">Aucun plat ne correspond.</p>}
        <ul className="tx-list">
          {list.map(({ r, lack, finish }) => (
            <li key={r.id}>
              <button className="tx-row" onClick={() => void add(r.id, '')}>
                <span className="tx-icon" aria-hidden>{r.icon}</span>
                <span className="tx-main">
                  <span className="tx-title">{r.favorite && <span className="star-mark" title="Favori">★ </span>}{r.name}</span>
                  <span className={`tx-sub${lack ? '' : ' good'}`}>{r.lines.length ? missingText(lack) : 'Sans ingrédients'}</span>
                  {finish.length > 0 && <span className="tx-sub finish-tag">⏰ Pour finir : {finish.map((i) => i.name).join(', ')}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!data.recipes.length && <p className="empty">Crée tes plats dans l'onglet « Plats ».</p>}
      </div>
    </Modal>
  );
}

function MealDetail({ meal, data, plan, onClose, onCook }: { meal: Meal; data: Data; plan: Plan; onClose: () => void; onCook: () => void }) {
  const recipe = meal.recipeId ? data.recipeMap.get(meal.recipeId) : undefined;
  const short = new Map(plan.perMeal.get(meal.id)?.map((l) => [l.ingredientId, l.qty]));
  const update = (patch: Partial<Meal>) => {
    const { updatedAt: _u, deleted: _d, dirty: _s, ...rest } = meal;
    void saveMeal({ ...rest, ...patch });
  };
  const rest = isLeftover(meal);
  const linked = rest ? [] : leftoversOf(meal, data.meals);
  const people = getPeople();
  const free = recipe && !rest && portionsLeft(meal, data.meals, people) >= people ? freeSlotsAfter(meal, data.meals) : [];
  const lines = !recipe || rest ? [] : meal.cooked ? meal.used : recipeNeeds(recipe, meal.servings);

  return (
    <Modal title={recipe ? `${rest ? '🥡 Restes :' : recipe.icon} ${recipe.name}` : meal.label} onClose={onClose}>
      <div className="form">
        <div className="row2">
          <label className="field"><span>Jour</span>
            <input type="date" value={meal.date} onChange={(e) => e.target.value && update({ date: e.target.value })} />
          </label>
          <label className="field"><span>Moment</span>
            <select value={meal.slot} onChange={(e) => update({ slot: e.target.value as Slot })}>
              {SLOTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
        </div>
        {rest && <p className="hint">{leftoverText(meal, data.meals)}. Rien à cuisiner ni à acheter pour ce repas.</p>}
        {recipe && !rest && !meal.cooked && (
          <div className="field-row"><span className="field-label">Je prépare</span><PeopleStepper portions value={meal.servings} onChange={(servings) => update({ servings })} /></div>
        )}
        {linked.length > 0 && <p className="hint">🥡 Restes prévus : {linked.sort(byTime).map((m) => whenLabel(m.date, m.slot)).join(', ')}. Pour changer, touche-les dans la semaine.</p>}
        {free.length > 0 && (
          <LeftoverSelect label="🥡 Manger les restes" none="Choisir quand…" slots={free} value="" onChange={(w) => w && void addLeftovers(recipe!.id, [w])} />
        )}
        {recipe && lines.length > 0 && (
          <div>
            <h4>{meal.cooked ? 'Retiré du stock' : 'Ingrédients'}</h4>
            <ul className="need-list">
              {lines.map((l) => {
                const ing = data.ingredientMap.get(l.ingredientId);
                if (!ing) return null;
                const lack = short.get(l.ingredientId);
                return (
                  <li key={l.ingredientId}>
                    <span>{ing.name}{lack !== undefined && <span className="lack">il manque {fmtQty(lack, ing.unit)}</span>}</span>
                    <strong>{fmtQty(l.qty, ing.unit)}</strong>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {recipe?.notes && <div><h4>Préparation</h4><p className="notes">{recipe.notes}</p></div>}
        <div className="form-actions">
          <ConfirmButton label="Retirer" message={meal.cooked ? 'Retirer ce repas ? Les ingrédients utilisés ne reviennent pas dans le stock.' : linked.length ? 'Retirer ce repas et ses restes prévus ?' : 'Retirer ce repas de la semaine ?'}
            confirmLabel="Oui, retirer" onConfirm={async () => {
              // Un plat déjà cuisiné laisse de vrais restes : on ne les retire qu'avec un repas pas encore préparé.
              for (const m of meal.cooked ? [] : linked) await softDelete('meals', m.id);
              await softDelete('meals', meal.id);
              onClose();
            }} />
          {recipe && !rest && (meal.cooked
            ? <button className="btn" onClick={() => void uncookMeal(meal.id)}>Annuler « cuisiné »</button>
            : <button className="btn primary" onClick={onCook}>C'est cuisiné</button>)}
        </div>
        {recipe && !rest && !meal.cooked && <p className="hint">« C'est cuisiné » te laisse corriger les quantités avant de les retirer du stock.</p>}
      </div>
    </Modal>
  );
}
