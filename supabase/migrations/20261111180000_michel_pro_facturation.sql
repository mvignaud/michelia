-- Michel Pro, PR 4a (11/11/2026) : informations de facturation B2B et acceptation des CGV Pro.
-- À coller tel quel dans le SQL Editor de Supabase. Rejouable sans risque. Tout passe ou rien ne passe.

begin;

create table if not exists public.pro_facturation (
  client_id uuid primary key references public.pro_clients (id) on delete cascade,
  raison_sociale text not null check (length(raison_sociale) between 2 and 200),
  forme text not null default '' check (length(forme) <= 60),
  siret text not null check (siret ~ '^[0-9]{14}$'),
  tva text not null default '' check (tva = '' or tva ~ '^[A-Z]{2}[0-9A-Z]{2,12}$'),
  adresse text not null check (length(adresse) between 3 and 300),
  code_postal text not null check (length(code_postal) between 2 and 12),
  ville text not null check (length(ville) between 1 and 120),
  pays text not null default 'FR' check (pays ~ '^[A-Z]{2}$'),
  email_facturation text not null check (email_facturation ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email_facturation) <= 254),
  maj timestamptz not null default now()
);

-- Chaque acceptation des CGV Pro est gardée : version, date, compte. On n'en efface jamais.
create table if not exists public.pro_acceptations (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.pro_clients (id) on delete cascade,
  user_id uuid not null references auth.users (id),
  version text not null check (length(version) between 1 and 30),
  accepte_le timestamptz not null default now()
);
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

-- Journal d'acceptation : ni modification ni suppression par le pro.
revoke update, delete on public.pro_acceptations from authenticated;
revoke all on public.pro_facturation, public.pro_acceptations from anon;

commit;
