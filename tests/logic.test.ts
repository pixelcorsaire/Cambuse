import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableLeftovers, byFavorite, finishable, finishes, freeSlotsAfter, lacking, leftoverSource, leftoversOf, maxPortions, plannedUse, portionsLeft, planNeeds, recipeNeeds, shoppingId, shoppingList, stockText, toBuy, toFinish, usedCategories } from '../src/logic.ts';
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

test('restes : rattachés au bon plat, rien à acheter en plus', () => {
  const cooked = meal('a', '2026-12-23', 'dinner', 'riz', 2);
  const rest = meal('r', '2026-12-24', 'lunch', 'riz', 0);
  const later = meal('b', '2026-12-25', 'lunch', 'riz', 2);
  const meals = [later, rest, cooked];
  assert.equal(leftoverSource(rest, meals)?.id, 'a');
  assert.deepEqual(leftoversOf(cooked, meals).map((m) => m.id), ['r']);
  assert.equal(leftoversOf(later, meals).length, 0);
  assert.equal(portionsLeft(cooked, meals, 1), 0);
  assert.equal(portionsLeft({ ...cooked, servings: 1 }, meals, 1), -1);
  assert.equal(leftoverSource(rest, [rest, later]), undefined);
  const plan = planNeeds([cooked, rest], recipes, [ing('riz', 0)], '2026-12-23', '2026-12-27');
  assert.equal(plan.missing.get('riz'), 150);
  assert.deepEqual(plan.perMeal.get('r'), []);
});

test('restes : placés aux prochains repas libres, 3 jours maximum', () => {
  const from = { date: '2026-12-31', slot: 'dinner' as const };
  const busy = [meal('x', '2027-01-01', 'lunch', null)];
  assert.deepEqual(freeSlotsAfter(from, [])[0], { date: '2027-01-01', slot: 'lunch' });
  assert.deepEqual(freeSlotsAfter(from, busy).slice(0, 2), [{ date: '2027-01-01', slot: 'dinner' }, { date: '2027-01-02', slot: 'lunch' }]);
  assert.deepEqual(freeSlotsAfter(from, []).at(-1), { date: '2027-01-03', slot: 'dinner' });
});

test('restes : proposés seulement s’il reste une portion et que le plat est récent', () => {
  const a = meal('a', '2026-12-23', 'dinner', 'riz', 2);
  const at = { date: '2026-12-24', slot: 'dinner' as const };
  assert.deepEqual(availableLeftovers(at, [a], 1).map((m) => m.id), ['a']);
  assert.equal(availableLeftovers(at, [a, meal('r', '2026-12-24', 'lunch', 'riz', 0)], 1).length, 0);
  assert.equal(availableLeftovers({ date: '2026-12-27', slot: 'lunch' }, [a], 1).length, 0);
});

test('portions faisables : limitées par l’ingrédient le plus rare', () => {
  const pates = recipes.get('pates')!; // 100 g de pâtes et 50 de crème par portion
  assert.equal(maxPortions(pates, new Map([['pates', 1000], ['creme', 150]])), 3);
  assert.equal(maxPortions(pates, new Map([['pates', 1000]])), 0);
  assert.equal(maxPortions({ ...pates, lines: [] }, new Map([['pates', 1000]])), 0);
  assert.equal(maxPortions(rec('x', 3, { a: 1 }), new Map([['a', 1]])), 3);
});

test('export : seulement ce qui est en stock et se mange, classé par rayon', () => {
  const list = [
    ing('Riz', 1500, { aisle: 'epicerie' }), ing('Oignons', 3, { aisle: 'legumes', unit: 'pc' }),
    ing('Vide', 0, { aisle: 'epicerie' }), ing('Éponges', 2, { aisle: 'maison', unit: 'pc' }),
  ];
  const text = stockText(list, 1);
  assert.match(text, /Fruits et légumes :\n- Oignons : 3\n\nÉpicerie salée :\n- Riz : 1,5 kg\n/);
  assert.match(text, /pour 1 personne,/);
  assert.doesNotMatch(text, /Vide|Éponges/);
  assert.equal(stockText([list[2], list[3]], 1), '');
});

test('catégories : seulement celles utilisées, les proposées d’abord', () => {
  const r = (id: string, category?: string | null) => ({ ...rec(id, 1, {}), category });
  assert.deepEqual(usedCategories([r('a', 'Zinzin'), r('b', 'Salades et bowls'), r('c', 'Pâtes'), r('d'), r('e', null), r('f', 'Pâtes'), r('g', 'Apéro')]),
    ['Pâtes', 'Salades et bowls', 'Apéro', 'Zinzin']);
});

test('favoris en tête, sans changer l’ordre du reste', () => {
  const r = (id: string, favorite?: boolean | null) => ({ ...rec(id, 1, {}), favorite });
  assert.deepEqual([r('a'), r('b', true), r('c', null), r('d', false), r('e', true)].sort(byFavorite).map((x) => x.id), ['b', 'e', 'a', 'c', 'd']);
});

test('à finir vite : dates proches ou dépassées, seulement si en stock', () => {
  const list = [
    ing('jambon', 2, { useBy: '2026-12-30' }), ing('creme', 200, { useBy: '2026-12-27' }), ing('riz', 500, { useBy: '2027-03-01' }),
    ing('fini', 0, { useBy: '2026-12-29' }), ing('pates', 500), ing('limite', 1, { useBy: '2027-01-04' }),
  ];
  const ids = (l: Iterable<{ id: string }>) => [...l].map((i) => i.id);
  assert.deepEqual(ids(toFinish(list, '2026-12-28')), ['creme', 'jambon', 'limite']);
  // Un repas du 31 n'aide plus à finir le jambon du 30 ; un ingrédient déjà réservé non plus.
  const all = new Map(list.map((i) => [i.id, i.stock]));
  assert.deepEqual(ids(finishable(list, '2026-12-28', all).values()), ['jambon', 'limite']);
  assert.deepEqual(ids(finishable(list, '2026-12-31', all).values()), ['limite']);
  assert.deepEqual(ids(finishable(list, '2026-12-28', new Map([['jambon', 0], ['limite', 1]])).values()), ['limite']);
  assert.deepEqual(ids(finishes(rec('x', 1, { pates: 1, jambon: 1 }), finishable(list, '2026-12-28', all))), ['jambon']);
});

test('à finir vite : le repas prévu qui l’utilise à temps', () => {
  const jambon = ing('jambon', 2, { useBy: '2026-12-30' });
  const book = new Map([['x', rec('x', 1, { jambon: 1 })]]);
  const at = (id: string, date: string, o = {}) => ({ id, date, slot: 'dinner' as const, recipeId: 'x', label: '', servings: 1, cooked: false, used: [], ...sync, ...o });
  assert.equal(plannedUse(jambon, [at('tard', '2026-12-31'), at('restes', '2026-12-29', { servings: 0 }), at('cuit', '2026-12-28', { cooked: true })], book, '2026-12-28'), undefined);
  assert.equal(plannedUse(jambon, [at('b', '2026-12-30'), at('a', '2026-12-29')], book, '2026-12-28')?.id, 'a');
});

test('export : signale ce qu’il faut finir et demande le format relu par l’appli', () => {
  const text = stockText([ing('Jambon', 2, { aisle: 'viande', unit: 'pc', useBy: '2026-12-30' })], 1);
  assert.match(text, /- Jambon : 2 \(à finir avant le 30\/12\)/);
  assert.match(text, /d'abord ceux à finir vite/);
  assert.match(text, /Titre : nom du plat\nPour : 1 personne\nIngrédients :/);
});
