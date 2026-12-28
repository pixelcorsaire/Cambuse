-- ============================================================
-- Cambuse (Pixel Corsaire) : tables Supabase
-- À coller dans Supabase > SQL Editor > New query, puis "Run".
-- Les tables sont préfixées "cambuse_" : elles peuvent être ajoutées
-- au projet Supabase de Butin sans toucher à ses données.
-- ============================================================

-- Met à jour l'horodatage serveur à chaque écriture (sert de curseur de synchro).
create or replace function public.cambuse_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.server_updated_at := clock_timestamp();
  return new;
end $$;

create table if not exists public.cambuse_ingredients (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  aisle text not null,
  unit text not null check (unit in ('g', 'ml', 'pc')),
  stock double precision not null default 0,       -- en g, ml ou pièces
  pack double precision,
  min_stock double precision not null default 0,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table if not exists public.cambuse_recipes (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  icon text not null default '',
  servings integer not null,
  lines jsonb not null default '[]',               -- [{ ingredientId, qty }]
  notes text not null default '',
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table if not exists public.cambuse_meals (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null,
  slot text not null check (slot in ('lunch', 'dinner')),
  recipe_id text,
  label text not null default '',
  servings integer not null,
  cooked boolean not null default false,
  used jsonb not null default '[]',                -- [{ ingredientId, qty }] retirés du stock
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create table if not exists public.cambuse_shopping (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  ingredient_id text,
  name text not null,
  extra double precision not null default 0,
  taken double precision not null default 0,
  checked boolean not null default false,
  updated_at bigint not null,
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

-- Ajouts après la v1. Sans effet si la colonne existe déjà, et sans toucher aux données.
alter table public.cambuse_recipes add column if not exists category text;
alter table public.cambuse_recipes add column if not exists favorite boolean;
alter table public.cambuse_ingredients add column if not exists use_by date;

do $$
declare t text;
begin
  foreach t in array array['cambuse_ingredients', 'cambuse_recipes', 'cambuse_meals', 'cambuse_shopping'] loop
    execute format('create index if not exists %I on public.%I (user_id, server_updated_at)', t || '_sync_idx', t);
    execute format('drop trigger if exists touch on public.%I', t);
    execute format('create trigger touch before insert or update on public.%I
                    for each row execute function public.cambuse_touch()', t);

    -- Sécurité : chaque utilisateur ne voit et ne modifie que ses propres données.
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated
                    using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);

    -- Accès via l'API uniquement pour les utilisateurs connectés (jamais pour les visiteurs anonymes).
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
