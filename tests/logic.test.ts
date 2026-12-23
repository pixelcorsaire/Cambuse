import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lacking, planNeeds, recipeNeeds, shoppingId, shoppingList, toBuy } from '../src/logic.ts';
import { fmtQty, mondayOf, parseQty, weekDays } from '../src/utils.ts';

const sync = { updatedAt: 0, deleted: false, dirty: 0 as const };
const ing = (id: string, stock: number, o = {}) =>
  ({ id, name: id, aisle: 'autre', unit: 'g' as const, stock, pack: null, minStock: 0, ...sync, ...o });
const rec = (id: string, servings: number, lines: Record<string, number>) =>
  ({ id, name: id, icon: '', servings, notes: '', lines: Object.entries(lines).map(([ingredientId, qty]) => ({ ingredientId, qty })), ...sync });
const meal = (id: string, date: string, slot: 'lunch' | 'dinner', recipeId: string | null, servings = 2, o = {}) =>
  ({ id, date, slot, recipeId, label: '', servings, cooked: false, used: [], ...sync, ...o });
const item = (id: string, ingredientId: string | null, o = {}) =>
  ({ id, ingredientId, name: id, extra: 0, taken: 0, checked: false, ...sync, ...o });
const mapOf = <T extends { id: string }>(l: T[]) => new Map(l.map((x) => [x.id, x]));

const recipes = mapOf([rec('pates', 4, { pates: 400, creme: 200 }), rec('riz', 2, { riz: 150 })]);

test("les quantités suivent le nombre de personnes et les lignes en double s'additionnent", () => {
  const r = { ...rec('x', 4, {}), lines: [{ ingredientId: 'a', qty: 100 }, { ingredientId: 'a', qty: 50 }] };
  assert.deepEqual(recipeNeeds(r, 2), [{ ingredientId: 'a', qty: 75 }]);
});

test('le stock est consommé dans l’ordre des repas', () => {
  const plan = planNeeds(
    [meal('b', '2026-12-24', 'dinner', 'pates'), meal('a', '2026-12-24', 'lunch', 'pates')],
    recipes, [ing('pates', 300), ing('creme', 500)], '2026-12-23', '2026-12-27',
  );
  assert.deepEqual(plan.perMeal.get('a'), []);
  assert.deepEqual(plan.perMeal.get('b'), [{ ingredientId: 'pates', qty: 100 }]);
  assert.equal(plan.missing.get('pates'), 100);
  assert.equal(plan.remaining.get('creme'), 300);
});

test('repas passés, cuisinés, hors période ou sans plat : ignorés', () => {
  const plan = planNeeds(
    [
      meal('passe', '2026-12-22', 'dinner', 'riz'), meal('cuisine', '2026-12-23', 'lunch', 'riz', 2, { cooked: true }),
      meal('loin', '2026-12-28', 'lunch', 'riz'), meal('resto', '2026-12-24', 'lunch', null),
    ],
    recipes, [ing('riz', 0)], '2026-12-23', '2026-12-27',
  );
  assert.equal(plan.missing.size, 0);
});

test('arrondi au paquet et à la pièce', () => {
  assert.equal(toBuy(320, { unit: 'g', pack: 500 }), 500);
  assert.equal(toBuy(500, { unit: 'g', pack: 500 }), 500);
  assert.equal(toBuy(501, { unit: 'g', pack: 500 }), 1000);
  assert.equal(toBuy(0.5, { unit: 'pc', pack: null }), 1);
  assert.equal(toBuy(0, { unit: 'pc', pack: 6 }), 0);
});

test('liste : besoins, stock minimum, ajouts à la main, articles cochés et libres', () => {
  const ings = mapOf([
    ing('pates', 100, { pack: 500 }), ing('creme', 1000), ing('lait', 200, { minStock: 1000 }), ing('riz', 0), ing('cafe', 0),
  ]);
  const plan = planNeeds([meal('a', '2026-12-24', 'lunch', 'pates')], recipes, ings.values(), '2026-12-23', '2026-12-27');
  const list = shoppingList(plan, ings, [
    item(shoppingId('riz'), 'riz', { extra: 250 }),
    item(shoppingId('cafe'), 'cafe', { checked: true, taken: 750 }),
    item('piles', null),
  ]);
  assert.deepEqual(Object.fromEntries(list.map((l) => [l.name, l.qty])), { pates: 500, lait: 800, riz: 250, cafe: 750, piles: 0 });
});

test('plats faisables avec le stock', () => {
  assert.equal(lacking(recipes.get('pates')!, 4, new Map([['pates', 400], ['creme', 100]])).length, 1);
});

test('saisie et affichage des quantités', () => {
  assert.equal(parseQty('1,5 kg', 'g'), 1500);
  assert.equal(parseQty('20 cl', 'ml'), 200);
  assert.equal(parseQty('3', 'pc'), 3);
  assert.equal(parseQty('0', 'g'), 0);
  for (const bad of ['', 'abc', '-2', '1,5 L']) assert.equal(parseQty(bad, 'g'), null);
  assert.equal(fmtQty(1500, 'g'), '1,5 kg');
  assert.equal(fmtQty(200, 'ml'), '200 ml');
});

test('semaines du lundi au dimanche, y compris au changement d’année', () => {
  assert.equal(mondayOf('2026-12-27'), '2026-12-21');
  assert.equal(mondayOf('2026-12-21'), '2026-12-21');
  assert.equal(weekDays('2026-12-28')[6], '2027-01-03');
});
