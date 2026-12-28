import assert from 'node:assert/strict';
import { test } from 'node:test';
import { convert, matchIngredient, parseRecipes, readLine } from '../src/parseRecipe.ts';

const ing = (name: string, unit: 'g' | 'ml' | 'pc' = 'g', pack: number | null = null, stock = 0) =>
  ({ id: name, name, aisle: 'autre', unit, stock, pack, minStock: 0, updatedAt: 0, deleted: false, dirty: 0 as const });
const read = (t: string) => { const l = readLine(t); return [l.name, l.qty?.n ?? null, l.qty?.unit ?? null]; };

test('lignes d’ingrédients : quantité avant, après ou entre parenthèses', () => {
  const cases: Array<[string, unknown[]]> = [
    ['100 g de pâtes', ['pâtes', 100, 'g']],
    ['100g pâtes', ['pâtes', 100, 'g']],
    ['1,5 kg de pommes de terre', ['pommes de terre', 1500, 'g']],
    ['1 500 g de farine', ['farine', 1500, 'g']],
    ['20 cl de crème fraîche', ['crème fraîche', 200, 'ml']],
    ['Courge butternut (100 gr)', ['Courge butternut', 100, 'g']],
    ['Pâtes : 100 g', ['Pâtes', 100, 'g']],
    ['Riz - 80g', ['Riz', 80, 'g']],
    ['Oignons 3', ['Oignons', 3, 'pc']],
    ['3 oignons', ['oignons', 3, 'pc']],
    ['1/2 oignon émincé', ['oignon émincé', 0.5, 'pc']],
    ['½ oignon', ['oignon', 0.5, 'pc']],
    ['1 ½ citron', ['citron', 1.5, 'pc']],
    ['un oignon, coupé en dés', ['oignon', 1, 'pc']],
    ['un demi oignon', ['oignon', 0.5, 'pc']],
    ['2 à 3 gousses d’ail', ['gousses d’ail', 2, 'pc']],
    ['2 cuillères à soupe d’huile d’olive', ['huile d’olive', 2, 'cas']],
    ['1 c. à café de curry', ['curry', 1, 'cac']],
    ['1 càs de moutarde', ['moutarde', 1, 'cas']],
    ['2 càc de cumin', ['cumin', 2, 'cac']],
    ['1 pincée de muscade', ['muscade', 1, 'pinch']],
    ['1 boîte de thon (140 g)', ['thon', 1, 'pack']],
    ['environ 200 g de riz', ['riz', 200, 'g']],
    ['2 courgettes', ['courgettes', 2, 'pc']],
    ['1 litre de lait', ['lait', 1000, 'ml']],
    ['un peu de persil', ['persil', null, null]],
    ['Persil', ['Persil', null, null]],
  ];
  for (const [t, want] of cases) assert.deepEqual(read(t), want, t);
});

test('conversion dans l’unité de l’ingrédient', () => {
  const c = (t: string, i: ReturnType<typeof ing>) => convert(readLine(t), i);
  assert.equal(c('2 c. à soupe de crème', ing('Crème fraîche', 'ml')), 30);
  assert.equal(c('1 boîte de tomates', ing('Tomates pelées', 'g', 400)), 400);
  assert.equal(c('1 boîte de pois chiches (265 g)', ing('Pois chiches')), 265);
  assert.equal(c('1 boîte de thon (140 g)', ing('Thon (boîtes)', 'pc', 1)), 1);
  assert.equal(c('2 carottes', ing('Carottes')), null);
  assert.equal(c('25 g d’oignon', ing('Oignons', 'pc')), null);
});

