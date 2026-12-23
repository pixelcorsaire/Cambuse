import { useState } from 'react';
import type { Meal, Slot } from '../db';
import { cookMeal, copyPreviousWeek, getPeople, saveMeal, softDelete, uncookMeal, type Data } from '../data';
import { ConfirmButton, Modal, PeopleStepper } from '../components/ui';
import { byTime, lacking, planNeeds, recipeNeeds, type Plan } from '../logic';
import { addDays, dayLabel, fmtQty, mondayOf, norm, todayISO, uid, weekDays, weekLabel } from '../utils';

const SLOTS: Array<{ id: Slot; label: string }> = [{ id: 'lunch', label: 'Midi' }, { id: 'dinner', label: 'Soir' }];
const FAR = '9999-12-31';

export function Planner({ data, monday, setMonday }: { data: Data; monday: string; setMonday: (m: string) => void }) {
  const today = todayISO();
  const thisMonday = mondayOf(today);
  const days = weekDays(monday);
  const [adding, setAdding] = useState<{ date: string; slot: Slot } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const plan = planNeeds(data.meals, data.recipeMap, data.ingredientMap.values(), today, FAR);
  const inWeek = (m: Meal, start: string) => m.date >= start && m.date <= addDays(start, 6);
  const meals = data.meals.filter((m) => inWeek(m, monday)).sort(byTime);
  const canCopy = !meals.length && monday >= thisMonday && data.meals.some((m) => inWeek(m, addDays(monday, -7)));
  const open = data.meals.find((m) => m.id === openId);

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
                    {here.map((m) => <MealRow key={m.id} meal={m} data={data} plan={plan} today={today} onOpen={() => setOpenId(m.id)} />)}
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
      {open && <MealDetail key={open.id} meal={open} data={data} plan={plan} onClose={() => setOpenId(null)} />}
    </div>
  );
}

const slotLabel = (s: Slot) => (s === 'lunch' ? 'midi' : 'soir');
const missingText = (n: number) => (n ? `🛒 ${n} à acheter` : '✓ Tout est en stock');

function MealRow({ meal, data, plan, today, onOpen }: { meal: Meal; data: Data; plan: Plan; today: string; onOpen: () => void }) {
  const recipe = meal.recipeId ? data.recipeMap.get(meal.recipeId) : undefined;
  const due = recipe && !meal.cooked && meal.date <= today;
  const status = !recipe ? null
    : meal.cooked ? '✓ Cuisiné'
    : meal.date < today ? 'Tu l’as cuisiné ?'
    : missingText(plan.perMeal.get(meal.id)?.length ?? 0);
  return (
    <div className={`meal${meal.cooked ? ' cooked' : ''}`}>
      <button className="meal-main" onClick={onOpen}>
        <span className="meal-name"><span aria-hidden>{recipe?.icon ?? '📝'}</span> {recipe?.name ?? meal.label}</span>
        {recipe && <span className="meal-sub">{meal.servings} pers. · {status}</span>}
      </button>
      {due && <button className="btn small" onClick={() => void cookMeal(meal.id)}>Cuisiné</button>}
    </div>
  );
}

function MealPicker({ data, plan, date, slot, onClose }: { data: Data; plan: Plan; date: string; slot: Slot; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [servings, setServings] = useState(getPeople());
  const list = data.recipes
    .filter((r) => norm(r.name).includes(norm(q)))
    // Ce qui restera une fois les repas déjà prévus cuisinés : les plats faisables sans courses d'abord.
    .map((r) => ({ r, lack: lacking(r, servings, plan.remaining).length }))
    .sort((a, b) => a.lack - b.lack);

  async function add(recipeId: string | null, label: string) {
    await saveMeal({ id: uid(), date, slot, recipeId, label, servings, cooked: false, used: [] });
    onClose();
  }

  return (
    <Modal title={`${dayLabel(date)}, ${slotLabel(slot)}`} onClose={onClose}>
      <div className="form">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher, ou écrire « Restaurant », « Restes »…" aria-label="Chercher un plat ou écrire un texte libre" maxLength={60} />
        <div className="field-row"><span className="field-label">Pour</span><PeopleStepper value={servings} onChange={setServings} /></div>
        {q.trim() && <button className="btn" onClick={() => void add(null, q.trim())}>📝 Noter « {q.trim()} » sans ingrédients</button>}
        <ul className="tx-list">
          {list.map(({ r, lack }) => (
            <li key={r.id}>
              <button className="tx-row" onClick={() => void add(r.id, '')}>
                <span className="tx-icon" aria-hidden>{r.icon}</span>
                <span className="tx-main">
                  <span className="tx-title">{r.name}</span>
                  <span className={`tx-sub${lack ? '' : ' good'}`}>{r.lines.length ? missingText(lack) : 'Sans ingrédients'}</span>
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

function MealDetail({ meal, data, plan, onClose }: { meal: Meal; data: Data; plan: Plan; onClose: () => void }) {
  const recipe = meal.recipeId ? data.recipeMap.get(meal.recipeId) : undefined;
  const short = new Map(plan.perMeal.get(meal.id)?.map((l) => [l.ingredientId, l.qty]));
  const update = (patch: Partial<Meal>) => {
    const { updatedAt: _u, deleted: _d, dirty: _s, ...rest } = meal;
    void saveMeal({ ...rest, ...patch });
  };
  const lines = !recipe ? [] : meal.cooked ? meal.used : recipeNeeds(recipe, meal.servings);

  return (
    <Modal title={recipe ? `${recipe.icon} ${recipe.name}` : meal.label} onClose={onClose}>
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
        {recipe && !meal.cooked && (
          <div className="field-row"><span className="field-label">Pour</span><PeopleStepper value={meal.servings} onChange={(servings) => update({ servings })} /></div>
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
          <ConfirmButton label="Retirer" message={meal.cooked ? 'Retirer ce repas ? Les ingrédients utilisés ne reviennent pas dans le stock.' : 'Retirer ce repas de la semaine ?'}
            confirmLabel="Oui, retirer" onConfirm={async () => { await softDelete('meals', meal.id); onClose(); }} />
          {recipe && (meal.cooked
            ? <button className="btn" onClick={() => void uncookMeal(meal.id)}>Annuler « cuisiné »</button>
            : <button className="btn primary" onClick={() => { void cookMeal(meal.id); onClose(); }}>C'est cuisiné</button>)}
        </div>
        {recipe && !meal.cooked && <p className="hint">« C'est cuisiné » retire ces ingrédients de ton stock.</p>}
      </div>
    </Modal>
  );
}
