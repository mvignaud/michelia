-- Michel Pro (11/11/2026) : Michel en chatbox sur les sites de professionnels (pro.michel.beer).
-- À coller tel quel dans le SQL Editor de Supabase. Rejouable sans risque. Tout passe ou rien ne passe.
-- À coller AVANT de déployer la fonction pro-chat.

begin;

-- Un client pro = un site. cle_site est publique (dans le script collé sur le site) : elle ne donne
-- aucun droit, seul le domaine appelant autorisé compte.
create table if not exists public.pro_clients (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users (id) on delete cascade,
  nom text not null check (length(nom) between 1 and 120),
  cle_site text not null unique default encode(extensions.gen_random_bytes(12), 'hex'),
  domaines text[] not null default '{}',
  ton text not null default 'pro' check (ton in ('pro', 'gersois')),
  consignes text not null default '' check (length(consignes) <= 4000),
  contact text not null default '' check (length(contact) <= 300),
  actif boolean not null default true,
  quota_mois integer not null default 1000 check (quota_mois >= 0),
  recharge integer not null default 0 check (recharge >= 0),
  mois date not null default (date_trunc('month', now() at time zone 'Europe/Paris'))::date,
  messages_mois integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists pro_clients_owner_idx on public.pro_clients (owner);

-- Sources de connaissance (FAQ, pages du site, documents) découpées en passages.
create table if not exists public.pro_sources (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.pro_clients (id) on delete cascade,
  type text not null check (type in ('faq', 'page', 'document')),
  titre text not null default '' check (length(titre) <= 200),
  url text not null default '' check (length(url) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists pro_sources_client_idx on public.pro_sources (client_id);

create table if not exists public.pro_passages (
  id bigint generated always as identity primary key,
  source_id uuid not null references public.pro_sources (id) on delete cascade,
  client_id uuid not null references public.pro_clients (id) on delete cascade,
  texte text not null check (length(texte) between 1 and 4000),
  tsv tsvector generated always as (to_tsvector('french', texte)) stored
);
create index if not exists pro_passages_tsv_idx on public.pro_passages using gin (tsv);
create index if not exists pro_passages_client_idx on public.pro_passages (client_id);

-- Plafond par visiteur (empreinte d'adresse) et par heure, par client.
create table if not exists public.pro_limites (
  client_id uuid not null references public.pro_clients (id) on delete cascade,
  visiteur text not null,
  heure timestamptz not null,
  n integer not null default 0,
  primary key (client_id, visiteur, heure)
);

-- RLS : un pro ne voit et ne change que ses lignes ; la fonction pro-chat passe par service_role.
alter table public.pro_clients enable row level security;
alter table public.pro_sources enable row level security;
alter table public.pro_passages enable row level security;
alter table public.pro_limites enable row level security;

drop policy if exists pro_clients_proprio on public.pro_clients;
create policy pro_clients_proprio on public.pro_clients for all to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
drop policy if exists pro_sources_proprio on public.pro_sources;
create policy pro_sources_proprio on public.pro_sources for all to authenticated
  using (exists (select 1 from public.pro_clients c where c.id = client_id and c.owner = (select auth.uid())))
  with check (exists (select 1 from public.pro_clients c where c.id = client_id and c.owner = (select auth.uid())));
drop policy if exists pro_passages_proprio on public.pro_passages;
create policy pro_passages_proprio on public.pro_passages for all to authenticated
  using (exists (select 1 from public.pro_clients c where c.id = client_id and c.owner = (select auth.uid())))
  with check (exists (select 1 from public.pro_clients c where c.id = client_id and c.owner = (select auth.uid())));

-- Le pro ne peut pas se donner du quota ni changer sa consommation : colonnes protégées.
revoke insert, update on public.pro_clients from authenticated;
grant insert (nom, domaines, ton, consignes, contact, owner) on public.pro_clients to authenticated;
grant update (nom, domaines, ton, consignes, contact, actif) on public.pro_clients to authenticated;
revoke all on public.pro_limites from anon, authenticated;

-- Compte un message : 'ok', 'quota' (messages du mois épuisés) ou 'limite' (trop de messages de ce visiteur).
create or replace function public.pro_consommer(p_client uuid, p_visiteur text, p_max_heure integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.pro_clients%rowtype;
  mois_courant date := (date_trunc('month', now() at time zone 'Europe/Paris'))::date;
  h timestamptz := date_trunc('hour', now());
  vus integer;
begin
  select * into c from public.pro_clients where id = p_client for update;
  if not found or not c.actif then return 'quota'; end if;
  if c.mois <> mois_courant then
    update public.pro_clients set mois = mois_courant, messages_mois = 0 where id = p_client;
    c.messages_mois := 0;
  end if;
  insert into public.pro_limites as l (client_id, visiteur, heure, n) values (p_client, p_visiteur, h, 1)
  on conflict (client_id, visiteur, heure) do update set n = l.n + 1
  returning n into vus;
  if vus > p_max_heure then return 'limite'; end if;
  if c.messages_mois >= c.quota_mois then
    if c.recharge <= 0 then return 'quota'; end if;
    update public.pro_clients set recharge = recharge - 1 where id = p_client;
  else
    update public.pro_clients set messages_mois = messages_mois + 1 where id = p_client;
  end if;
  delete from public.pro_limites where heure < now() - interval '2 hours';
  return 'ok';
end;
$$;

-- Les passages les plus proches d'une question, pour un seul client.
create or replace function public.pro_chercher(p_client uuid, p_question text, p_n integer default 6)
returns table (texte text, titre text, url text)
language sql
stable
security definer
set search_path = public
as $$
  select p.texte, s.titre, s.url
  from public.pro_passages p
  join public.pro_sources s on s.id = p.source_id
  where p.client_id = p_client and p.tsv @@ websearch_to_tsquery('french', p_question)
  order by ts_rank(p.tsv, websearch_to_tsquery('french', p_question)) desc
  limit least(greatest(p_n, 1), 10);
$$;

revoke all on function public.pro_consommer(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.pro_chercher(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.pro_consommer(uuid, text, integer) to service_role;
grant execute on function public.pro_chercher(uuid, text, integer) to service_role;

insert into public.app_config (key, value) values
  ('pro_actif', 'true'),
  ('pro_messages_heure', '30')
on conflict (key) do nothing;

commit;