const stock = [
  ing('Pâtes', 'g', 500, 500), ing('Pâte brisée', 'pc', 1), ing('Crème fraîche', 'ml', 200, 600), ing('Lait', 'ml', 1000, 1000), ing('Beurre', 'g', 250, 200),
  ing('Oignons', 'pc', null, 3), ing("Gousses d'ail", 'pc'), ing('Ail semoule', 'g', 50, 50), ing('Tranches de jambon', 'pc', 4, 2), ing('Blanc de poulet', 'g', null, 300),
  ing('Sauce tomate (pot)', 'g', 200, 400), ing('Sauce tomate (tube)', 'pc', 1, 1), ing('Haricots rouges', 'g', 400), ing('Haricots verts surgelés', 'g', 450),
  ing('Papeika doux', 'g', null, 20), ing('Champignons', 'g', 250), ing('Spaghetti', 'g', 500), ing('Parmesan', 'g', 100), ing('Patates douces', 'g', null, 500),
  ing('Pommes', 'pc'), ing('Pommes de terre'), ing('Tomates', 'pc'), ing('Tomates pelées', 'g', 400, 400), ing('Œufs', 'pc', 6),
  ing('Curry en poudre', 'g', 40, 47), ing('Poivrons', 'pc'), ing('Riz', 'g', 500, 500), ing("Huile d'olive", 'ml', 750, 250),
];
const match = (t: string) => matchIngredient(readLine(t), stock).ing?.name ?? null;

test('ingrédients reconnus, et doute quand ce n’est pas sûr', () => {
  const cases: Array<[string, string | null]> = [
    ['100 g de pâtes', 'Pâtes'], ['20 cl de crème', 'Crème fraîche'], ['1 gousse d’ail', "Gousses d'ail"], ['2 tranches de jambon', 'Tranches de jambon'],
    ['jambon', 'Tranches de jambon'], ['150 g de poulet', 'Blanc de poulet'], ['100 g de sauce tomate', 'Sauce tomate (pot)'], ['1 poivron rouge', 'Poivrons'],
    ['1 c. à café de paprika doux', 'Papeika doux'], ['champignons de Paris', 'Champignons'], ['100 g de patate douce', 'Patates douces'],
    ['500 g de pommes de terre', 'Pommes de terre'], ['2 pommes', 'Pommes'], ['2 œufs', 'Œufs'], ['4 oeufs', 'Œufs'], ['1 c. à café de curry', 'Curry en poudre'],
    ['spaghettis', 'Spaghetti'], ['80 g de riz basmati', 'Riz'], ['1 c. à soupe d’huile d’olive vierge extra', "Huile d'olive"],
    ['200 g de tomates pelées', 'Tomates pelées'], ['2 tomates mûres', 'Tomates'],
    // Proches mais différents : on demande.
    ['200 ml de lait de coco', null], ['30 g de beurre de cacahuète', null], ['haricots blancs', null], ['Bacon (20 gr)', null],
    // Deux possibles : celui que tu as en stock.
    ['ail', 'Ail semoule'],
  ];
  for (const [t, want] of cases) assert.equal(match(t), want, t);
  const none = matchIngredient(readLine('ail'), stock.map((i) => ({ ...i, stock: 0 })));
  assert.equal(none.ing, null);
  assert.deepEqual(none.close.map((i) => i.name).sort(), ['Ail semoule', "Gousses d'ail"]);
});

test('format demandé à l’IA : plusieurs recettes d’un coup', () => {
  const r = parseRecipes(`Voici deux idées :

Titre : Pâtes lardons crème
Pour : 1 personne
Ingrédients :
- 100 g de pâtes
- 75 g de lardons (à acheter)
- sel, poivre
Préparation :
1. Fais cuire les pâtes.
2. Mélange le tout.

Titre : Omelette
Pour : 2 personnes
Ingrédients :
- 4 œufs
Préparation :
1. Bats les œufs.

Veux-tu que je t'en propose d'autres ?`);
  assert.deepEqual(r.map((x) => [x.name, x.servings, x.lines.map((l) => l.name)]), [
    ['Pâtes lardons crème', 1, ['pâtes', 'lardons']], ['Omelette', 2, ['œufs']],
  ]);
  assert.equal(r[0].notes, 'Prévoir aussi : sel, poivre.\n\n1. Fais cuire les pâtes.\n2. Mélange le tout.');
  assert.equal(r[1].notes, '1. Bats les œufs.');
});

