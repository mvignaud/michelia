-- Michel Pro, PR 4a (11/11/2026) : informations de facturation B2B et acceptation des CGV Pro.
-- À coller tel quel dans le SQL Editor de Supabase. Rejouable sans risque. Tout passe ou rien ne passe.

begin;

create table if not exists public.pro_facturation (
  client_id uuid primary key references public.pro_clients (id) on delete cascade,
  raison_sociale text not null check (length(raison_sociale) between 2 and 200),
  forme text not null default '' check (length(forme) <= 60),
  -- France : SIRET à 14 chiffres. Ailleurs : identifiant d'entreprise du pays (libre, 30 caractères au plus) ; le numéro de TVA fait foi.
  siret text not null default '',
  tva text not null default '' check (tva = '' or tva ~ '^[A-Z]{2}[0-9A-Z]{2,12}$'),
  adresse text not null check (length(adresse) between 3 and 300),
  code_postal text not null check (length(code_postal) between 2 and 12),
  ville text not null check (length(ville) between 1 and 120),
  pays text not null default 'FR' check (pays ~ '^[A-Z]{2}$'),
  constraint pro_facturation_identifiant check ((pays = 'FR' and siret ~ '^[0-9]{14}$') or (pays <> 'FR' and length(siret) <= 30 and tva <> '')),
  email_facturation text not null check (email_facturation ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email_facturation) <= 254),
  maj timestamptz not null default now()
);

-- Chaque acceptation des CGV Pro est gardée : version, date, compte. On n'en efface jamais.
create table if not exists public.pro_acceptations (
  id bigint generated always as identity primary key,
  -- Ni clé étrangère ni cascade : le journal survit à la suppression de l'espace ou du compte (preuve d'acceptation).
  client_id uuid not null,
  user_id uuid not null,
  version text not null check (length(version) between 1 and 30),
  accepte_le timestamptz not null default now()
);
-- Si la table existait déjà avec l'ancienne définition : on retire les clés étrangères et on remplace la contrainte SIRET.
alter table public.pro_acceptations drop constraint if exists pro_acceptations_client_id_fkey;
alter table public.pro_acceptations drop constraint if exists pro_acceptations_user_id_fkey;
alter table public.pro_facturation drop constraint if exists pro_facturation_siret_check;
alter table public.pro_facturation alter column siret set default '';
alter table public.pro_facturation drop constraint if exists pro_facturation_identifiant;
alter table public.pro_facturation add constraint pro_facturation_identifiant
  check ((pays = 'FR' and siret ~ '^[0-9]{14}$') or (pays <> 'FR' and length(siret) <= 30 and tva <> ''));

create index if not exists pro_acceptations_client_idx on public.pro_acceptations (client_id);

alter table public.pro_facturation enable row level security;
alter table public.pro_acceptations enable row level security;

drop policy if exists pro_facturation_proprio on public.pro_facturation;
create policy pro_facturation_proprio on public.pro_facturation for all to authenticated
  using (exists (select 1 from public.pro_clients c where c.id = client_id and c.owner = (select auth.uid())))
  with check (exists (select 1 from public.pro_clients c where c.id = client_id and c.owner = (select auth.uid())));

drop policy if exists pro_acceptations_lire on public.pro_acceptations;
create policy pro_acceptations_lire on public.pro_acceptations for select to authenticated
  using (exists (select 1 from public.pro_clients c where c.id = client_id and c.owner = (select auth.uid())));
drop policy if exists pro_acceptations_ajouter on public.pro_acceptations;
create policy pro_acceptations_ajouter on public.pro_acceptations for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.pro_clients c where c.id = client_id and c.owner = (select auth.uid())));

-- Journal d'acceptation : ni modification ni suppression par le pro, et ni date ni version choisies par lui :
-- la date est celle du serveur et la version doit être la version courante des CGV (app_config.pro_cgv_version).
insert into public.app_config (key, value) values ('pro_cgv_version', '2026-11-11') on conflict (key) do nothing;
revoke update, delete, insert on public.pro_acceptations from authenticated;
grant insert (client_id, user_id, version) on public.pro_acceptations to authenticated;

create or replace function public.pro_acceptation_garde()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.version is distinct from (select value::text from public.app_config where key = 'pro_cgv_version') then
    raise exception 'Version des CGV inconnue';
  end if;
  new.accepte_le := now();
  return new;
end;
$$;
drop trigger if exists pro_acceptation_garde on public.pro_acceptations;
create trigger pro_acceptation_garde before insert on public.pro_acceptations
  for each row execute function public.pro_acceptation_garde();
revoke all on public.pro_facturation, public.pro_acceptations from anon;

commit;
