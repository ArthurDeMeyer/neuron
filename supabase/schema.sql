-- Neuron : schéma de synchro (à coller dans Supabase > SQL Editor > New query > Run).
-- Une seule table : chaque matière, carte, révision et réglage est une ligne JSON.

create table if not exists public.items (
  user_id    uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  id         text        not null,
  kind       text        not null check (kind in ('deck', 'card', 'log', 'settings')),
  payload    jsonb       not null,
  updated_at bigint      not null,
  deleted    boolean     not null default false,
  synced_at  timestamptz not null default clock_timestamp(),
  primary key (user_id, id)
);

create index if not exists items_user_synced on public.items (user_id, synced_at);

-- synced_at = heure du serveur à chaque écriture : c'est le curseur de synchro.
create or replace function public.items_touch() returns trigger
language plpgsql as $$
begin
  new.synced_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists items_touch on public.items;
create trigger items_touch before insert or update on public.items
for each row execute function public.items_touch();

-- Chacun ne voit et ne modifie que ses propres données.
alter table public.items enable row level security;

drop policy if exists "items_select_own" on public.items;
drop policy if exists "items_insert_own" on public.items;
drop policy if exists "items_update_own" on public.items;
drop policy if exists "items_delete_own" on public.items;
create policy "items_select_own" on public.items for select using (auth.uid() = user_id);
create policy "items_insert_own" on public.items for insert with check (auth.uid() = user_id);
create policy "items_update_own" on public.items for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "items_delete_own" on public.items for delete using (auth.uid() = user_id);

-- Accès via l'API (les projets Supabase récents ne l'accordent plus automatiquement).
-- Sans ça : « permission denied for table items ». RLS ci-dessus limite toujours chacun à ses lignes.
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.items to authenticated;