test('markdown avec titres, tableau, temps et émoji', () => {
  const r = parseRecipes(`Bien sûr ! Voici une recette rapide.

## 🍝 1. Pâtes crémeuses au poulet
*Un plat réconfortant et rapide.*
**Temps :** 20 min · **Pour :** 2 personnes

### 🛒 Ingrédients
| Ingrédient | Quantité |
|---|---|
| Pâtes | 200 g |
| Blanc de poulet | 150 g |

### 👨‍🍳 Étapes
1. **Cuire** les pâtes 10 min.
2. Dorer le poulet.

---

## 🥘 2. Riz sauté
**Ingrédients (pour 1 personne)**
- **80 g** de riz
- 2 œufs

**Préparation**
1. Tout faire sauter.`);
  assert.deepEqual(r.map((x) => [x.icon, x.name, x.servings, x.lines.map((l) => [l.name, l.qty?.n])]), [
    ['🍝', 'Pâtes crémeuses au poulet', 2, [['Pâtes', 200], ['Blanc de poulet', 150]]],
    ['🥘', 'Riz sauté', 1, [['riz', 80], ['œufs', 2]]],
  ]);
  assert.match(r[0].notes, /^Temps : 20 min.*\n\n1\. Cuire les pâtes 10 min\.\n2\. Dorer le poulet\.$/);
});

test('recette copiée depuis une application (one pot pasta)', () => {
  const [r, ...rest] = parseRecipes(`One pot pasta butternut, champignon & bacon
Se prépare en 20 min pour une personne
Ingrédients
• Courge butternut (100 gr)
• Spaghetti (50 gr)
• Champignon de Paris (50 gr)
• Parmesan (15 gr)
• Oignon (25 gr)
• Sel
• Poivre
• Eau (150 gr)
• Bacon (20 gr)
Informations nutritionnelles
307 kcal pour une personne
Matériel
• Casserole
• Grand couteau
Déroulé :
1.
Coupez en petits cubes le butternut.
2.
Servez bien chaud !`);
  assert.equal(rest.length, 0);
  assert.equal(r.name, 'One pot pasta butternut, champignon & bacon');
  assert.equal(r.servings, 1);
  assert.deepEqual(r.lines.map((l) => [l.name, l.qty?.n]), [
    ['Courge butternut', 100], ['Spaghetti', 50], ['Champignon de Paris', 50], ['Parmesan', 15], ['Oignon', 25], ['Bacon', 20],
  ]);
  assert.deepEqual(r.extras, ['Sel', 'Poivre', 'Eau (150 gr)']);
  assert.match(r.notes, /1\. Coupez en petits cubes le butternut\.\n2\. Servez bien chaud !$/);
  assert.doesNotMatch(r.notes, /kcal|Casserole/);
});

test('sans titre « Ingrédients », liste en ligne, texte sans recette', () => {
  const [a] = parseRecipes('Riz au thon\n80 g de riz\n1 boîte de thon\n\n1. Cuire le riz 10 min.\n2. Ajouter le thon.');
  assert.deepEqual([a.name, a.lines.map((l) => l.name), a.notes], ['Riz au thon', ['riz', 'thon'], '1. Cuire le riz 10 min.\n2. Ajouter le thon.']);
  const [b] = parseRecipes('Salade\nIngrédients : 1 salade, 2 tomates, 1,5 cl d’huile\nPréparation : 5 min\nMélanger.');
  assert.deepEqual(b.lines.map((l) => [l.name, l.qty?.n]), [['salade', 1], ['tomates', 2], ['huile', 15]]);
  assert.match(b.notes, /^Préparation : 5 min\n\nMélanger\.$/);
  const [c] = parseRecipes('Gratin\nIngrédients pour 4 personnes :\nPour la sauce :\n- 200 g de pâtes (cuisson 10 min)\n- 2 portions de fromage\n1. Faire cuire les pâtes al dente.\n2. Servir.');
  assert.deepEqual([c.servings, c.lines.map((l) => l.name), c.notes], [4, ['pâtes', 'portions de fromage'], '1. Faire cuire les pâtes al dente.\n2. Servir.']);
  assert.deepEqual(parseRecipes('Bonjour, comment vas-tu ?'), []);
  assert.deepEqual(parseRecipes(''), []);
});
