# Cambuse

*Une application Pixel Corsaire.* (La cambuse est le magasin à vivres d'un navire.)

Repas de la semaine, stock de la maison et liste de courses calculée toute seule.
Même base technique que Butin : PWA installable, **hors ligne d'abord**, synchronisation Supabase facultative. Coût : **0 €**.

## Lancer en local

```powershell
npm install
npm run dev
```

Tests des calculs (stock, besoins, arrondis) : `npm test`.

## Comment ça marche

- **Semaine** : un ou plusieurs plats par midi et par soir, ou un texte libre (« Restaurant »). « Cuisiné » propose les quantités de la recette, à corriger selon ce que tu as vraiment utilisé, puis les retire du stock (annulable). Si tu prépares plus de portions que de personnes, tu choisis à quel repas manger les **restes** (dans les 3 jours), sans rien ajouter aux courses.
- **Courses** : besoins des repas à venir − stock, arrondis au paquet, plus les stocks minimum et les ajouts à la main. « Ranger mes courses » ajoute les articles cochés au stock.
- **Stock** : ce que tu as chez toi, avec les quantités, modifiable sur place. « À finir avant le » (paquet ouvert ou date limite) le rappelle en haut de la semaine et met en avant les plats qui l'utilisent. « Exporter pour une IA » donne la liste en texte, avec une demande de recettes.
- **Plats** : ingrédients et quantités pour un nombre de personnes ; mis à l'échelle à chaque repas. Une **catégorie** par plat (proposée ou créée par toi) sert de filtre ici et au moment de choisir un repas. « Coller une recette » lit le texte d'une IA ou d'un site (titre, portions, ingrédients, étapes) et le propose à vérifier avant d'enregistrer. L'étoile ★ marque tes **favoris** : ils passent en tête et ont leur propre filtre. « Faisables » montre les plats possibles avec le stock actuel, et ceux à qui il manque 1 ou 2 ingrédients.

Un repas passé qui n'a pas été marqué « Cuisiné » ne compte plus dans les courses et ne touche pas au stock.

## Activer la synchronisation PC / téléphone

Le projet Supabase de Butin peut être réutilisé (tables préfixées `cambuse_`, même compte pour se connecter) :

1. Supabase > **SQL Editor > New query** : colle `supabase/schema.sql`, puis **Run**.
2. Copie le `.env` de Butin dans ce dossier (ou remplis `.env.example`).
3. Relance `npm run dev`, puis connecte-toi dans **Réglages**.

> Ne mets **jamais** la clé `service_role` dans l'application.

En cas de modification du même élément sur deux appareils avant synchro, la plus récente gagne.

## Mettre en ligne et installer sur le téléphone

1. Mets ce dossier sur un dépôt GitHub, puis importe-le dans Vercel (**Add New > Project**).
2. Ajoute les variables `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`, puis **Deploy**.
3. Ouvre l'adresse sur le téléphone : Android, menu ⋮ > **Installer l'application** ; iPhone, Partager > **Sur l'écran d'accueil**.

## Structure

| Fichier | Rôle |
|---|---|
| `src/logic.ts` | Calculs purs : besoins, manques, liste de courses |
| `src/db.ts`, `src/defaults.ts` | Base locale (IndexedDB), rayons, ingrédients et plats de départ |
| `src/data.ts` | Lecture/écriture, mouvements de stock |
| `src/sync.ts` | Synchronisation Supabase |
| `src/pages/*` | Les 5 écrans |
| `supabase/schema.sql` | Tables et sécurité côté Supabase |
