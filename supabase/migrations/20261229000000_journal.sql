-- Journal de trading : tables, photos privées et limite d'analyses.
-- Chaque utilisateur ne voit et ne modifie que ses propres données.

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  actif text not null check (char_length(actif) between 1 and 60),
  sens text not null check (sens in ('achat', 'vente')),
  ut text not null default '' check (char_length(ut) <= 10),
  strat text not null default '' check (char_length(strat) <= 100),
  entree double precision,
  sl double precision,
  tp double precision,
  date timestamp not null,
  resu text not null check (resu in ('ouvert', 'gagne', 'perdu', 'neutre')),
  pnl double precision,
  com text not null default '' check (char_length(com) <= 5000),
  photo text check (photo is null or photo like user_id::text || '/%'),
  sig text not null default '' check (char_length(sig) <= 1000),
  avis jsonb,
  cree timestamptz not null default now()
);
create index trades_utilisateur_date on public.trades (user_id, date desc);

create table public.regles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  sim int not null default 60 check (sim between 30 and 95),
  n int not null default 5 check (n between 1 and 100),
  win int not null default 55 check (win between 1 and 100),
  dev text not null default '$' check (char_length(dev) between 1 and 6)
);

-- Compteur quotidien, réservé à la fonction serveur
create table public.analyses_jour (
  user_id uuid not null references auth.users (id) on delete cascade,
  jour date not null default current_date,
  total int not null default 0,
  primary key (user_id, jour)
);

alter table public.trades enable row level security;
alter table public.regles enable row level security;
alter table public.analyses_jour enable row level security;

revoke all on public.trades, public.regles, public.analyses_jour from anon, authenticated;
grant select, insert, update, delete on public.trades to authenticated;
grant select, insert, update on public.regles to authenticated;

create policy "mes trades" on public.trades for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "mes regles" on public.regles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Compte un appel à Claude ; renvoie faux si la limite du jour est atteinte
create function public.consommer_analyse(p_user uuid, p_limite int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  insert into public.analyses_jour as a (user_id, total) values (p_user, 1)
  on conflict (user_id, jour) do update set total = a.total + 1 where a.total < p_limite
  returning a.total into v;
  return v is not null;
end $$;
revoke all on function public.consommer_analyse(uuid, int) from public, anon, authenticated;
grant execute on function public.consommer_analyse(uuid, int) to service_role;

-- Dossier de photos privé : 3 Mo maximum par image
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('graphiques', 'graphiques', false, 3145728, array['image/jpeg']);

create policy "voir mes graphiques" on storage.objects for select to authenticated
  using (bucket_id = 'graphiques' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "ajouter mes graphiques" on storage.objects for insert to authenticated
  with check (bucket_id = 'graphiques' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "supprimer mes graphiques" on storage.objects for delete to authenticated
  using (bucket_id = 'graphiques' and (storage.foldername(name))[1] = (select auth.uid())::text);
